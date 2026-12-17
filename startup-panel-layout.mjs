// The status strip remains outside the scope's usable workspace.
const EDGE = 8;
const GAP = 10;
export function scopeWorkspace(width, height, noticeBottom = 0) {
  const edgeX = Math.min(EDGE, Math.floor((width - 1) / 2));
  const edgeY = Math.min(EDGE, Math.floor((height - 1) / 2));
  const reserved = Math.max(96, Math.ceil(noticeBottom) + 10);
  const top = Math.min(reserved, Math.max(0, height - edgeY - 1));
  return { left: edgeX, right: width - edgeX, top, bottom: height - edgeY };
}

function clearLanes(room, left, right, obstacles) {
  let lanes = [[room.top, room.bottom]];
  for (const box of obstacles) {
    if (box.right + GAP <= left || box.left - GAP >= right) continue;
    const lo = Math.floor(box.top) - GAP;
    const hi = Math.ceil(box.bottom) + GAP;
    lanes = lanes.flatMap(([start, end]) => {
      if (hi <= start || lo >= end) return [[start, end]];
      return [[start, Math.min(end, lo)], [Math.max(start, hi), end]]
        .filter(([top, bottom]) => bottom > top);
    });
  }
  return lanes;
}

export function startupPanelLayout(width, height, noticeBottom = 0, obstacles = []) {
  const room = scopeWorkspace(width, height, noticeBottom);
  const rail = height <= 500 && width > height ? 74 : width >= 720 ? 64 : 53;
  const inset = Math.max(room.left, Math.min(rail, Math.floor((width - 1) / 2)));
  const limit = Math.max(1, Math.min(520, width - 2 * inset, room.bottom - room.top));
  const centerY = (room.top + room.bottom) / 2;
  for (let side = limit; side >= 1; --side) {
    const left = Math.floor((width - side) / 2);
    const ideal = Math.floor(centerY - side / 2);
    const places = clearLanes(room, left, left + side, obstacles)
      .filter(([start, end]) => end - start >= side)
      .map(([start, end]) => Math.max(start, Math.min(ideal, end - side)));
    if (places.length) {
      const top = places.reduce((a, b) => Math.abs(a - ideal) <= Math.abs(b - ideal) ? a : b);
      return {scope: {left, top, width: side, height: side}};
    }
  }
  // With all space occluded, keep the scope in the reserved workspace; the
  // connection strip still sits above every floating panel.
  return {scope: {left: Math.floor((width - 1) / 2), top: room.top, width: 1, height: 1}};
}

export function currentScopeWorkspace() {
  const bottom = document.getElementById('deviceNotice')?.getBoundingClientRect().bottom || 0;
  return scopeWorkspace(window.innerWidth, window.innerHeight, bottom);
}

export function currentStartupPanelLayout() {
  const bottom = document.getElementById('deviceNotice')?.getBoundingClientRect().bottom || 0;
  const obstacles = ['miniMapFrame', 'liveChat'].map(id => document.getElementById(id))
    .filter(element => element && !element.hidden)
    .map(element => element.getBoundingClientRect())
    .filter(rect => rect.width > 0 && rect.height > 0);
  return startupPanelLayout(window.innerWidth, window.innerHeight, bottom, obstacles);
}
