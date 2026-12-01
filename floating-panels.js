const chatPanel = document.querySelector("#liveChat");
const panelDefinitions = [
  {
    key: "gift",
    panel: document.querySelector("#giftPatcher"),
    toggle: document.querySelector("#giftPanelToggle"),
    drag: document.querySelector("#giftDragHandle"),
    resize: document.querySelector("#giftPanelResizeHandle"),
    close: document.querySelector("#giftCloseButton"),
  },
  {
    key: "live",
    panel: document.querySelector("#liveCodingPatcher"),
    toggle: document.querySelector("#liveCodingPanelToggle"),
    drag: document.querySelector("#liveCodingDragHandle"),
    resize: document.querySelector("#liveCodingResizeHandle"),
    close: document.querySelector("#liveCodingCloseButton"),
  },
  {
    key: "sources",
    panel: document.querySelector("#sourceCreditsPanel"),
    toggle: document.querySelector("#sourceCreditsToggle"),
    drag: document.querySelector("#sourceCreditsDragHandle"),
    resize: document.querySelector("#sourceCreditsResizeHandle"),
    close: document.querySelector("#sourceCreditsCloseButton"),
  },
].filter((entry) => Object.values(entry).every(Boolean));

const savedLayouts = new Map();
let frontLayer = 31;

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

function boundsFor(panel, left, top, width, height) {
  const maxWidth = Math.max(1, window.innerWidth - 16);
  const maxHeight = Math.max(1, window.innerHeight - 16);
  const minWidth = Math.min(panel.dataset.panelType === "sources" ? 230 : 240, maxWidth);
  const minHeight = Math.min(170, maxHeight);
  const boundedWidth = clamp(width, minWidth, maxWidth);
  const boundedHeight = clamp(height, minHeight, maxHeight);
  return {
    left: clamp(left, 8, Math.max(8, window.innerWidth - boundedWidth - 8)),
    top: clamp(top, 8, Math.max(8, window.innerHeight - boundedHeight - 8)),
    width: boundedWidth,
    height: boundedHeight,
  };
}

function applyGeometry(panel, geometry) {
  const next = boundsFor(panel, geometry.left, geometry.top, geometry.width, geometry.height);
  panel.style.left = String(next.left) + "px";
  panel.style.top = String(next.top) + "px";
  panel.style.right = "auto";
  panel.style.bottom = "auto";
  panel.style.width = String(next.width) + "px";
  panel.style.height = String(next.height) + "px";
  panel.style.transform = "none";
  panel.dataset.positioned = "true";
}

function readLayout(entry) {
  const key = "goho-floating-panel-" + entry.key + "-v1";
  try {
    const value = JSON.parse(localStorage.getItem(key) || "null");
    if (value && [value.left, value.top, value.width, value.height].every(Number.isFinite)) {
      savedLayouts.set(entry.key, value);
      return value;
    }
  } catch { /* Use a fresh default when saved geometry is unavailable. */ }
  return null;
}

function saveLayout(entry) {
  const rect = entry.panel.getBoundingClientRect();
  const geometry = { left: rect.left, top: rect.top, width: rect.width, height: rect.height };
  savedLayouts.set(entry.key, geometry);
  try {
    localStorage.setItem("goho-floating-panel-" + entry.key + "-v1", JSON.stringify(geometry));
  } catch { /* Keep the current window position for this page. */ }
}

function chatRect() {
  const rect = chatPanel?.getBoundingClientRect();
  if (rect && rect.width && rect.height) return rect;
  return { left: window.innerWidth - 270, right: window.innerWidth - 20, top: window.innerHeight * 0.32, bottom: window.innerHeight * 0.68, width: 250, height: window.innerHeight * 0.36 };
}

function defaultBackgroundLayouts() {
  const chat = chatRect();
  const gap = 10;
  const available = chat.left - 270 - gap * 2;
  if (window.innerWidth >= 1180 && available >= 480) {
    let giftWidth = Math.min(340, Math.max(240, window.innerWidth * 0.23));
    let liveWidth = Math.min(460, Math.max(280, window.innerWidth * 0.31));
    if (giftWidth + liveWidth > available) {
      liveWidth = Math.max(260, available * 0.58);
      giftWidth = Math.max(210, available - liveWidth - gap);
    }
    const liveHeight = Math.min(510, Math.max(380, window.innerHeight * 0.58));
    const giftHeight = Math.min(470, Math.max(350, window.innerHeight * 0.54));
    const liveLeft = chat.left - gap - liveWidth;
    const giftLeft = liveLeft - gap - giftWidth;
    if (giftLeft >= 8) {
      return {
        live: { left: liveLeft, top: chat.top + (chat.height - liveHeight) / 2, width: liveWidth, height: liveHeight },
        gift: { left: giftLeft, top: chat.top + (chat.height - giftHeight) / 2, width: giftWidth, height: giftHeight },
      };
    }
  }

  return {
    live: defaultSingleBackgroundLayout("live"),
    gift: defaultSingleBackgroundLayout("gift"),
  };
}

function defaultSingleBackgroundLayout(key) {
  const chat = chatRect();
  const preferredWidth = key === "live" ? 520 : 390;
  const preferredHeight = Math.min(window.innerHeight * 0.38, key === "live" ? 330 : 230);
  const gap = 8;
  const sideWidth = chat.left - 148;
  if (window.innerWidth >= 700 && sideWidth >= 260) {
    const width = Math.min(preferredWidth, sideWidth);
    const height = Math.min(preferredHeight, Math.max(170, chat.height));
    return {
      left: chat.left - width - gap,
      top: clamp(chat.top + (chat.height - height) / 2, 8, window.innerHeight - height - 8),
      width: width,
      height: height,
    };
  }

  const width = Math.min(window.innerWidth - 20, preferredWidth);
  const spaceAbove = chat.top - 16;
  const spaceBelow = window.innerHeight - chat.bottom - 16;
  let height;
  let top;
  if (spaceAbove >= 170) {
    height = Math.min(preferredHeight, spaceAbove);
    top = chat.top - height - gap;
  } else if (spaceBelow >= 170) {
    height = Math.min(preferredHeight, spaceBelow);
    top = chat.bottom + gap;
  } else {
    height = Math.min(preferredHeight, window.innerHeight - 16);
    top = clamp(chat.top, 8, window.innerHeight - height - 8);
  }
  return {
    left: clamp(chat.left + (chat.width - width) / 2, 8, window.innerWidth - width - 8),
    top: top,
    width: width,
    height: height,
  };
}

function prepareBackgroundLayout() {
  const layouts = defaultBackgroundLayouts();
  for (const key of ["gift", "live"]) {
    const entry = panelDefinitions.find((item) => item.key === key);
    if (!entry || savedLayouts.has(key)) continue;
    applyGeometry(entry.panel, layouts[key]);
  }
}

function defaultSourceLayout() {
  const width = Math.min(370, window.innerWidth - 20);
  const height = Math.min(300, Math.max(220, window.innerHeight * 0.34));
  return { left: 14, top: window.innerHeight - height - 52, width: width, height: height };
}

function startupLiveCodingLayout() {
  const viewportWidth = Math.max(1, window.innerWidth);
  const viewportHeight = Math.max(1, window.innerHeight);
  const availableWidth = Math.max(1, viewportWidth - 16);
  const columnGap = 8;
  const minimumColumnWidth = 240;
  const scopeWidth = Math.min(520, (availableWidth - columnGap) * .45);
  const liveWidth = Math.min(620, availableWidth - columnGap - scopeWidth);
  if (scopeWidth >= minimumColumnWidth && liveWidth >= minimumColumnWidth) {
    const pairWidth = liveWidth + columnGap + scopeWidth;
    const pairLeft = Math.max(8, (viewportWidth - pairWidth) / 2);
    return {
      left: pairLeft + scopeWidth + columnGap,
      top: 8,
      width: liveWidth,
      height: Math.max(170, Math.min(640, viewportHeight - 72)),
    };
  }

  const scopeHeight = Math.min(360, Math.max(205, Math.floor((viewportHeight - 24) * .43)));
  const liveHeight = Math.max(170, viewportHeight - 16 - scopeHeight - columnGap);
  return {
    left: 8,
    top: 8 + scopeHeight + columnGap,
    width: availableWidth,
    height: liveHeight,
  };
}

function setOpen(entry, open, { startupLayout = false } = {}) {
  if (open && entry.key !== "sources") {
    if (window.innerWidth < 1180) {
      for (const sibling of panelDefinitions.filter((item) => ["gift", "live"].includes(item.key) && item !== entry)) {
        sibling.panel.hidden = true;
        sibling.toggle.setAttribute("aria-expanded", "false");
      }
    } else {
      prepareBackgroundLayout();
    }
  }
  if (open && startupLayout && entry.key === "live") {
    const layout = startupLiveCodingLayout();
    const saved = savedLayouts.get("live");
    let normalized = false;
    try { normalized = localStorage.getItem("goho-floating-live-startup-v3") === "1"; } catch { /* Use a fresh responsive layout. */ }
    const savedIsCollapsed = !saved || saved.width < Math.min(300, layout.width * .72) || saved.height < Math.min(240, layout.height * .66);
    applyGeometry(entry.panel, !normalized || savedIsCollapsed ? layout : saved);
  } else if (open && !savedLayouts.has(entry.key)) {
    const layout = entry.key === "sources"
      ? defaultSourceLayout()
      : (entry.key === "gift" || entry.key === "live")
        ? window.innerWidth < 1180
          ? defaultSingleBackgroundLayout(entry.key)
          : defaultBackgroundLayouts()[entry.key]
        : null;
    if (layout) applyGeometry(entry.panel, layout);
  } else if (open && savedLayouts.has(entry.key)) {
    applyGeometry(entry.panel, savedLayouts.get(entry.key));
  }
  entry.panel.hidden = !open;
  entry.toggle.setAttribute("aria-expanded", String(open));
  if (open && startupLayout && entry.key === "live") {
    saveLayout(entry);
    try { localStorage.setItem("goho-floating-live-startup-v3", "1"); } catch { /* Current geometry remains active. */ }
  }
  if (open) {
    frontLayer += 1;
    entry.panel.style.zIndex = String(frontLayer);
  }
}

for (const entry of panelDefinitions) {
  readLayout(entry);
  entry.toggle.addEventListener("click", () => {
    const open = entry.panel.hidden;
    setOpen(entry, open);
    if (entry.key === "gift" || entry.key === "live") {
      window.dispatchEvent(new CustomEvent("goho:background-source-select", {
        detail: { source: entry.key === "gift" ? "gift" : "generative" },
      }));
    }
  });
  entry.close.addEventListener("click", () => setOpen(entry, false));

  entry.drag.addEventListener("pointerdown", (event) => {
    if (!event.isPrimary || (event.pointerType === "mouse" && event.button !== 0) || event.target.closest("button, a, input, select")) return;
    event.preventDefault();
    const rect = entry.panel.getBoundingClientRect();
    applyGeometry(entry.panel, { left: rect.left, top: rect.top, width: rect.width, height: rect.height });
    const start = { x: event.clientX, y: event.clientY, left: rect.left, top: rect.top, width: rect.width, height: rect.height };
    entry.panel.classList.add("is-moving");
    entry.drag.setPointerCapture(event.pointerId);
    const move = (moveEvent) => applyGeometry(entry.panel, {
      left: start.left + moveEvent.clientX - start.x,
      top: start.top + moveEvent.clientY - start.y,
      width: start.width,
      height: start.height,
    });
    const finish = (finishEvent) => {
      entry.drag.removeEventListener("pointermove", move);
      entry.drag.removeEventListener("pointerup", finish);
      entry.drag.removeEventListener("pointercancel", finish);
      if (entry.drag.hasPointerCapture(finishEvent.pointerId)) entry.drag.releasePointerCapture(finishEvent.pointerId);
      entry.panel.classList.remove("is-moving");
      saveLayout(entry);
    };
    entry.drag.addEventListener("pointermove", move);
    entry.drag.addEventListener("pointerup", finish);
    entry.drag.addEventListener("pointercancel", finish);
  });

  entry.resize.addEventListener("pointerdown", (event) => {
    if (!event.isPrimary || (event.pointerType === "mouse" && event.button !== 0)) return;
    event.preventDefault();
    event.stopPropagation();
    const rect = entry.panel.getBoundingClientRect();
    const start = { x: event.clientX, y: event.clientY, left: rect.left, top: rect.top, width: rect.width, height: rect.height };
    entry.panel.classList.add("is-resizing");
    entry.resize.setPointerCapture(event.pointerId);
    const move = (moveEvent) => applyGeometry(entry.panel, {
      left: start.left,
      top: start.top,
      width: start.width + moveEvent.clientX - start.x,
      height: start.height + moveEvent.clientY - start.y,
    });
    const finish = (finishEvent) => {
      entry.resize.removeEventListener("pointermove", move);
      entry.resize.removeEventListener("pointerup", finish);
      entry.resize.removeEventListener("pointercancel", finish);
      if (entry.resize.hasPointerCapture(finishEvent.pointerId)) entry.resize.releasePointerCapture(finishEvent.pointerId);
      entry.panel.classList.remove("is-resizing");
      saveLayout(entry);
    };
    entry.resize.addEventListener("pointermove", move);
    entry.resize.addEventListener("pointerup", finish);
    entry.resize.addEventListener("pointercancel", finish);
  });
}

const livePanel = panelDefinitions.find((entry) => entry.key === "live");
if (livePanel) {
  setOpen(livePanel, true, { startupLayout: true });
  window.dispatchEvent(new CustomEvent("goho:background-source-select", {
    detail: { source: "generative" },
  }));
}

window.addEventListener("resize", () => {
  for (const entry of panelDefinitions) {
    if (entry.panel.hidden) continue;
    const rect = entry.panel.getBoundingClientRect();
    const geometry = savedLayouts.get(entry.key) || {
      left: rect.left, top: rect.top, width: rect.width, height: rect.height,
    };
    applyGeometry(entry.panel, geometry);
  }
});
