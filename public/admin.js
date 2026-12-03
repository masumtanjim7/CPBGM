const content=document.querySelector('#admin-content');
const logout=document.querySelector('#logout');

async function api(endpoint, options = {}) {
  const controller=new AbortController();
  const timeout=setTimeout(()=>controller.abort(),10000);
  try {
    const response=await fetch(`/api/admin/${endpoint}`,{
      ...options,
      headers: options.body ? {'Content-Type':'application/json'} : undefined,
      signal:controller.signal,
      cache:'no-store',
    });
    const body=await response.json().catch(()=>null);
    if (controller.signal.aborted) throw new Error('The admin server took too long to respond. Try again.');
    if (!response.ok) throw Object.assign(new Error(body?.error || 'Request failed.'),{status:response.status});
    if (!body) throw new Error('The admin server sent an unexpected response. Try again.');
    return body;
  } catch (error) {
    if (controller.signal.aborted) throw new Error('The admin server took too long to respond. Try again.');
    if (error instanceof TypeError) throw new Error('Unable to reach the admin server. Check your connection and try again.');
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

function header(title,description) {
  return `<div class="section-head"><h2>${title}</h2></div><p class="muted small">${description}</p>`;
}

function listenToForm(form,onSubmit) {
  form.addEventListener('submit',async event=>{
    event.preventDefault();
    const submit=form.querySelector('button[type="submit"]');
    const error=form.querySelector('.form-error');
    const status=form.querySelector('[role="status"]');
    error.textContent='';
    if (status) status.textContent='';
    submit.disabled=true;
    try {
      await onSubmit(new FormData(form),status);
    } catch (problem) {
      error.textContent=problem.message;
    } finally {
      submit.disabled=false;
    }
  });
}

function showSetup() {
  logout.hidden=true;
  content.innerHTML=`<section class="surface pad stack">
    ${header('Set up administrator access','Generate an administrator password from the application directory.')}
    <p><code>npm run setup:admin</code></p>
    <button type="button" class="button" id="reload-admin">Check setup</button>
  </section>`;
  content.querySelector('#reload-admin').addEventListener('click',loadPanel);
}

function showLogin(message = '') {
  logout.hidden=true;
  content.innerHTML=`<section class="surface pad stack">
    ${header('Administrator sign-in','Enter your admin password.')}
    <p class="small positive" role="status" id="login-status"></p>
    <form>
      <label class="field"><span>Admin password</span><input name="password" type="password" autocomplete="current-password" maxlength="200" required></label>
      <p class="form-error" role="alert"></p>
      <div><button class="button primary" type="submit">Sign in</button></div>
    </form>
  </section>`;
  content.querySelector('#login-status').textContent=message;
  listenToForm(content.querySelector('form'),async data=>{
    await api('login',{method:'POST',body:JSON.stringify({password:data.get('password')})});
    await loadPanel();
  });
}

function showSettings(settings) {
  logout.hidden=false;
  content.innerHTML=`<section class="surface pad stack">
    ${header('Public app settings','These settings apply to every visitor. Personal budgets, entries and goals stay on each device.')}
    <form id="public-settings">
      <label class="field"><span>Dashboard announcement</span><textarea name="notice" maxlength="240" placeholder="Leave empty to hide"></textarea></label>
      <label class="field"><span>Privacy contact email</span><input name="privacyEmail" type="email" autocomplete="email" maxlength="240" placeholder="privacy@example.com"></label>
      <label class="field"><span>Frontend redirect URL</span><input name="redirectUrl" type="url" inputmode="url" autocomplete="off" maxlength="1500" placeholder="https://example.com/page"></label>
      <p class="small muted">This replaces the user view on the next visit or app launch. Clear the URL to restore the budget app.</p>
      <label class="check-field"><input name="marketEnabled" type="checkbox"> Show market quotes</label>
      <p class="small muted" id="feed-mode"></p>
      <p class="form-error" role="alert"></p>
      <p class="small positive" role="status"></p>
      <div><button class="button primary" type="submit">Save settings</button></div>
    </form>
  </section>
  <details class="surface pad">
    <summary>Change password</summary>
    <form class="pad">
      <p class="muted small">Use 16 to 200 characters. Updating the password signs out all administrator sessions.</p>
      <label class="field"><span>Current password</span><input name="currentPassword" type="password" autocomplete="current-password" maxlength="200" required></label>
      <label class="field"><span>New password</span><input name="newPassword" type="password" autocomplete="new-password" minlength="16" maxlength="200" required></label>
      <label class="field"><span>Confirm new password</span><input name="confirmation" type="password" autocomplete="new-password" minlength="16" maxlength="200" required></label>
      <p class="form-error" role="alert"></p>
      <div><button class="button primary" type="submit">Update password</button></div>
    </form>
  </details>`;
  const form=content.querySelector('#public-settings');
  form.elements.notice.value=settings.notice;
  form.elements.privacyEmail.value=settings.privacyEmail;
  form.elements.redirectUrl.value=settings.redirectUrl ?? '';
  form.elements.marketEnabled.checked=settings.marketEnabled;
  content.querySelector('#feed-mode').textContent=settings.marketMode==='feed' ? 'Quote source: configured server feed.' : 'Quote source: TradingView widget (delay or end-of-day coverage may apply).';
  listenToForm(form,async (data,status)=>{
    const updated={marketEnabled:data.has('marketEnabled'),notice:String(data.get('notice')),privacyEmail:String(data.get('privacyEmail')).trim(),redirectUrl:String(data.get('redirectUrl')).trim()};
    try {
      await api('settings',{method:'PUT',body:JSON.stringify(updated)});
      status.textContent='Settings saved.';
    } catch (error) {
      if (error.status===401) {
        showLogin();
        content.querySelector('.form-error').textContent='Your session expired. Sign in again.';
        return;
      }
      throw error;
    }
  });
  listenToForm(content.querySelector('details form'),async data=>{
    const newPassword=data.get('newPassword');
    if (newPassword!==data.get('confirmation')) throw new Error('The new passwords must match.');
    try {
      await api('password',{method:'PUT',body:JSON.stringify({currentPassword:data.get('currentPassword'),newPassword})});
      showLogin('Password changed. Sign in with your new password.');
    } catch (error) {
      if (error.status===401) {
        showLogin();
        content.querySelector('.form-error').textContent='Your session expired. Sign in again.';
        return;
      }
      throw error;
    }
  });
}

async function loadPanel() {
  logout.hidden=true;
  content.innerHTML='<p class="muted" role="status">Checking admin access…</p>';
  try {
    const session=await api('session');
    if (!session.configured) showSetup();
    else if (!session.authenticated) showLogin();
    else showSettings(await api('settings'));
  } catch (error) {
    if (error.status===401) {
      showLogin();
      return;
    }
    content.innerHTML='<p class="form-error" role="alert"></p><button class="button">Try again</button>';
    content.querySelector('p').textContent=error.message;
    content.querySelector('button').addEventListener('click',loadPanel);
  }
}

logout.addEventListener('click',async()=>{
  logout.disabled=true;
  try {
    await api('logout',{method:'POST',body:'{}'});
    showLogin();
  } catch (error) {
    await loadPanel();
    const message=content.querySelector('[role="alert"]');
    if (message && error.status!==401) message.textContent=error.message;
  } finally {
    logout.disabled=false;
  }
});

loadPanel();
