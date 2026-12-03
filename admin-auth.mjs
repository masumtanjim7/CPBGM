import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { readFile,rename,unlink,writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { promisify } from 'node:util';

export const dataDirectory = resolve(process.env.DATA_DIR || '.data');
export const adminFile = resolve(dataDirectory,'admin.json');
export const adminPagePath = '/tvs-pms-console';
const derive = promisify(scrypt);

export async function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  const hash = await derive(password,salt,64);
  return {salt,hash:hash.toString('hex')};
}

export async function loadAdmin() {
  const admin = await readFile(adminFile,'utf8').then(JSON.parse).catch(error=>{
    if (error.code==='ENOENT') return null;
    throw error;
  });
  if (admin && (!/^[\da-f]{32}$/.test(admin.salt) || !/^[\da-f]{128}$/.test(admin.hash))) throw new Error('Invalid administrator credential file.');
  return admin;
}

export async function verifyPassword(password, admin) {
  if (!admin || typeof password!=='string' || password.length<16 || password.length>200) return false;
  const hash = await derive(password,admin.salt,64);
  return timingSafeEqual(hash,Buffer.from(admin.hash,'hex'));
}

export async function replacePassword(password) {
  const temporary=`${adminFile}.${randomBytes(8).toString('hex')}.tmp`;
  try {
    await writeFile(temporary,JSON.stringify(await hashPassword(password)),{mode:0o600,flag:'wx'});
    await rename(temporary,adminFile);
  } finally {
    await unlink(temporary).catch(()=>{});
  }
}
