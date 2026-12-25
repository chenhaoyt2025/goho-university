// Only the decorative server-generated value enters the browser.
const counter=document.getElementById('visitor-counter');
const key='uwu-visitor-v1';
const valid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
async function updateCounter(){
  if(!counter)return;
  const headers={};
  try{
    let token=localStorage.getItem(key);
    if(!valid.test(token||'')){
      token=crypto.randomUUID();
      localStorage.setItem(key,token);
      // Re-read in case another tab already established the value.
      token=localStorage.getItem(key);
    }
    if(valid.test(token||''))headers['X-UWU-Visitor']=token;
  }catch{} // The site works even if storage or crypto.randomUUID is unavailable.
  try{
    const response=await fetch('/uwu/api/visit',{method:'POST',credentials:'same-origin',cache:'no-store',headers});
    if(!response.ok)throw Error('counter unavailable');
    const data=await response.json();
    if(typeof data.display!=='string'||!/^3\.14159265358[0-9]{3}32384626$/.test(data.display))throw Error('invalid display');
    counter.textContent=data.display;counter.dataset.status='ready';counter.removeAttribute('title');
  }catch{counter.dataset.status='unavailable';counter.title='访客计数暂不可用';}
}
function startCounter(){
  if(navigator.locks?.request)navigator.locks.request('uwu-visitor-v1',updateCounter).catch(updateCounter);
  else updateCounter();
}
// Count only a visible page, not a background prerender.
if(document.visibilityState==='visible')startCounter();
else document.addEventListener('visibilitychange',function visible(){
  if(document.visibilityState==='visible'){document.removeEventListener('visibilitychange',visible);startCounter();}
});
