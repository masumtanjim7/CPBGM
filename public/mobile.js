// The market document is embedded in the same origin. Use the app viewport
// so a narrow market frame does not change desktop behavior.
const appWindow = window.frameElement ? window.parent : window;
const mobileView = appWindow.matchMedia('(max-width:850px), (hover:none) and (pointer:coarse)');
const viewport = document.querySelector('meta[name="viewport"]');
const normalViewport = viewport?.content;

function updateMobileControls() {
  const locked = mobileView.matches;
  document.documentElement.classList.toggle('mobile-locked',locked);
  if (viewport) {
    viewport.content = locked ? `${normalViewport}, maximum-scale=1, user-scalable=no` : normalViewport;
  }
  document.querySelectorAll('.provider-frame').forEach(frame=>{
    if (locked) frame.tabIndex = -1;
    else frame.removeAttribute('tabindex');
  });
}

function preventWhileMobile(event) {
  if (mobileView.matches) event.preventDefault();
}

for (const name of ['copy','cut','gesturestart','gesturechange']) {
  document.addEventListener(name,preventWhileMobile,{capture:true,passive:false});
}
document.addEventListener('contextmenu',event=>{
  if (!event.target.closest?.('input,textarea,[contenteditable="true"]')) preventWhileMobile(event);
},true);
document.addEventListener('touchmove',event=>{
  if (event.touches.length>1) preventWhileMobile(event);
},{capture:true,passive:false});
document.addEventListener('keydown',event=>{
  if ((event.ctrlKey || event.metaKey) && ['c','x','+','=','-','0'].includes(event.key.toLowerCase())) {
    preventWhileMobile(event);
  }
},true);
mobileView.addEventListener('change',updateMobileControls);
updateMobileControls();
