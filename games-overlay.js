const overlay = document.querySelector("#gameOverlay");
const catMount = document.querySelector("#catClashOverlayMount");
const dualWorld = document.querySelector("#dualWorldPlaceholder");
const title = document.querySelector("#gameOverlayTitle");
const status = document.querySelector("#catClashStatus");
let cleanupCat = null;
let lastFocus = null;
let opening = false;
let openRequest = 0;

function closeGame() {
  if (!overlay || overlay.hidden) return;
  openRequest++;
  opening = false;
  cleanupCat?.();
  cleanupCat = null;
  catMount.hidden = true;
  dualWorld.hidden = true;
  overlay.hidden = true;
  document.body.classList.remove("game-overlay-open");
  window.dispatchEvent(new CustomEvent("goho:game-overlay", { detail: { open: false } }));
  if (status) status.textContent = "DISCONNECTED";
  lastFocus?.focus?.();
}

async function openGame(key, trigger) {
  if (!overlay || opening) return;
  opening = true;
  const requestId = ++openRequest;
  lastFocus = trigger;
  overlay.hidden = false;
  window.gohoFocusFloatingPanel?.(overlay);
  document.body.classList.add("game-overlay-open");
  window.dispatchEvent(new CustomEvent("goho:game-overlay", { detail: { open: true } }));
  catMount.hidden = true;
  dualWorld.hidden = true;

  if (key === "cat-clash") {
    title.textContent = "GOHO CAT CLASH";
    status.textContent = "CONNECTING";
    catMount.hidden = false;
    try {
      const { mountCatClash } = await import("./community/cat-clash.js?v=5");
      if (overlay.hidden || requestId !== openRequest) return;
      cleanupCat = mountCatClash(catMount, { onLeave: closeGame });
    } catch (error) {
      status.textContent = "UNAVAILABLE";
      catMount.innerHTML = `<div class="game-overlay-placeholder"><h1>CAT CLASH</h1><p>${String(error?.message || "GAME LOAD FAILED").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c])}</p></div>`;
    }
  } else {
    title.textContent = "DUAL WORLD";
    if (status) status.textContent = "COMING SOON";
    dualWorld.hidden = false;
  }
  opening = false;
  overlay.querySelector("[data-game-close]")?.focus?.({ preventScroll: true });
}

document.querySelectorAll("[data-game-open]").forEach((button) => {
  button.addEventListener("click", () => openGame(button.dataset.gameOpen, button));
});
overlay?.querySelectorAll("[data-game-close]").forEach((button) => button.addEventListener("click", closeGame));
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") closeGame();
});
