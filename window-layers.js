const panels = [
  ["liveChat", "chatDragHandle", "聊天"],
  ["audioScopeWindow", "audioScopeWindowDragHandle", "示波器"],
  ["giftPatcher", "giftDragHandle", "GIFT"],
  ["liveCodingPatcher", "liveCodingDragHandle", "Live Coding"],
  ["sourceCreditsPanel", "sourceCreditsDragHandle", "开源致谢"],
  ["commandRail", "commandRail", "USB 与蓝牙"],
  ["panelLayoutEditor", ".panel-editor-header", "自定义面板"],
  ["gameOverlay", ".game-overlay-header", "游戏"],
  ["onlineModularOverlay", ".modular-window-header", "模块连线"],
  ["adminDfuOverlay", "header", "管理员 DFU"],
].map(([id, header, name]) => {
  const panel = document.getElementById(id);
  return {panel, header: document.getElementById(header) || panel?.querySelector(header), name};
}).filter(({panel,header})=>panel&&header);

let order = 0;
let active;
const activation = new Map();
const pinned = new Set();
function restack() {
  const ordered = [...panels].sort((a,b) => {
    if (a.panel === active) return 1;
    if (b.panel === active) return -1;
    return Number(pinned.has(a.panel)) - Number(pinned.has(b.panel)) ||
      (activation.get(a.panel)||0) - (activation.get(b.panel)||0);
  });
  ordered.forEach(({panel},i)=>{panel.style.zIndex=String(100+i);});
}
function focusPanel(panel) {
  if(!panel || panel.hidden || !panels.some((entry)=>entry.panel===panel)) return;
  active=panel;
  activation.set(panel,++order);
  restack();
}
window.gohoFocusFloatingPanel=focusPanel;

for(const {panel,header,name} of panels) {
  const button=document.createElement('button');
  button.type='button';
  button.className='window-pin-toggle';
  button.setAttribute('aria-label','固定'+name+'窗口');
  button.setAttribute('aria-pressed','false');
  button.title='固定在未激活的普通窗口上方';
  button.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m8 4 8 8m-10-4 6-6m2 14 6-6M4 20l7-7"/></svg>';
  header.append(button);
  button.addEventListener('click',(event)=>{
    event.stopPropagation();
    if(pinned.has(panel)) pinned.delete(panel); else pinned.add(panel);
    button.setAttribute('aria-pressed',String(pinned.has(panel)));
    focusPanel(panel);
  });
  panel.addEventListener('pointerdown',()=>focusPanel(panel),true);
  panel.addEventListener('focusin',()=>focusPanel(panel));
}
restack();
if (typeof document.querySelector === 'function') {
  const chat=document.getElementById('liveChat');
  const chatClose=document.getElementById('chatWindowClose');
  const chatOpen=document.getElementById('chatWindowReopen');
  chatClose?.addEventListener('click',()=>{chat.hidden=true;chatOpen.hidden=false;});
  chatOpen?.addEventListener('click',()=>{chat.hidden=false;chatOpen.hidden=true;focusPanel(chat);});
  const map=document.getElementById('miniMapFrame');
  function placeDeviceWindows() {
    const bottom=map?.getBoundingClientRect()?.bottom;
    const top=Number.isFinite(bottom)&&bottom>0 ? Math.round(bottom) : 98;
    document.documentElement.style.setProperty('--goho-device-popover-top',top+'px');
  }
  placeDeviceWindows();
  window.addEventListener('resize',placeDeviceWindows,{passive:true});
  if(map&&typeof ResizeObserver!=='undefined') new ResizeObserver(placeDeviceWindows).observe(map);
}
