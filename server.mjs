import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { readFile, mkdir, rename, unlink, writeFile } from 'node:fs/promises';
import { extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { adminPagePath, dataDirectory, loadAdmin, replacePassword, verifyPassword } from './admin-auth.mjs';

const host = process.env.HOST || '127.0.0.1';
const port = Number(process.env.PORT || 4785);
const appOrigin = process.env.APP_ORIGIN ? new URL(process.env.APP_ORIGIN).origin : '';
const publicDirectory = fileURLToPath(new URL('./public/',import.meta.url));
const settingsPath = resolve(dataDirectory,'settings.json');
const feed = process.env.MARKET_FEED_URL ? new URL(process.env.MARKET_FEED_URL) : null;
const feedSource = process.env.MARKET_FEED_SOURCE?.trim().slice(0,100) || 'Configured market data provider';
const secureOrigin = appOrigin.startsWith('https:');
if (feed && (feed.protocol!=='https:' || feed.username || feed.password)) throw new Error('MARKET_FEED_URL must be an HTTPS URL without embedded credentials.');
if (!['localhost','127.0.0.1','::1'].includes(host) && !secureOrigin) throw new Error('An HTTPS APP_ORIGIN is required when binding to a non-loopback address.');

const types = {
  '.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8',
  '.js':'text/javascript; charset=utf-8','.png':'image/png','.webmanifest':'application/manifest+json',
};
const assets = new Set([
  'index.html','privacy-policy.html','styles.css','app.js','ledger.js','icons.js','mobile.js','manifest.webmanifest',
  'admin.html','admin.js','market.html','market.js',
  'assets/pms-icon-64.png','assets/pms-icon-192.png','assets/pms-icon-512.png',
]);
const sessions = new Map();
const attempts = new Map();
const sessionLength = 4 * 60 * 60 * 1000;
const loginWindow = 15 * 60 * 1000;
const loginLimit = 7;
const symbols = new Set(['NIFTY','SENSEX','INDIAVIX']);
const cookieName = secureOrigin ? '__Host-pms_admin' : 'pms_admin';
let settingsQueue=Promise.resolve();
let quoteCache;
let quoteRequest;

function securityHeaders(response, frame = 'deny') {
  const frameAllowed = frame!=='deny';
  const widget = frame==='widget';
  const policy = [
    "default-src 'none'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    "connect-src 'self'",
    "manifest-src 'self'",
    widget ? "frame-src https://www.tradingview-widget.com" : "frame-src 'self'",
    `frame-ancestors '${frameAllowed ? 'self' : 'none'}'`,
    "base-uri 'none'",
    "form-action 'self'",
  ];
  response.setHeader('Content-Security-Policy',policy.join('; '));
  response.setHeader('X-Content-Type-Options','nosniff');
  response.setHeader('X-Frame-Options',frameAllowed ? 'SAMEORIGIN' : 'DENY');
  response.setHeader('Referrer-Policy','no-referrer');
  response.setHeader('Permissions-Policy','camera=(), microphone=(), geolocation=(), payment=()');
  response.setHeader('Cache-Control','no-store');
  if (secureOrigin) response.setHeader('Strict-Transport-Security','max-age=31536000');
}

function json(response,status,body) {
  response.writeHead(status,{'Content-Type':'application/json; charset=utf-8'}).end(JSON.stringify(body));
}

async function bodyJson(request) {
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers['content-type']||'')) {
    throw Object.assign(new Error('JSON required.'),{status:415});
  }
  let length=0;
  const chunks=[];
  for await (const chunk of request) {
    length+=chunk.length;
    if (length>4096) {
      request.resume();
      throw Object.assign(new Error('Request is too large.'),{status:413});
    }
    chunks.push(chunk);
  }
  try {
    const data=JSON.parse(Buffer.concat(chunks));
    if (!data || typeof data!=='object' || Array.isArray(data)) throw new Error();
    return data;
  } catch {
    throw Object.assign(new Error('Invalid JSON object.'),{status:400});
  }
}

const emailPattern = /^[a-z0-9][a-z0-9._%+-]*@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i;

function frontendRedirect(value) {
  if (typeof value!=='string' || value.length>1500) return null;
  if (!value.trim()) return '';
  try {
    const url=new URL(value.trim());
    if (url.protocol!=='https:' || !url.hostname || url.username || url.password ||
        url.hostname==='appassets.androidplatform.net') return null;
    if (url.origin===appOrigin && (url.pathname==='/' || url.pathname==='/index.html')) return null;
    return url.href;
  } catch {
    return null;
  }
}

async function readSettings() {
  const saved = await readFile(settingsPath,'utf8').then(JSON.parse).catch(error=>{
    if (error.code==='ENOENT') return {};
    throw error;
  });
  const initialEmail = process.env.PRIVACY_EMAIL || '';
  return {
    marketEnabled:saved.marketEnabled !== false,
    marketMode:feed ? 'feed' : 'widget',
    notice:typeof saved.notice==='string' ? saved.notice : '',
    privacyEmail:typeof saved.privacyEmail==='string' ? saved.privacyEmail : (emailPattern.test(initialEmail) ? initialEmail : ''),
    redirectUrl:frontendRedirect(saved.redirectUrl) ?? '',
  };
}

function writeSettings(settings) {
  const operation=settingsQueue.catch(()=>{}).then(async()=>{
    await mkdir(dataDirectory,{recursive:true,mode:0o700});
    const temporary=`${settingsPath}.${randomBytes(6).toString('hex')}.tmp`;
    try {
      await writeFile(temporary,JSON.stringify(settings,null,2)+'\n',{mode:0o600,flag:'wx'});
      await rename(temporary,settingsPath);
    } finally {
      await unlink(temporary).catch(()=>{});
    }
  });
  settingsQueue=operation;
  return operation;
}

function isSameOrigin(request) {
  const origin=request.headers.origin;
  if (request.headers['sec-fetch-site']==='cross-site') return false;
  if (appOrigin) return origin===appOrigin;
  return ['127.0.0.1','localhost','[::1]'].some(name=>origin===`http://${name}:${port}`);
}

function sessionId(request) {
  const cookie = (request.headers.cookie || '').split(';').map(value=>value.trim()).find(value=>value.startsWith(`${cookieName}=`));
  return cookie?.slice(cookieName.length+1);
}

function hasSession(request) {
  const id=sessionId(request);
  const expires=sessions.get(id);
  if (!expires) return false;
  if (expires>Date.now()) return true;
  sessions.delete(id);
  return false;
}

function sessionCookie(value,seconds) {
  return `${cookieName}=${value}; Path=/; Max-Age=${seconds}; HttpOnly; SameSite=Strict${secureOrigin ? '; Secure' : ''}`;
}

function prune() {
  const now=Date.now();
  for (const [id,expires] of sessions) if (expires<=now) sessions.delete(id);
  for (const [key,attempt] of attempts) if (attempt.until<=now) attempts.delete(key);
}

let passwordChanging=false;
let passwordRevision=0;

function countAttempt(key,response) {
  prune();
  const now=Date.now();
  const attempt=attempts.get(key) || {count:0,until:now+loginWindow};
  if (attempt.count>=loginLimit) {
    response.setHeader('Retry-After',String(Math.ceil((attempt.until-now)/1000)));
    json(response,429,{error:'Too many attempts. Wait before trying again.'});
    return false;
  }
  attempt.count++;
  attempts.set(key,attempt);
  return true;
}

async function changeAdminPassword(request,response) {
  const {currentPassword,newPassword}=await bodyJson(request);
  if (!hasSession(request)) return json(response,401,{error:'Sign in to the administration panel.'});
  if (typeof newPassword!=='string' || newPassword.length<16 || newPassword.length>200 ||
      !newPassword.trim() || newPassword===currentPassword) {
    return json(response,400,{error:'Choose a different password with 16 to 200 characters.'});
  }
  if (passwordChanging) return json(response,409,{error:'A password change is already in progress.'});
  const key=`password:${sessionId(request)}`;
  if (!countAttempt(key,response)) return;
  passwordChanging=true;
  try {
    if (!await verifyPassword(currentPassword,await loadAdmin())) {
      return json(response,400,{error:'Current password is incorrect.'});
    }
    if (!hasSession(request)) return json(response,401,{error:'Sign in to the administration panel.'});
    await replacePassword(newPassword);
    passwordRevision++;
    sessions.clear();
    attempts.clear();
    response.setHeader('Set-Cookie',sessionCookie('',0));
    return json(response,200,{authenticated:false});
  } finally {
    passwordChanging=false;
  }
}

async function adminApi(request,response,pathname) {
  const method=request.method;
  if (method==='POST' || method==='PUT') {
    if (!isSameOrigin(request)) return json(response,403,{error:'Open the admin panel on the configured app origin.'});
  }
  if (pathname==='/api/admin/session' && method==='GET') {
    return json(response,200,{configured:Boolean(await loadAdmin()),authenticated:hasSession(request)});
  }
  if (pathname==='/api/admin/login' && method==='POST') {
    const revision=passwordRevision;
    const key=request.socket.remoteAddress;
    if (!countAttempt(key,response)) return;
    const admin=await loadAdmin();
    if (!admin) return json(response,503,{error:'Set up an administrator on the server first.'});
    const data=await bodyJson(request);
    if (!await verifyPassword(data.password,admin)) return json(response,401,{error:'Incorrect password.'});
    if (passwordChanging || revision!==passwordRevision) {
      return json(response,409,{error:'The password is changing. Try signing in again.'});
    }
    attempts.delete(key);
    sessions.delete(sessionId(request));
    const id=randomBytes(32).toString('hex');
    sessions.set(id,Date.now()+sessionLength);
    response.setHeader('Set-Cookie',sessionCookie(id,sessionLength/1000));
    return json(response,200,{authenticated:true});
  }
  if (!hasSession(request)) return json(response,401,{error:'Sign in to the administration panel.'});
  if (pathname==='/api/admin/password' && method==='PUT') return changeAdminPassword(request,response);
  if (pathname==='/api/admin/logout' && method==='POST') {
    sessions.delete(sessionId(request));
    response.setHeader('Set-Cookie',sessionCookie('',0));
    return json(response,200,{authenticated:false});
  }
  if (pathname==='/api/admin/settings' && method==='GET') return json(response,200,await readSettings());
  if (pathname==='/api/admin/settings' && method==='PUT') {
    const {marketEnabled,notice,privacyEmail,redirectUrl}=await bodyJson(request);
    if (typeof marketEnabled!=='boolean' || typeof notice!=='string' || notice.length>240 ||
        typeof privacyEmail!=='string' || privacyEmail.length>240 || (privacyEmail && !emailPattern.test(privacyEmail))) {
      return json(response,400,{error:'Use an announcement of up to 240 characters and a valid privacy contact email.'});
    }
    const redirect=redirectUrl===undefined ? (await readSettings()).redirectUrl : frontendRedirect(redirectUrl);
    if (redirect===null) return json(response,400,{error:'Enter a valid HTTPS destination other than this app’s home page.'});
    await writeSettings({marketEnabled,notice:notice.trim(),privacyEmail,redirectUrl:redirect});
    return json(response,200,await readSettings());
  }
  return json(response,404,{error:'Unknown admin endpoint.'});
}

async function refreshQuotes() {
  const headers={Accept:'application/json'};
  if (process.env.MARKET_FEED_TOKEN) headers.Authorization=`Bearer ${process.env.MARKET_FEED_TOKEN}`;
  const result=await fetch(feed,{headers,signal:AbortSignal.timeout(6000),redirect:'error'});
  if (!result.ok) throw new Error('Quote feed unavailable.');
  const {quotes}=await result.json();
  if (!Array.isArray(quotes)) throw new Error('Quote feed is invalid.');
  const valid=new Map();
  for (const quote of quotes) {
    if (!quote || !symbols.has(quote.symbol) || typeof quote.asOf!=='string' ||
        !Number.isFinite(quote.value) || quote.value<=0 || !Number.isFinite(quote.changePercent) ||
        !Number.isFinite(Date.parse(quote.asOf)) || Date.parse(quote.asOf)>Date.now()+60000) continue;
    valid.set(quote.symbol,{symbol:quote.symbol,value:quote.value,changePercent:quote.changePercent,asOf:new Date(quote.asOf).toISOString()});
  }
  if (!valid.size) throw new Error('Quote feed returned no supported quotes.');
  return {quotes:[...valid.values()],source:feedSource};
}

async function marketApi(response) {
  if (!(await readSettings()).marketEnabled || !feed) return json(response,503,{error:'Quote feed is unavailable.'});
  if (quoteCache?.until>Date.now()) return json(response,200,quoteCache.data);
  quoteRequest ??= refreshQuotes().then(data=>{ quoteCache={data,until:Date.now()+15000}; return data; }).finally(()=>{ quoteRequest=null; });
  try {
    return json(response,200,await quoteRequest);
  } catch {
    return json(response,502,{error:'The quote provider is unavailable.'});
  }
}

async function handle(request,response) {
  const url=new URL(request.url,'http://localhost');
  const {pathname}=url;
  if (pathname.startsWith('/api/')) {
    securityHeaders(response);
    if (pathname==='/api/config' && request.method==='GET') return json(response,200,await readSettings());
    if (pathname==='/api/market' && request.method==='GET') return marketApi(response);
    if (pathname.startsWith('/api/admin/')) return adminApi(request,response,pathname);
    return json(response,404,{error:'Unknown endpoint.'});
  }
  securityHeaders(response);
  if (!['GET','HEAD'].includes(request.method)) return json(response,405,{error:'Method unavailable.'});
  if (pathname==='/' || pathname==='/index.html') {
    const {redirectUrl}=await readSettings();
    if (redirectUrl) return response.writeHead(302,{Location:redirectUrl}).end();
  }
  let asset=pathname.slice(1);
  if (pathname==='/' || pathname==='/privacy') asset='index.html';
  if (pathname===adminPagePath) asset='admin.html';
  if (asset==='admin.html' && pathname!==adminPagePath) return json(response,404,{error:'Page unavailable.'});
  if (pathname==='/market-frame') {
    const settings=await readSettings();
    if (!settings.marketEnabled) return json(response,503,{error:'Market Watch is unavailable.'});
    securityHeaders(response,settings.marketMode);
    asset='market.html';
  }
  if (asset==='market.html' && pathname!=='/market-frame') return json(response,404,{error:'Page unavailable.'});
  if (!assets.has(asset)) return json(response,404,{error:'Page unavailable.'});
  let payload=await readFile(resolve(publicDirectory,asset));
  if (asset==='privacy-policy.html') {
    const {privacyEmail}=await readSettings();
    if (emailPattern.test(privacyEmail)) {
      payload=Buffer.from(payload.toString('utf8').replace(
        /<!--pms-contact-->.*?<!--\/pms-contact-->/s,
        `<p>For privacy questions, email <a href="mailto:${privacyEmail}">${privacyEmail}</a>.</p>`
      ));
    }
  }
  response.writeHead(200,{'Content-Type':types[extname(asset)],'Content-Length':payload.length});
  response.end(request.method==='HEAD' ? undefined : payload);
}

const server=createServer((request,response)=>{
  handle(request,response).catch(error=>{
    if (!error.status) console.error('Request error:',error.code||error.name);
    if (!response.headersSent) json(response,error.status||500,{error:error.status ? error.message : 'Server error.'});
    else response.destroy();
  });
});
server.requestTimeout=15000;
server.headersTimeout=8000;
server.listen(port,host,()=>console.log(`FT PMS running at http://${host}:${server.address().port}`));
