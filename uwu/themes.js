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
let active='original';
function selectTheme(id,update=true){
  active=valid.has(id)?id:'original';
  document.documentElement.dataset.theme=active;
  if(update){
    const url=new URL(location.href);
    if(active==='original')url.searchParams.delete('style');else url.searchParams.set('style',active);
    history.replaceState(null,'',url);
    try{localStorage.setItem('goho2027-style-v4',active)}catch{}
  }
  document.querySelectorAll('[data-theme-choice]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.themeChoice===active)));
  const label=themes.find(x=>x[0]===active)?.[1];
  document.getElementById('theme-open').textContent=label?label.split(' · ')[1]:'10款风格';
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
selectTheme(urlTheme??saved??'original',false);
const pause=document.getElementById('gear-pause'),viewport=document.getElementById('gear-viewport');
let paused=false;const reduce=matchMedia('(prefers-reduced-motion: reduce)');
function setPaused(p){paused=p;viewport.dataset.paused=String(p);pause.setAttribute('aria-pressed',String(p));pause.textContent=p?'继续滚动':'暂停滚动';if(!p)viewport.scrollLeft=0}
pause.addEventListener('click',()=>setPaused(!paused));
if(reduce.matches)setPaused(true);
if(reduce.addEventListener)reduce.addEventListener('change',e=>{if(e.matches)setPaused(true)});

document.getElementById('join-register')?.addEventListener('click',()=>document.getElementById('register-open')?.click());
