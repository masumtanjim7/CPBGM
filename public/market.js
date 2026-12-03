const params = new URLSearchParams(location.search);
const theme = params.get('theme') === 'light' ? 'light' : 'dark';
const feedMode = params.get('mode') === 'feed';
const content = document.querySelector('#market-content');
const message = document.querySelector('#market-message');
const locale = 'en';
const formatAmount = new Intl.NumberFormat(locale,{minimumFractionDigits:2,maximumFractionDigits:2});
const formatTime = new Intl.DateTimeFormat(locale,{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Kolkata'});
const indices = [
  ['NIFTY','NSE:NIFTY','Nifty 50'],
  ['SENSEX','BSE:SENSEX','BSE Sensex'],
  ['INDIAVIX','NSE:INDIAVIX','India VIX'],
];

document.documentElement.lang='en';
document.documentElement.dataset.theme=theme;
message.hidden=true;

function makeText(tag,text,classes='') {
  const element=document.createElement(tag);
  element.className=classes;
  element.textContent=text;
  return element;
}

function tradingViewQuote() {
  const settings={
    colorTheme:theme,isTransparent:false,showChart:false,showSymbolLogo:false,
    showFloatingTooltip:false,width:'100%',height:87,
    tabs:[{title:'Sensex',symbols:[{s:'BSE:SENSEX',d:'BSE Sensex'}]}],
  };
  const widget=document.createElement('iframe');
  widget.className='provider-frame';
  widget.title='BSE Sensex quote';
  widget.setAttribute('sandbox','allow-scripts allow-same-origin');
  widget.referrerPolicy='no-referrer';
  widget.src=`https://www.tradingview-widget.com/embed-widget/market-overview/?locale=en#${encodeURIComponent(JSON.stringify(settings))}`;
  return widget;
}

function makeQuote([id,symbol,name]) {
  const card=makeText('li','','quote');
  const row=makeText('div','','quote-row');
  const label=makeText('div','','quote-label');
  label.append(makeText('strong',name),makeText('span',symbol,'small muted'));
  const value=makeText('div',feedMode ? '—' : 'Feed required','quote-value small muted');
  row.append(label,value);

  card.append(!feedMode && id==='SENSEX' ? tradingViewQuote() : row);
  return {
    card,
    update(quote) {
      if (quote) {
        const change=quote.changePercent;
        const sign=change>0 ? '+' : '';
        value.replaceChildren(makeText('strong',formatAmount.format(quote.value),'quote-price'),
          makeText('div',`${sign}${formatAmount.format(change)}%`,change<0?'negative':change>0?'positive':''),
          makeText('time',`${formatTime.format(new Date(quote.asOf))} IST`,'quote-timestamp small muted'));
        value.lastChild.dateTime=quote.asOf;
      } else {
        value.textContent='Unavailable';
      }
    },
  };
}

const quoteRows=new Map(indices.map(index=>[index[0],makeQuote(index)]));
const list=makeText('ul','','quotes');
list.append(...Array.from(quoteRows.values(),row=>row.card));
const feedSource=makeText('p','','feed-source small muted');
feedSource.hidden=true;
content.append(list,feedSource);

new ResizeObserver(()=>{
  window.parent.postMessage({type:'pms-market-height',height:Math.ceil(content.getBoundingClientRect().height)},location.origin);
}).observe(content);

async function loadFeed() {
  try {
    const response=await fetch('/api/market',{signal:AbortSignal.timeout(8500)});
    if (!response.ok) throw new Error('Quotes unavailable');
    const {quotes,source}=await response.json();
    for (const [id,row] of quoteRows) row.update(quotes.find(quote=>quote.symbol===id));
    message.hidden=true;
    feedSource.hidden=false;
    feedSource.textContent=`Source · ${source}`;
  } catch {
    for (const row of quoteRows.values()) row.update(undefined);
    feedSource.hidden=true;
    message.hidden=false;
    message.textContent='Quotes are unavailable. Use Refresh to try again.';
  } finally {
    setTimeout(loadFeed,60000);
  }
}

if (feedMode) loadFeed();
