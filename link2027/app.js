import { samples, postDemo } from './data.mjs';
import { originals, bilibiliPlayer } from './sources.mjs';
const wall=document.querySelector('#wall'), status=document.querySelector('#status'), player=document.querySelector('#player'), movie=document.querySelector('#movie'), mount=document.querySelector('#remote'), fullscreen=document.querySelector('#fullscreen'), origin=document.querySelector('#original'), hint=document.querySelector('#video-hint');
let data=[...originals,...samples.slice(0,6)], selected, preview, activeBox, frame, count=0;
function stopHover(){if(preview){if(preview instanceof HTMLVideoElement)preview.pause();preview.remove();}preview=null;activeBox=null;}
function iframe(url,label){const f=document.createElement('iframe');f.src=url;f.title=label;f.allow='autoplay; fullscreen; picture-in-picture';f.allowFullscreen=true;f.referrerPolicy='strict-origin-when-cross-origin';return f;}
function cover(work){const img=document.createElement('img');img.src='./cover-'+work.color+'.svg';img.alt='';img.loading='lazy';return img;}
function startHover(box,work){
  if(player.open||activeBox===box||work.kind==='wechat'||!matchMedia('(hover:hover) and (pointer:fine)').matches||matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  stopHover();
  if(work.kind==='bilibili') preview=iframe(bilibiliPlayer(work,true),'静音预览');
  else{const v=document.createElement('video');v.src='./loop.mp4';v.muted=true;v.loop=true;v.playsInline=true;preview=v;v.play().catch(()=>{if(preview===v)stopHover();});}
  preview.tabIndex=-1;preview.setAttribute('aria-hidden','true');box.append(preview);activeBox=box;
}
function setText(parent,tag,txt){const el=document.createElement(tag);el.textContent=txt;parent.append(el);return el;}
function render(){wall.replaceChildren();for(const work of data){const card=document.createElement('article');card.className='card';card.dataset.id=work.id;const trigger=document.createElement('button');trigger.className='stage';trigger.type='button';trigger.setAttribute('aria-label','打开 '+work.title);trigger.append(cover(work));trigger.addEventListener('pointerenter',()=>startHover(trigger,work));trigger.addEventListener('pointerleave',()=>{if(activeBox===trigger)stopHover();});trigger.addEventListener('click',()=>openPlayer(work,trigger));const meta=document.createElement('div');meta.className='card-info';setText(meta,'h3',work.title);setText(meta,'p',work.name);setText(meta,'small',work.kind==='wechat'?'去微信观看':work.kind==='bilibili'?'站内播放 · 测试':'本地样片');card.append(trigger,meta);wall.append(card);}}
function openPlayer(work,trigger){
  stopHover();selected=trigger;frame=null;mount.replaceChildren();
  document.querySelector('#video-title').textContent=work.title;document.querySelector('#video-author').textContent=work.name;
  origin.hidden=!work.url;if(work.url)origin.href=work.url;else origin.removeAttribute('href');
  movie.hidden=!!work.kind;mount.hidden=!work.kind;fullscreen.hidden=work.kind==='wechat';
  if(work.kind==='bilibili'){hint.textContent='如果播放器打不开或要求登录，可以前往 B 站原页。';frame=iframe(bilibiliPlayer(work,false),work.title);mount.append(frame);}
  else if(work.kind==='wechat'){hint.textContent='视频号使用微信分享页，不在活动页内播放。';mount.append(cover(work));}
  else{hint.textContent='';movie.poster='./cover-'+work.color+'.svg';movie.src='./loop.mp4';movie.muted=false;}
  player.showModal();if(!work.kind)movie.play().catch(()=>{});
}
document.querySelector('#close').addEventListener('click',()=>player.close());
player.addEventListener('click',e=>{if(e.target===player){const q=player.getBoundingClientRect();if(e.clientX<q.left||e.clientX>q.right||e.clientY<q.top||e.clientY>q.bottom)player.close();}});
player.addEventListener('close',()=>{movie.pause();movie.removeAttribute('src');movie.load();mount.replaceChildren();frame=null;selected?.focus();});
fullscreen.addEventListener('click',async()=>{try{const t=frame||movie;if(t.requestFullscreen)await t.requestFullscreen();else if(t.webkitEnterFullscreen)t.webkitEnterFullscreen();else throw Error();}catch{hint.textContent='此浏览器暂不支持全屏，可以从原平台打开。';}});
document.querySelector('#demo').addEventListener('click',()=>{stopHover();const [entry]=postDemo([],++count);data.splice(originals.length,0,entry);render();status.textContent='已添加一条本地模拟投稿，不会上传。';});
render();
