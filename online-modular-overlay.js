const launcher = document.querySelector("#onlineModularToggle");
const overlay = document.querySelector("#onlineModularOverlay");
const frame = overlay?.querySelector(".modular-window-frame");
let lastFocus = null;

function closeModular() {
  if (!overlay || overlay.hidden) return;
  overlay.hidden = true;
  document.body.classList.remove("online-modular-open");
  launcher?.setAttribute("aria-expanded", "false");
  if (frame) frame.src = "about:blank";
  lastFocus?.focus?.({ preventScroll: true });
  lastFocus = null;
}

function openModular() {
  if (!launcher || !overlay || !frame) return;
  lastFocus = document.activeElement;
  overlay.hidden = false;
  window.gohoFocusFloatingPanel?.(overlay);
  document.body.classList.add("online-modular-open");
  launcher.setAttribute("aria-expanded", "true");
  if (!frame.getAttribute("src") || frame.getAttribute("src") === "about:blank") {
    frame.src = frame.dataset.src;
  }
  overlay.querySelector(".modular-window-close")?.focus({ preventScroll: true });
}

launcher?.addEventListener("click", openModular);
overlay?.querySelectorAll("[data-modular-close]").forEach((button) => {
  button.addEventListener("click", closeModular);
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && overlay && !overlay.hidden) closeModular();
});
