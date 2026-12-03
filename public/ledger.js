export const categories = [
  { id:'food', en:'Food', color:'#f8bd77' },
  { id:'travel', en:'Travel', color:'#68d8b5' },
  { id:'rent', en:'Rent', color:'#69d7f3' },
  { id:'shopping', en:'Shopping', color:'#ad9bfa' },
  { id:'bills', en:'Bills', color:'#f191ae' },
  { id:'health', en:'Health', color:'#ee9691' },
  { id:'education', en:'Education', color:'#7c9dfb' },
];

export const storageKey = 'pms-fast-track:ledger:v1';
export const localDay = (date = new Date()) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;
export const dateFrom = date => new Date(`${date}T12:00:00`);
export const monthOf = date => date.slice(0,7);
export const dateIn = (month, day) => `${month}-${String(day).padStart(2,'0')}`;
export const sum = values => values.reduce((total, value) => total + value, 0);
export const makeId = () => globalThis.crypto.randomUUID();

export function moveMonth(month, offset) {
  const date = dateFrom(dateIn(month, 1));
  date.setMonth(date.getMonth() + offset);
  return monthOf(localDay(date));
}

// ISO 4217 minor units, matching the native iOS ledger.
const currencyDigits = new Map([
  [0, `BIF CLP DJF GNF ISK JPY KMF KRW PYG RWF UGX UYI VND VUV XAF XOF XPF`],
  [2, `AED AFN ALL AMD AOA ARS AUD AWG AZN BAM BBD BDT BMD BND BOB BOV BRL BSD BTN BWP
        BYN BZD CAD CDF CHE CHF CHW CNY COP COU CRC CUP CVE CZK DKK DOP DZD EGP ERN ETB
        EUR FJD FKP GBP GEL GHS GIP GMD GTQ GYD HKD HNL HTG HUF IDR ILS INR IRR JMD KES
        KGS KHR KPW KYD KZT LAK LBP LKR LRD LSL MAD MDL MGA MKD MMK MNT MOP MRU MUR MVR
        MWK MXN MXV MYR MZN NAD NGN NIO NOK NPR NZD PAB PEN PGK PHP PKR PLN QAR RON RSD
        RUB SAR SBD SCR SDG SEK SGD SHP SLE SOS SRD SSP STN SVC SYP SZL THB TJS TMT TOP
        TRY TTD TWD TZS UAH USD USN UYU UZS VED VES WST XAD XCD XCG YER ZAR ZMW ZWG`],
  [3, `BHD IQD JOD KWD LYD OMR TND`],
  [4, `CLF UYW`],
].flatMap(([digits,codes]) => codes.split(/\s+/).map(code => [code,digits])));
export const currencyCodes = [...currencyDigits.keys()].sort();
export const fractionDigits = code => currencyDigits.get(code) ?? 2;
export const currencyStorageKey = code => code === 'INR' ? storageKey : `${storageKey}:${code}`;

export function fromInput(value, digits = 2) {
  const [whole, fraction, extra] = String(value).split('.');
  if (extra !== undefined || !/^\d{1,9}$/.test(whole)) return null;
  if (fraction !== undefined && (!/^\d+$/.test(fraction) || fraction.length > digits)) return null;
  return Number(whole) * 10 ** digits + Number((fraction ?? '').padEnd(digits,'0'));
}

export function summarize(entries) {
  const totals = Object.fromEntries(categories.map(category => [category.id, 0]));
  const weeks = Array.from({length:5}, () => ({income:0, expense:0}));
  let income = 0;
  let expense = 0;
  for (const entry of entries) {
    const week = Math.min(4, Math.floor((Number(entry.date.slice(8)) - 1) / 7));
    weeks[week][entry.type] += entry.amount;
    if (entry.type === 'income') income += entry.amount;
    else {
      expense += entry.amount;
      totals[entry.category] += entry.amount;
    }
  }
  return { income, expense, balance:income - expense, totals, weeks };
}

export function initialState() {
  return { entries:[], budgets:{}, goals:[], settings:{theme:'dark', demo:true, hidden:false} };
}

export function exampleLedger(month, today, scale = 100) {
  const items = [
    [1,'income','income',52000,'Monthly salary'],
    [2,'expense','rent',15000,'Apartment rent'],
    [5,'expense','food',2420,'Groceries'],
    [8,'expense','shopping',2900,'Home supplies'],
    [10,'income','income',10500,'Freelance project'],
    [12,'expense','bills',1850,'Electricity bill'],
    [15,'expense','shopping',1460,'Clothing'],
    [17,'expense','travel',1230,'Fuel'],
    [19,'expense','health',1100,'Pharmacy'],
    [22,'expense','bills',499,'Mobile plan'],
    [23,'expense','travel',850,'Metro and cab'],
    [25,'expense','food',740,'Weekend lunch'],
    [27,'expense','food',1250,'Fresh market'],
  ];
  const entries = items.map(([day,type,category,amount,note],index) =>
    ({id:`sample-${index}`,date:dateIn(month,day),type,category,amount:amount * scale,note}));
  return {
    entries,
    budget:40000 * scale,
    goals:[
      {id:'sample-emergency',name:'Emergency fund',target:60000 * scale,saved:38500 * scale,reminder:dateIn(moveMonth(monthOf(today),1),5)},
      {id:'sample-holiday',name:'Weekend getaway',target:18000 * scale,saved:6500 * scale,reminder:''},
    ],
  };
}
