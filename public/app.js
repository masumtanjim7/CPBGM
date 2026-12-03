import { icon } from './icons.js';
import { categories, storageKey, currencyStorageKey, currencyCodes, fractionDigits, localDay, dateFrom, monthOf, dateIn, makeId, moveMonth, fromInput, summarize, initialState, exampleLedger } from './ledger.js';

const app = document.querySelector('#app');
const dialog = document.querySelector('#dialog');
const status = document.querySelector('#status');
const today = localDay();
const currentMonth = monthOf(today);
let activeMonth = currentMonth;
let appConfig = {notice:'', privacyEmail:''};
let filter = 'all';
let noticeTimer;
let dialogOpener;
const currencyKey = `${storageKey}:currency`;
let currency = readCurrency();
let state = readState();

function readCurrency() {
  try {
    const selected = localStorage.getItem(currencyKey);
    if (currencyCodes.includes(selected)) return selected;
    const legacy = JSON.parse(localStorage.getItem(storageKey));
    if (legacy?.entries?.length || legacy?.goals?.length || Object.keys(legacy?.budgets ?? {}).length) return 'INR';
  } catch {}
  return 'USD';
}

function chooseCurrency(code) {
  if (code === currency || !currencyCodes.includes(code)) return;
  try {
    localStorage.setItem(currencyKey,code);
  } catch {
    const picker = app.querySelector('#ledger-currency');
    if (picker) picker.value = currency;
    notify('Device storage is unavailable. Your currency could not be saved.');
    return;
  }
  currency = code;
  state = readState();
  render();
  app.querySelector('#ledger-currency')?.focus();
}

function readState() {
  const initial = initialState();
  try {
    const stored = JSON.parse(localStorage.getItem(currencyStorageKey(currency)));
    if (stored && Array.isArray(stored.entries) && Array.isArray(stored.goals)) {
      const settings = {...initial.settings,...stored.settings};
      delete settings.language;
      return {...initial,...stored,settings};
    }
  } catch {}
  return initial;
}

const locale = 'en';
const h = value => String(value ?? '').replace(/[&<>"']/g, character => (
  {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[character]
));
const localText = (record, key) => h(record[key]);
const scale = () => 10 ** fractionDigits(currency);
const majorAmount = amount => amount / scale();
const readAmount = value => fromInput(value,fractionDigits(currency));
const currencyNames = typeof Intl.DisplayNames === 'function' ? new Intl.DisplayNames([locale],{type:'currency'}) : null;
const money = amount => new Intl.NumberFormat(locale,{
  style:'currency',currency,minimumFractionDigits:0,maximumFractionDigits:fractionDigits(currency)
}).format(majorAmount(amount));
const shownMoney = amount => state.settings.hidden ? '••••' : money(amount);
const displayDate = (date, options) => new Intl.DateTimeFormat(locale, options).format(dateFrom(date));
const dayLabel = date => displayDate(date,{day:'numeric',month:'short'});
const monthLabel = () => displayDate(dateIn(activeMonth,1),{month:'long',year:'numeric'});
const categoryFor = id => categories.find(category => category.id === id) ?? {id:'in',en:'Income',color:'var(--positive)'};
const categoryLabel = category => category.en;
const sample = () => exampleLedger(currentMonth,today,scale());
const goals = () => state.settings.demo ? sample().goals : state.goals;
const dueGoals = () => state.goals.filter(goal => goal.reminder && goal.reminder <= today && goal.saved < goal.target);
const entries = () => (state.settings.demo ? sample().entries : state.entries)
  .filter(entry => monthOf(entry.date) === activeMonth)
  .sort((a,b) => b.date.localeCompare(a.date));
const limit = () => state.settings.demo && activeMonth === currentMonth ? sample().budget : Number(state.budgets[activeMonth] ?? 0);
const paths = {budget:'#budget',entries:'#entries',report:'#report',goals:'#goals',profile:'#profile',privacy:'/privacy'};

function route() {
  if (location.pathname === '/privacy') return 'privacy';
  const view = location.hash.slice(1);
  return view !== 'privacy' && Object.hasOwn(paths,view) ? view : 'budget';
}

function notify(message) {
  clearTimeout(noticeTimer);
  status.textContent = message;
  noticeTimer = setTimeout(() => { status.textContent = ''; }, 4300);
}

function write(next) {
  try {
    localStorage.setItem(currencyStorageKey(currency),JSON.stringify(next));
    state = next;
    return true;
  } catch {
    notify('Device storage is unavailable. Your change could not be saved.');
    return false;
  }
}

function save(update, message, real = true) {
  const next = structuredClone(state);
  if (real) next.settings.demo = false;
  update(next);
  if (!write(next)) return;
  closeDialog();
  render();
  if (message) notify(message);
}

function brand() {
  return `<a class="brand" href="/#budget"><img class="brand-logo" src="/assets/pms-icon-64.png?v=cpbgm-logo-2" alt="" width="40" height="40">CPBGM</a>`;
}

function nav(view, mobile = false) {
  const selected = view === 'report' || (view === 'entries' && !mobile) ? 'budget' : view;
  const items = mobile ? [
    ['budget','Home','rent'],
    ['goals','Goals'],['entries','Entries','list'],
    ['profile','Profile'],
  ] : [
    ['budget','Budget'],['goals','Goals'],
    ['profile','Profile'],
  ];
  return `<nav class="${mobile ? 'mobile-nav' : 'nav'}" aria-label="Main navigation">${
    items.map(([id,label,glyph = id]) => `<a class="nav-link" href="/${paths[id]}"${selected === id ? ' aria-current="page"' : ''}>${icon(glyph)}<span>${label}</span></a>`).join('')
  }</nav>`;
}

function bell(className = '') {
  const pending = dueGoals().length;
  const label = pending ? `${pending} goal ${pending===1 ? 'reminder' : 'reminders'} due` : 'Goal reminders';
  return `<button type="button" class="icon-button ${className}" data-action="reminders" aria-label="${label}" title="${label}">${icon('bell')}${pending ? '<span class="notice-indicator"></span>' : ''}</button>`;
}

function pageHead(title, subtitle, actions = '') {
  return `<header class="page-head"><div><h1>${title}</h1><p class="muted">${subtitle}</p></div>${actions ? `<div class="page-tools">${actions}</div>` : ''}</header>`;
}

function render() {
  const view = route();
  document.documentElement.lang = 'en';
  document.documentElement.dataset.theme = state.settings.theme;
  document.querySelector('meta[name="theme-color"]').content = state.settings.theme === 'light' ? '#edf3f9' : '#101415';
  const content = {budget:dashboard,entries:entryPage,report:reportPage,goals:goalsPage,profile:profilePage,privacy:privacyPage}[view]();
  app.innerHTML = `<a class="skip" href="#main">Skip to content</a>
    <div class="layout"><aside class="sidebar">${brand()}${nav(view)}
    <div class="sidebar-end"><a class="nav-link" href="/privacy"${view === 'privacy' ? ' aria-current="page"' : ''}>${icon('lock',17)}Privacy policy</a>
    <div class="device-status">${icon('lock',14)}Stored on this device</div></div></aside>
    <header class="mobile-head">${brand()}${bell()}</header>
    <main id="main" class="workspace" tabindex="-1">${content}</main>${nav(view,true)}</div>`;
}

function monthControl() {
  return `<div class="month-control" role="group" aria-label="Report month">
    <button type="button" data-action="previous" aria-label="Previous month">${icon('left',17)}</button>
    <strong aria-live="polite">${monthLabel()}</strong>
    <button type="button" data-action="next" aria-label="Next month">${icon('right',17)}</button>
  </div>`;
}

function budgetTabs(view) {
  return `<nav class="subnav" aria-label="Budget pages">${
    [['budget','Overview'],['entries','Entries'],['report','Monthly report']]
      .map(([id,label]) => `<a href="${paths[id]}"${view===id?' aria-current="page"':''}>${label}</a>`).join('')
  }</nav>`;
}

function tile(name, color = '') {
  return `<span class="tile-icon"${color ? ` style="--tile:${color}"` : ''}>${icon(name,19)}</span>`;
}

function demoNotice() {
  return state.settings.demo ? `<div class="notice"><span>${icon('info',17)}You’re viewing sample data.</span><button class="text-button" data-action="start">Start tracking${icon('right',15)}</button></div>` : '';
}

function adminNotice() {
  return appConfig.notice ? `<div class="notice"><span>${icon('info',17)}${h(appConfig.notice)}</span></div>` : '';
}

function balanceCard(totals) {
  const visibility = state.settings.hidden;
  const hideLabel = visibility ? 'Show balance amounts' : 'Hide balance amounts';
  return `<section class="hero" aria-labelledby="balance-heading"><div class="orbit" aria-hidden="true"></div>
    <div class="hero-top"><div class="hero-label"><span id="balance-heading">Monthly balance</span><button class="visibility-toggle" type="button" data-action="visibility" aria-label="${hideLabel}" title="${hideLabel}">${icon(visibility?'eyeOff':'eye',17)}</button></div><span class="currency">${currency}</span></div>
    <div class="hero-amount numbers">${shownMoney(totals.balance)}</div>
    <div class="hero-foot">
    <div class="hero-stat">${tile('in')}<div><span>Income</span><strong class="numbers">${shownMoney(totals.income)}</strong></div></div>
    <div class="hero-stat"><span class="tile-icon cost">${icon('out',19)}</span><div><span>Expenses</span><strong class="numbers">${shownMoney(totals.expense)}</strong></div></div></div>
  </section>`;
}

function progress(value, label, color = '') {
  const width = Math.max(0,Math.min(100,value));
  return `<div class="track" role="progressbar" aria-label="${label}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${width}"${color ? ` style="--progress:${color}"` : ''}><div style="width:${width}%"></div></div>`;
}

function budgetCard(totals) {
  const target = limit();
  const percent = target ? Math.round(totals.expense / target * 100) : 0;
  const remaining = target - totals.expense;
  const over = target && remaining < 0;
  const label = 'Monthly budget';
  const remainder = target ? `${money(Math.abs(remaining))} ${over ? 'over budget' : 'remaining'}` : 'Set a limit for this month';
  return `<section class="surface pad budget-surface">
    <div class="section-head"><h2 class="section-title">${icon('wallet',18)}${label}</h2><button class="button ghost" data-action="budget">${target ? 'Edit' : 'Set budget'}</button></div>
    <div class="numbers"><strong class="budget-spent">${money(totals.expense)}</strong><span class="small muted">${target ? ` / ${money(target)}` : ''}</span></div>
    ${progress(percent,label,over ? 'var(--negative)' : '')}
    <div class="layout-row budget-foot"><span>${target ? `${percent}% used` : 'No limit set'}</span><strong${over ? ' class="negative"' : ''}>${remainder}</strong></div>
  </section>`;
}

function quickActions() {
  const items = [
    ['entry-expense','out','var(--negative)','Add expense'],
    ['entry-income','in','var(--positive)','Add income'],
    ['budget','wallet','var(--accent)','Set budget'],
    ['report','chart','var(--violet)','View report'],
  ];
  return `<div class="actions">${items.map(([id,glyph,color,label]) => id === 'report'
    ? `<a class="quick-action surface" href="#report">${tile(glyph,color)}<span>${label}</span></a>`
    : `<button class="quick-action surface" data-action="${id}">${tile(glyph,color)}<span>${label}</span></button>`).join('')}</div>`;
}

function spendingChart(totals) {
  let offset = 0;
  const slices = categories.filter(category => totals.totals[category.id]).map(category => {
    const start = offset;
    offset += totals.totals[category.id] / totals.expense * 100;
    return `${category.color} ${start}% ${offset}%`;
  });
  const fill = slices.length ? ` style="--slices:conic-gradient(${slices.join(',')})"` : '';
  return `<details class="surface spending-details">
  <summary><span class="section-title">${icon('pie',18)}Spending breakdown</span>${icon('down',18)}</summary>
  <div class="pie-body"><div class="donut"${fill} aria-hidden="true"><div class="donut-value"><span>Total spent</span><strong class="numbers">${money(totals.expense)}</strong></div></div>
  <ul class="legend">${[...categories].sort((a,b)=>totals.totals[b.id]-totals.totals[a.id]).map(category => `<li><span class="dot" style="--dot:${category.color}" aria-hidden="true"></span><span>${categoryLabel(category)}</span><strong>${money(totals.totals[category.id])}</strong></li>`).join('')}</ul></div></details>`;
}

function cashFlow(totals) {
  const noActivity = !totals.income && !totals.expense;
  const biggest = Math.max(100, ...totals.weeks.flatMap(week => Object.values(week)));
  const step = 10 ** Math.floor(Math.log10(biggest / 3));
  const ceiling = Math.ceil(biggest / (3 * step)) * 3 * step;
  const axes = [ceiling,ceiling * 2 / 3,ceiling / 3,0];
  const flowTitle = 'Weekly cash flow';
  const axisFormat = value => new Intl.NumberFormat(locale,{notation:'compact',maximumFractionDigits:1}).format(majorAmount(value));
  return `<section class="surface pad chart-card"><div class="section-head"><h2 class="section-title">${icon('chart',18)}${flowTitle}</h2></div>
    ${noActivity ? `<p class="empty">Add entries to see your weekly cash flow.</p>` : `<div class="bar-chart" role="img" aria-label="${totals.weeks.map((week,index)=>`Week ${index+1}: income ${money(week.income)}, expenses ${money(week.expense)}`).join('. ')}">
    <div class="bar-axis" aria-hidden="true">${axes.map(amount=>`<span>${axisFormat(amount)}</span>`).join('')}</div>
    <div class="bar-area" aria-hidden="true">${totals.weeks.map(week=>`<div class="bar-group"><div class="bar" style="--height:${week.income/ceiling*100}%;--bar:var(--chart-income)"></div><div class="bar" style="--height:${week.expense/ceiling*100}%;--bar:var(--chart-expense)"></div></div>`).join('')}</div>
    <div class="bar-labels" aria-hidden="true">${totals.weeks.map((_,index)=>`<span>W${index+1}</span>`).join('')}</div></div>`}
    <div class="inline-legend"><span><i class="dot" style="--dot:var(--chart-income)"></i>Income</span><span><i class="dot" style="--dot:var(--chart-expense)"></i>Expenses</span></div>
  </section>`;
}

function transactions(records, compact = false) {
  const recentTitle = compact ? 'Recent entries' : 'Monthly entries';
  const selection = compact ? records.slice(0,5) : records.filter(entry=>filter==='all'||entry.type===filter);
  const empty = records.length ? 'No entries match this filter.' : 'No entries for this month yet.';
  return `<section class="surface pad"><div class="section-head"><h2 class="section-title">${icon('list',18)}${recentTitle}</h2>${compact ? `<a class="text-button" href="#entries">View all${icon('right',15)}</a>` : ''}</div>
  ${compact ? '' : `<div class="subnav" role="group" aria-label="Entry filter"><div class="choice">${[['all','All'],['income','Income'],['expense','Expenses']].map(([id,label])=>`<button type="button" data-action="filter" data-id="${id}" aria-pressed="${filter===id}">${label}</button>`).join('')}</div></div>`}
  ${selection.length ? `<ul class="transaction-list">${selection.map(entry=>{
    const category = categoryFor(entry.category);
    const income = entry.type === 'income';
    return `<li><button type="button" class="transaction" data-action="edit-entry" data-id="${h(entry.id)}">${tile(category.id,category.color)}<span><span class="transaction-name">${localText(entry,'note') || categoryLabel(category)}</span><span class="transaction-meta">${categoryLabel(category)} · ${dayLabel(entry.date)}</span></span><strong class="${income ? 'positive' : ''} numbers">${income ? '+' : '−'}${money(entry.amount)}</strong>${icon('right',15)}</button></li>`;
  }).join('')}</ul>` : `<p class="empty">${empty}</p>`}</section>`;
}

function dashboard() {
  const records = entries();
  const totals = summarize(records);
  return `${pageHead('Budget overview','Track your income, expenses and monthly plan.',`${monthControl()}${bell('desktop-bell')}`)}
    ${adminNotice()}${demoNotice()}
    <div class="overview-grid">${balanceCard(totals)}${budgetCard(totals)}</div>${quickActions()}
    <div class="stack">${cashFlow(totals)}${transactions(records,true)}</div>`;
}

function entryPage() {
  return `${pageHead('Entries','Review and edit your recorded income and expenses.',monthControl())}
  ${budgetTabs('entries')}${demoNotice()}<div class="subnav"><button class="button primary" data-action="entry-expense">${icon('plus',17)}Add expense</button><button class="button" data-action="entry-income">${icon('plus',17)}Add income</button></div>${transactions(entries())}`;
}

function reportPage() {
  const totals = summarize(entries());
  return `${pageHead('Monthly report','Review totals, spending categories and weekly activity.',monthControl())}
  ${budgetTabs('report')}${demoNotice()}<div class="overview-grid">${balanceCard(totals)}${budgetCard(totals)}</div>
  <div class="stack">${spendingChart(totals)}${cashFlow(totals)}<section class="surface pad layout-row"><div><h2>Download report</h2><p class="muted small">Monthly summary, category totals and entries in CSV format.</p></div><button class="button" data-action="export">${icon('download',18)} CSV</button></section></div>`;
}

function goalsPage() {
  const items = goals();
  return `${pageHead('Savings goals','Set a target and record what you’ve saved.',`<button class="button primary" data-action="new-goal">${icon('plus',18)}New goal</button>`)}
  ${demoNotice()}${dueGoals().length ? `<div class="notice"><span>${icon('bell',17)}You have goals with reminders due.</span><button class="text-button" data-action="reminders">View reminders</button></div>` : ''}
  <div class="goals-grid">${items.length ? items.map(goal=>{
    const percent = Math.round(goal.saved / goal.target * 100);
    const complete = goal.saved >= goal.target;
    const due = goal.reminder && goal.reminder <= today;
    return `<section class="surface pad goal-card">
      <div class="layout-row"><div class="goal-title">${tile('goals','var(--violet)')}<h2>${localText(goal,'name')}</h2></div><span class="tag${complete ? ' positive' : ''}">${complete ? 'Reached' : `${percent}%`}</span></div>
      ${progress(percent,'Goal progress','var(--violet)')}
      <p class="numbers"><strong>${money(goal.saved)}</strong> <span class="muted">of ${money(goal.target)}</span></p>
      <p class="small ${due && !complete ? 'negative' : 'muted'}">${goal.reminder ? `Reminder · ${displayDate(goal.reminder,{day:'numeric',month:'short',year:'numeric'})}` : 'No reminder set'}</p>
      <div class="goal-actions"><button class="button" data-action="add-savings" data-id="${h(goal.id)}">${icon('plus',16)}Log savings</button><button class="button ghost" data-action="edit-goal" data-id="${h(goal.id)}">${icon('edit',16)}Edit</button>${goal.reminder && !state.settings.demo ? `<button class="button ghost" data-action="calendar" data-id="${h(goal.id)}">${icon('calendar',16)}Calendar</button>` : ''}</div>
    </section>`;
  }).join('') : `<div class="surface pad"><p class="empty">Create your first goal to start tracking your savings.</p></div>`}</div>`;
}

function choices(key, options) {
  return `<div class="choice" role="group" aria-label="Theme">${options.map(([value,label])=>`<button data-action="${key}" data-id="${value}" aria-pressed="${state.settings[key]===value}">${label}</button>`).join('')}</div>`;
}

function profilePage() {
  const hasRecords = state.entries.length || state.goals.length || Object.keys(state.budgets).length;
  return `${pageHead('Profile','Manage your currency, appearance and local data.')}
  <div class="profile-grid">
    <section class="surface pad"><h2>Preferences</h2>
    <label class="field"><span>Ledger currency</span><select id="ledger-currency" aria-describedby="currency-note">
      ${currencyCodes.map(code=>`<option value="${code}"${code===currency?' selected':''}>${code}${currencyNames ? ` · ${h(currencyNames.of(code))}` : ''}</option>`).join('')}
    </select></label>
    <p id="currency-note" class="small muted">Each currency has its own entries, budgets and goals.</p>
    <div class="setting"><span class="setting-label">${icon('sun',18)}Theme</span>${choices('theme',[['dark','Dark'],['light','Light']])}</div></section>
    <section class="surface pad"><h2>About</h2>
    <div class="setting"><span class="setting-label">${icon('info',18)}CPBGM</span><span class="tag">v1.0</span></div>
    <p class="muted small">Track income, expenses and savings in your chosen currency.</p>
    <div class="setting"><a class="text-button" href="/privacy">${icon('lock',17)}Privacy policy${icon('right',15)}</a></div></section>
    <section class="surface pad"><h2>Device data</h2>
    <p class="empty">Your entries, budgets and goals are stored in this browser or WebView. Clearing app data removes these records.</p>
    ${state.settings.demo ? `<button class="button primary" data-action="start">Start tracking</button>`
      : hasRecords ? `<button class="button danger" data-action="clear">${icon('trash',17)}Clear local records</button>`
      : `<button class="button" data-action="sample">View sample data</button>`}</section>
  </div>`;
}

function privacyPage() {
  const email = h(appConfig.privacyEmail);
  return `<div class="policy">${pageHead('Privacy policy','CPBGM · Effective 28 November 2026')}
    <article class="surface pad">
    <h2>Information stored on your device</h2>
    <p>Your income and expense entries, notes, budgets, savings goals, reminder dates and preferences stay in the local storage of your browser or Android WebView. The budgeting workspace uses no account and sends none of those records to our server or the market data provider. The app does not connect to banks or request payment details.</p>
    <h2>Market data and hosting</h2>
    <p>The Android app contacts the CPBGM server at startup to check whether a destination page is configured. If one is set, the app opens it inside the app window. That site handles information you enter under its own privacy policy. This check does not include your bookkeeping records.</p>
    <p>When Market Watch uses TradingView, your browser loads a third-party widget. TradingView receives normal connection information, including your IP address and device or browser information. TradingView’s privacy policy explains its practices. When a configured quote feed is used, the app server requests index quotes on your behalf. Your ledger is never included in either request. <a href="https://www.tradingview.com/privacy-policy/" target="_blank" rel="noopener noreferrer">TradingView privacy policy</a></p>
    <p>Our hosting provider may process ordinary web request information, such as IP address and request time, to deliver and secure the website. CPBGM does not include advertising or third-party analytics outside the optional market widget. Administrative users receive a session cookie for access control.</p>
    <h2>Retention, exports and deletion</h2>
    <p>Local records remain until you clear them in Profile or remove the site or app data. CSV reports and calendar reminders are downloaded to your device. You control where you save or share those files and can remove them using your file manager or calendar.</p>
    <h2>Privacy contact</h2>
    <p>${email ? `<a href="mailto:${email}">${email}</a>` : appConfig.nativeApp
      ? 'For privacy questions, use the developer contact listed under App support on Google Play.'
      : 'For privacy questions, contact the developer through the channel where you received this preview.'}</p>
    </article></div>`;
}

function openDialog(title, content, submit) {
  dialogOpener = document.activeElement;
  dialog.innerHTML = `<div class="section-head"><h2 id="dialog-title">${title}</h2><button type="button" class="icon-button" data-action="close" aria-label="Close">${icon('close',18)}</button></div>${content}`;
  if (submit) {
    dialog.querySelector('form').addEventListener('submit',event=>{
      event.preventDefault();
      const error = dialog.querySelector('.form-error');
      if (error) error.textContent = '';
      submit(new FormData(event.currentTarget),error);
    });
  }
  if (!dialog.open) dialog.showModal();
  const focus = dialog.querySelector('input,select,textarea') ?? dialog.querySelector('button');
  focus?.focus();
}

function closeDialog() {
  if (dialog.open) dialog.close();
}

dialog.addEventListener('close',()=>{ if (dialogOpener?.isConnected) dialogOpener.focus(); });

const errorSlot = '<p class="form-error" role="alert"></p>';
const field = (label,control) => `<label class="field"><span>${label}</span>${control}</label>`;
const amountField = (label,name,value = '',min = 1 / scale()) => field(label,`<input type="number" name="${name}" inputmode="${fractionDigits(currency) ? 'decimal' : 'numeric'}" min="${min}" max="${1000000000 - 1 / scale()}" step="${1 / scale()}" placeholder="${(0).toFixed(fractionDigits(currency))}" value="${h(value)}" required>`);
const formActions = (label, remove = '') => `<div class="form-actions">${remove}<button class="button ghost" type="button" data-action="close">Cancel</button><button class="button primary" type="submit">${label}</button></div>`;
const invalidAmount = () => fractionDigits(currency)
  ? `Enter a valid amount with up to ${fractionDigits(currency)} decimal places.`
  : 'Enter a valid whole amount.';

function entryForm(type, record) {
  if (record?.id.startsWith('sample-')) {
    openDialog(localText(record,'note'),`<p class="muted">${categoryLabel(categoryFor(record.category))} · ${dayLabel(record.date)} · ${money(record.amount)}</p><div class="form-actions"><button class="button primary" data-action="start">Start tracking</button></div>`);
    return;
  }
  const income = type === 'income';
  const formTitle = record ? 'Edit entry' : (income ? 'Add income' : 'Add expense');
  const selected = record?.date ?? (activeMonth === currentMonth ? today : dateIn(activeMonth,1));
  const options = categories.map(category=>`<option value="${category.id}"${category.id===record?.category?' selected':''}>${categoryLabel(category)}</option>`).join('');
  const categoryField = income ? '' : field('Category',`<select name="category" required><option value="" disabled${record?'':' selected'}>Choose a category</option>${options}</select>`);
  const remove = record ? `<button class="button danger" type="button" data-action="delete-entry" data-id="${record.id}">${icon('trash',16)}Delete</button>` : '';
  openDialog(formTitle,`<form>${amountField(`Amount (${currency})`,'amount',record ? majorAmount(record.amount) : '')}
    ${categoryField}${field('Date',`<input type="date" name="date" min="1900-01-01" max="2100-12-31" required value="${selected}">`)}
    ${field('Note (optional)',`<input name="note" maxlength="90" value="${h(record?.note)}" placeholder="${income ? 'e.g. Salary' : 'e.g. Groceries'}">`)}
    ${errorSlot}${formActions('Save entry',remove)}</form>`,(data,error)=>{
    const amount = readAmount(data.get('amount'));
    if (!amount) { error.textContent = invalidAmount(); return; }
    const date = String(data.get('date'));
    const entry = {id:record?.id ?? makeId(),type,date,amount,category:income?'income':data.get('category'),note:String(data.get('note')).trim()};
    if (!income && !categories.some(category=>category.id===entry.category)) return;
    save(next=>{
      next.entries = next.entries.filter(item=>item.id!==entry.id);
      next.entries.push(entry);
    },'Entry saved');
    if (state.entries.some(item=>item.id===entry.id) && activeMonth!==monthOf(date)) {
      activeMonth = monthOf(date);
      render();
    }
  });
}

function budgetForm() {
  const month = activeMonth;
  openDialog('Set monthly budget',`<form><p class="muted">${monthLabel()} · Set your total expense limit. Use zero to clear it.</p>
    ${amountField(`Budget limit (${currency})`,'limit',state.budgets[month] ? majorAmount(state.budgets[month]) : '',0)}
    ${errorSlot}${formActions('Save budget')}</form>`,(data,error)=>{
    const amount = readAmount(data.get('limit'));
    if (amount===null) { error.textContent=invalidAmount(); return; }
    save(next=>{
      if (amount) next.budgets[month]=amount;
      else delete next.budgets[month];
    },'Monthly budget saved');
  });
}

function goalForm(goal) {
  if (goal?.id.startsWith('sample-')) { showSampleStart(); return; }
  const title = goal ? 'Edit goal' : 'New savings goal';
  const remove = goal ? `<button class="button danger" type="button" data-action="delete-goal" data-id="${goal.id}">${icon('trash',16)}Delete</button>` : '';
  openDialog(title,`<form>${field('Goal name',`<input name="name" maxlength="75" required value="${h(goal?.name)}" placeholder="e.g. Emergency fund">`)}
    ${amountField(`Target (${currency})`,'target',goal ? majorAmount(goal.target) : '')}
    ${amountField(`Saved so far (${currency})`,'saved',goal ? majorAmount(goal.saved) : '0',0)}
    ${field('Reminder date (optional)',`<input type="date" name="reminder" min="1900-01-01" max="2100-12-31" value="${h(goal?.reminder)}">`)}
    ${errorSlot}${formActions('Save goal',remove)}</form>`,(data,error)=>{
    const name = String(data.get('name')).trim();
    const target = readAmount(data.get('target'));
    const saved = readAmount(data.get('saved'));
    if (!name) { error.textContent='Enter a name for your goal.'; return; }
    if (!target || saved===null) { error.textContent=invalidAmount(); return; }
    const update = {id:goal?.id ?? makeId(),name,target,saved,reminder:data.get('reminder')};
    save(next=>{
      next.goals = goal ? next.goals.map(item=>item.id===goal.id?update:item) : [...next.goals,update];
    },'Goal saved');
  });
}

function logSavings(goal) {
  if (!goal) return;
  if (goal.id.startsWith('sample-')) { showSampleStart(); return; }
  openDialog('Log savings',`<form><p class="muted">${h(goal.name)}</p>${amountField(`Amount saved (${currency})`,'amount')}${errorSlot}${formActions('Log amount')}</form>`,(data,error)=>{
    const amount = readAmount(data.get('amount'));
    if (!amount || goal.saved+amount>=1000000000 * scale()) { error.textContent=invalidAmount(); return; }
    save(next=>{ next.goals.find(item=>item.id===goal.id).saved += amount; },'Savings recorded');
  });
}

function showSampleStart() {
  openDialog('Sample goal',`<p class="muted">Start tracking to create and update your own goals.</p><div class="form-actions"><button class="button primary" data-action="start">Start tracking</button></div>`);
}

function reminders() {
  const due = dueGoals();
  const inner = due.length ? `<ul>${due.map(goal=>`<li>${h(goal.name)} · ${dayLabel(goal.reminder)}</li>`).join('')}</ul>` : `<p class="muted">No reminders are due. Set a reminder date on any savings goal.</p>`;
  openDialog('Goal reminders',`${inner}<div class="form-actions"><a class="button primary" href="/#goals" data-action="close">View goals</a></div>`);
}

function confirmChange(title, details, onConfirm) {
  openDialog(title,`<form><p class="muted">${details}</p>${formActions('Delete')}</form>`,onConfirm);
}

function download(name, type, body) {
  if (window.PmsFiles?.postMessage) {
    window.PmsFiles.postMessage(JSON.stringify({name,body}));
    return false;
  }
  const url = URL.createObjectURL(new Blob([body],{type}));
  const link = Object.assign(document.createElement('a'),{href:url,download:name});
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),3000);
  return true;
}

function exportReport() {
  const records = entries();
  const total = summarize(records);
  const csvField = value => {
    let safe = String(value ?? '');
    if (typeof value==='string' && /^\s*[=+\-@\t\r]/.test(safe)) safe = `'${safe}`;
    return `"${safe.replaceAll('"','""')}"`;
  };
  const rows = [
    ['CPBGM',activeMonth,state.settings.demo ? 'Sample data' : 'Local ledger'],[],
    [`Income (${currency})`,majorAmount(total.income)],[`Expenses (${currency})`,majorAmount(total.expense)],[`Balance (${currency})`,majorAmount(total.balance)],[`Budget (${currency})`,majorAmount(limit())],[],
    ['Category',`Expenses (${currency})`],...categories.map(category=>[category.en,majorAmount(total.totals[category.id])]),[],
    ['Date','Type','Category',`Amount (${currency})`,'Note'],
    ...records.map(record=>[record.date,record.type,categoryFor(record.category).en,majorAmount(record.amount),record.note]),
  ];
  if (download(`cpbgm-report-${activeMonth}-${currency}.csv`,'text/csv;charset=utf-8','\ufeff'+rows.map(row=>row.map(csvField).join(',')).join('\r\n'))) {
    notify('Report downloaded');
  }
}

function calendarReminder(goal) {
  if (!goal?.reminder) return;
  const day = goal.reminder.replaceAll('-','');
  const stamp = new Date().toISOString().replace(/[-:]|\.\d{3}/g,'');
  const title = goal.name.replaceAll('\\','\\\\').replaceAll(',','\\,').replaceAll(';','\\;').replace(/[\r\n]/g,' ');
  const fold = line => {
    const encoder = new TextEncoder();
    let width = 0;
    let output = '';
    for (const character of line) {
      const size = encoder.encode(character).length;
      if (width+size>75) { output+='\r\n '; width=1; }
      output+=character;
      width+=size;
    }
    return output;
  };
  const rows = ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//CPBGM//Savings Goals//EN','CALSCALE:GREGORIAN','BEGIN:VEVENT',
    `UID:${goal.id}@pms-fast-track`,`DTSTAMP:${stamp}`,`DTSTART;VALUE=DATE:${day}`,`SUMMARY:${title}`,
    'BEGIN:VALARM','ACTION:DISPLAY','TRIGGER;RELATED=START:PT0M','DESCRIPTION:CPBGM savings reminder','END:VALARM','END:VEVENT','END:VCALENDAR',''];
  if (download('pms-savings-reminder.ics','text/calendar;charset=utf-8',rows.map(fold).join('\r\n'))) {
    notify('Open the downloaded file in your calendar.');
  }
}

document.addEventListener('click',event=>{
  if (event.target.closest('.skip')) {
    event.preventDefault();
    app.querySelector('main')?.focus();
    return;
  }
  const button = event.target.closest('[data-action]');
  if (!button) return;
  const {action,id} = button.dataset;
  const goal = () => goals().find(item=>item.id===id);
  const doAction = {
    close:closeDialog,
    previous:()=>{ if (activeMonth>'1900-01') activeMonth=moveMonth(activeMonth,-1); render(); focusAction(action); },
    next:()=>{ if (activeMonth<'2100-12') activeMonth=moveMonth(activeMonth,1); render(); focusAction(action); },
    start:()=>save(()=>{},'Your personal tracker is ready'),
    sample:()=>save(next=>{ next.settings.demo=true; },'Sample data enabled',false),
    visibility:()=>{ save(next=>{ next.settings.hidden=!next.settings.hidden; },'',false); focusAction(action); },
    'entry-expense':()=>entryForm('expense'),
    'entry-income':()=>entryForm('income'),
    'edit-entry':()=>{ const record=entries().find(item=>item.id===id); if (record) entryForm(record.type,record); },
    'delete-entry':()=>confirmChange('Delete entry?','This removes the entry from this device and updates the report.',()=>save(next=>{ next.entries=next.entries.filter(item=>item.id!==id); },'Entry deleted')),
    budget:budgetForm,
    'new-goal':()=>goalForm(),
    'edit-goal':()=>{ if (goal()) goalForm(goal()); },
    'delete-goal':()=>confirmChange('Delete goal?','The goal and its recorded progress will be erased.',()=>save(next=>{ next.goals=next.goals.filter(item=>item.id!==id); },'Goal deleted')),
    'add-savings':()=>logSavings(goal()),
    calendar:()=>calendarReminder(goal()),
    reminders,
    export:exportReport,
    filter:()=>{ filter=id; render(); focusAction(action,id); },
    theme:()=>{ save(next=>{ next.settings.theme=id; },'',false); focusAction(action,id); },
    clear:()=>confirmChange('Clear local records?','This permanently deletes all entries, budgets and goals in the selected currency.',()=>save(next=>Object.assign(next,{entries:[],budgets:{},goals:[]}),'Local records cleared')),
  }[action];
  doAction?.();
});

function focusAction(action,id) {
  app.querySelector(`[data-action="${action}"]${id ? `[data-id="${id}"]` : ''}`)?.focus({preventScroll:true});
}

window.addEventListener('hashchange',()=>{
  if (location.hash==='#main') return;
  closeDialog();
  render();
  window.scrollTo(0,0);
  app.querySelector('main')?.focus({preventScroll:true});
});

app.addEventListener('change',event=>{
  if (event.target.id==='ledger-currency') chooseCurrency(event.target.value);
});

window.addEventListener('storage',event=>{
  if (event.key!==currencyKey && event.key!==currencyStorageKey(currency) && event.key!==null) return;
  if (dialog.open) { closeDialog(); notify('Records changed in another tab. Reopen the form to continue.'); }
  currency=readCurrency();
  state=readState();
  render();
});

render();
fetch('/api/config',{signal:AbortSignal.timeout(8000)})
  .then(response=>response.ok ? response.json() : null)
  .then(config=>{ if (config) appConfig=config; })
  .catch(()=>{})
  .finally(()=>{
    if (route()==='privacy' || (route()==='budget' && appConfig.notice)) render();
  });
