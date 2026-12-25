const themes = [
['ink','01 · 墨与朱砂','水墨留白 / 竖排题签 / 三列画卷','#eee9dc','#242521','#a82c34','traditional'],
['pop','02 · 波普漫画','高饱和 / 粗边框 / 漫画拼板','#ffe540','#0a0a12','#ff395f','traditional'],
['memphis','03 · Memphis','后现代彩块 / 拼贴 / 大小交错','#ffdfd9','#24203e','#733bff','traditional'],
['swiss','04 · 瑞士排版','净白 / 网格目录 / 横向作品条目','#f5f5f1','#222722','#ff4b24','traditional'],
['rack','05 · 复古机架','深木色 / 黄铜 / 双列设备架','#1b1813','#eee0bd','#d29c54','traditional'],
['orbit','06 · 轨道空间','深空 / 三维卡片 / 蓝色光轨','#070e1b','#c9eeff','#44ddff','experimental'],
['pcb','07 · PCB 电路板','暗绿铜线 / 数据台 / 五列密集墙','#0c2820','#d8ffe2','#e2b858','experimental'],
['glitch','08 · 过载信号','数字故障 / 分割位移 / 斜切卡片','#101013','#e8e9ec','#ff3452','experimental'],
['island','09 · 浮空群岛','半透明浮岛 / 柔光 / 高低错落','#c5bdff','#252c46','#f455a1','experimental'],
['specimen','10 · 异种标本','酸性荧光 / 异形网格 / 巨型精选','#170d25','#f1ffda','#b8ff26','experimental']
];
const valid = new Set(themes.map(t=>t[0]));
const dialog=document.getElementById('theme-dialog');
const container=document.getElementById('theme-list');
let active='pop';
function selectTheme(id,update=true){
  active=valid.has(id)||id==='original'?id:'pop';
  document.documentElement.dataset.theme=active;
  if(update){
    const url=new URL(location.href);
    url.searchParams.set('style',active);
    history.replaceState(null,'',url);
    try{localStorage.setItem('goho2027-style-v4',active)}catch{}
  }
  document.querySelectorAll('[data-theme-choice]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.themeChoice===active)));
  const label=themes.find(x=>x[0]===active)?.[1];
  const themeButton=document.getElementById('theme-open');themeButton.textContent='风格选择';themeButton.setAttribute('aria-label',label?'风格选择，当前 '+label:'风格选择');
  // Recompute cable positions after the new layout settles.
  requestAnimationFrame(()=>window.dispatchEvent(new Event('resize')));
}
const urlTheme=new URL(location.href).searchParams.get('style');let saved;
try{saved=localStorage.getItem('goho2027-style-v4')}catch{}
for (const [group,title] of [['traditional','01–05 · 传统 / 设计语言'],['experimental','06–10 · 实验 / 放开尝试']]){
 const section=document.createElement('section');section.className='theme-group';const h=document.createElement('h3');h.textContent=title;section.append(h);
 const grid=document.createElement('div');grid.className='theme-grid';
 for(const [id,name,desc,bg,fg,accent,g] of themes.filter(t=>t[6]===group)){
  const button=document.createElement('button');button.type='button';button.className='theme-option';button.dataset.themeChoice=id;button.setAttribute('aria-pressed','false');
  const mock=document.createElement('span');mock.className='theme-mock tm-'+id;mock.style.setProperty('--mock-bg',bg);mock.style.setProperty('--mock-fg',fg);mock.style.setProperty('--mock-accent',accent);mock.innerHTML='<i></i><i></i><i></i><i></i><i></i>';
  const b=document.createElement('b');b.textContent=name;const small=document.createElement('small');small.textContent=desc;button.append(mock,b,small);
  button.addEventListener('click',()=>{selectTheme(id);dialog.close();});grid.append(button);
 }
 section.append(grid);container.append(section);
}
const restore=document.createElement('button');restore.type='button';restore.className='ghost';restore.textContent='回到原始试验版';restore.dataset.themeChoice='original';restore.addEventListener('click',()=>{selectTheme('original');dialog.close()});container.append(restore);
document.getElementById('theme-open').addEventListener('click',()=>dialog.showModal());
document.getElementById('theme-close').addEventListener('click',()=>dialog.close());
selectTheme(urlTheme??'pop',false);

const viewport=document.getElementById('gear-viewport'),track=viewport.querySelector('.gear-track'),group=track.firstElementChild;
const reduce=matchMedia('(prefers-reduced-motion: reduce)');
const duplicate=track.lastElementChild;
duplicate.removeAttribute('inert');
duplicate.querySelectorAll('a').forEach(a=>a.tabIndex=-1);track.append(duplicate.cloneNode(true));
let distance=0,last=0,held=null,velocity=22,boost=0,blockClickUntil=0,width=0;
function measure(){width=group.getBoundingClientRect().width; if(width>0)distance=((distance%width)+width)%width;}
new ResizeObserver(measure).observe(group);measure();
function frame(now){const dt=last?Math.min(.05,(now-last)/1000):0;last=now;if(!held&&!document.hidden&&!reduce.matches){distance+=(velocity+boost)*dt;boost*=Math.exp(-dt*2.5);}
 if(width>0){distance=((distance%width)+width)%width;track.style.transform='translate3d('+(-distance)+'px,0,0)';}
 requestAnimationFrame(frame);
}requestAnimationFrame(frame);
viewport.addEventListener('pointerdown',e=>{if(e.button!==0||held)return;held={id:e.pointerId,startX:e.clientX,lastX:e.clientX,lastAt:performance.now(),moved:false,v:0};boost=0;});
viewport.addEventListener('pointermove',e=>{if(!held||held.id!==e.pointerId)return;const now=performance.now(),dx=e.clientX-held.lastX;if(Math.abs(e.clientX-held.startX)>5&&!held.moved){held.moved=true;viewport.setPointerCapture?.(e.pointerId);}if(held.moved){distance-=dx;held.v=Math.max(-650,Math.min(650,-dx/Math.max(.008,(now-held.lastAt)/1000)));}held.lastX=e.clientX;held.lastAt=now;});
function end(e){if(!held||held.id!==e.pointerId)return;if(held.moved){blockClickUntil=performance.now()+350;boost=held.v;velocity=held.v<0?-22:22;}held=null;}
window.addEventListener('pointerup',end);window.addEventListener('pointercancel',e=>{if(held?.id===e.pointerId){held=null;boost=0;}});
viewport.addEventListener('click',e=>{if(performance.now()<blockClickUntil){e.preventDefault();e.stopPropagation();}},true);
viewport.addEventListener('keydown',e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();distance+=e.key==='ArrowRight'?120:-120;}});
const catalog=document.getElementById('catalog');
document.addEventListener('click',e=>{const link=e.target.closest('[data-catalog]');if(!link||e.defaultPrevented)return;e.preventDefault();catalog.showModal();const target=link.dataset.catalog&&document.getElementById('product-'+link.dataset.catalog);if(target)target.scrollIntoView({block:'nearest'});});
document.getElementById('join-register')?.addEventListener('click',()=>document.getElementById('register-open')?.click());
