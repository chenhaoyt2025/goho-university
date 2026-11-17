import * as THREE from "three";

const palettes = {
  ginger: { fur: 0xd57a32, light: 0xffc274, dark: 0x65371e },
  charcoal: { fur: 0x58616e, light: 0x9ba9ba, dark: 0x1e2631 },
  cream: { fur: 0xe9dcb9, light: 0xfff5d9, dark: 0x82775f },
  calico: { fur: 0xf1e2c7, light: 0xfff0d8, dark: 0x2d2631 }
};

const escapeHtml = (value = "") => String(value).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const LOCAL = ["localhost", "127.0.0.1"].includes(location.hostname);

export function mountCatClash(root) {
  if (!root) return () => {};
  root.innerHTML = `
    <div class="cat-clash-arena">
      <canvas class="cat-clash-canvas" tabindex="0" aria-label="GOHO Cat Clash arena"></canvas>
      <div class="cat-clash-topline"><div class="cat-clash-metrics">
        <span class="cat-clash-chip" id="catClashPlayers">PLAYERS <strong>0 / 10</strong></span>
        <span class="cat-clash-chip" id="catClashQueue">QUEUE <strong>—</strong></span>
        <span class="cat-clash-chip" id="catClashScore">KNOCKOUTS <strong>0</strong> · FALLS <strong>0</strong></span>
      </div></div>
      <div class="cat-clash-toast" id="catClashToast"></div>
      <div class="cat-clash-bottom">
        <div class="cat-clash-help">W A S D · MOVE<br>SPACE · JUMP<br><span>Mobile: use the on-screen controls.</span></div>
        <div class="cat-clash-touch" aria-label="Touch movement controls">
          <button class="empty" tabindex="-1"></button><button data-key="up" aria-label="Move forward">▲</button><button class="empty" tabindex="-1"></button><button class="jump" data-jump="true">JUMP</button>
          <button data-key="left" aria-label="Move left">◀</button><button data-key="down" aria-label="Move backward">▼</button><button data-key="right" aria-label="Move right">▶</button>
        </div>
        <div class="cat-clash-actions"><button class="community-button secondary" data-cat-action="leave">LEAVE GAME</button></div>
      </div>
    </div>`;

  const canvas = root.querySelector("canvas");
  const status = document.querySelector("#catClashStatus");
  const toast = root.querySelector("#catClashToast");
  const playersLabel = root.querySelector("#catClashPlayers");
  const queueLabel = root.querySelector("#catClashQueue");
  const scoreLabel = root.querySelector("#catClashScore");
  const held = { up: false, down: false, left: false, right: false };
  const models = new Map();
  let ownId = "";
  let wasQueued = false;
  let latest = { players: [], queued: [], activeCount: 0, playerLimit: 10 };
  let socket = null;
  let reconnectTimer = 0;
  let reconnectDelay = 600;
  let intentionalLeave = false;
  let raf = 0;
  let toastTimer = 0;
  let renderer;
  let resizeObserver;

  let token;
  try {
    const key = "goho-cat-clash-session-v1";
    token = localStorage.getItem(key);
    if (!token) { token = crypto.randomUUID(); localStorage.setItem(key, token); }
  } catch { token = crypto.randomUUID(); }

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x070b13);
  scene.fog = new THREE.FogExp2(0x070b13, 0.017);
  const camera = new THREE.OrthographicCamera(-18, 18, 18, -18, 0.1, 120);
  camera.position.set(23, 29, 24);
  camera.lookAt(0, 0, 0);
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  } catch {
    root.innerHTML = `<div class="community-notice error">This browser could not start the 3D renderer. Try a browser with WebGL enabled.</div>`;
    if (status) status.textContent = "RENDERER UNAVAILABLE";
    return () => {};
  }
  // Keep the arena light enough to run beside the site's animated 3D background.
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setClearColor(0x070b13, 1);
  scene.add(new THREE.HemisphereLight(0xb9d9ff, 0x1b1b29, 1.35));
  const keyLight = new THREE.DirectionalLight(0xffe2b0, 2.2);
  keyLight.position.set(-7, 16, 9);
  scene.add(keyLight);
  const rimLight = new THREE.PointLight(0x58bcff, 28, 36);
  rimLight.position.set(8, 6, -8);
  scene.add(rimLight);

  const arena = new THREE.Group();
  scene.add(arena);
  const platform = new THREE.Mesh(
    new THREE.CylinderGeometry(18.25, 19.3, 1.25, 72, 1, false),
    new THREE.MeshStandardMaterial({ color: 0x182236, roughness: 0.7, metalness: 0.28 })
  );
  platform.position.y = -0.72;
  arena.add(platform);
  const top = new THREE.Mesh(
    new THREE.CircleGeometry(18.22, 72),
    new THREE.MeshStandardMaterial({ color: 0x202e40, roughness: 0.8, metalness: 0.08 })
  );
  top.rotation.x = -Math.PI / 2;
  top.position.y = -0.08;
  arena.add(top);
  const edge = new THREE.Mesh(new THREE.TorusGeometry(18.28, 0.14, 6, 96), new THREE.MeshStandardMaterial({ color: 0x66cfff, emissive: 0x12385b, metalness: 0.65, roughness: 0.3 }));
  edge.rotation.x = Math.PI / 2;
  edge.position.y = 0.03;
  arena.add(edge);
  for (const radius of [6, 12, 16.5]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.025, 3, 72), new THREE.MeshBasicMaterial({ color: 0x5c83a4, transparent: true, opacity: 0.28 }));
    ring.rotation.x = Math.PI / 2;
    ring.position.y = -0.055;
    arena.add(ring);
  }
  const grid = new THREE.GridHelper(36, 24, 0x46617d, 0x32465e);
  grid.position.y = -0.045;
  grid.material.transparent = true;
  grid.material.opacity = 0.2;
  arena.add(grid);

  const starPositions = new Float32Array(700 * 3);
  for (let i = 0; i < starPositions.length; i += 3) {
    const radius = 25 + Math.random() * 65;
    const angle = Math.random() * Math.PI * 2;
    starPositions[i] = Math.cos(angle) * radius;
    starPositions[i + 1] = randomRange(4, 60);
    starPositions[i + 2] = Math.sin(angle) * radius;
  }
  const starGeometry = new THREE.BufferGeometry();
  starGeometry.setAttribute("position", new THREE.BufferAttribute(starPositions, 3));
  const stars = new THREE.Points(starGeometry, new THREE.PointsMaterial({ color: 0xa7c9ec, size: 0.13, sizeAttenuation: true, transparent: true, opacity: 0.7 }));
  scene.add(stars);

  const sphere = new THREE.SphereGeometry(1, 24, 16);
  function makeCat(player) {
    const palette = palettes[player.skin] || palettes.ginger;
    const group = new THREE.Group();
    const fur = new THREE.MeshStandardMaterial({ color: palette.fur, roughness: 0.85 });
    const accent = new THREE.MeshStandardMaterial({ color: palette.light, roughness: 0.9 });
    const dark = new THREE.MeshStandardMaterial({ color: palette.dark, roughness: 0.95 });
    const pink = new THREE.MeshStandardMaterial({ color: 0xf0a1a1, roughness: 0.8 });
    const body = new THREE.Mesh(sphere, fur);
    body.position.set(0, 0.49, 0.05);
    body.scale.set(0.48, 0.38, 0.64);
    body.castShadow = true;
    group.add(body);
    const head = new THREE.Mesh(sphere, fur);
    head.position.set(0, 0.92, -0.3);
    head.scale.set(0.43, 0.42, 0.39);
    head.castShadow = true;
    group.add(head);
    for (const side of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.19, 0.42, 5), fur);
      ear.position.set(side * 0.27, 1.25, -0.35);
      ear.rotation.z = side * -0.17;
      group.add(ear);
      const inner = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.22, 5), pink);
      inner.position.set(side * 0.27, 1.27, -0.34);
      inner.rotation.z = side * -0.17;
      group.add(inner);
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.055, 12, 8), new THREE.MeshStandardMaterial({ color: 0x111722, roughness: 0.2 }));
      eye.position.set(side * 0.17, 0.97, -0.65);
      group.add(eye);
      const paw = new THREE.Mesh(sphere, accent);
      paw.scale.set(0.16, 0.19, 0.17);
      paw.position.set(side * 0.29, 0.18, -0.12);
      group.add(paw);
      const rearPaw = new THREE.Mesh(sphere, fur);
      rearPaw.scale.set(0.17, 0.18, 0.18);
      rearPaw.position.set(side * 0.3, 0.17, 0.37);
      group.add(rearPaw);
    }
    const muzzle = new THREE.Mesh(sphere, accent);
    muzzle.scale.set(0.22, 0.15, 0.17);
    muzzle.position.set(0, 0.79, -0.64);
    group.add(muzzle);
    const nose = new THREE.Mesh(new THREE.OctahedronGeometry(0.075, 0), pink);
    nose.scale.set(1, 0.7, 0.7);
    nose.position.set(0, 0.84, -0.78);
    group.add(nose);
    const tailCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.48, 0.53), new THREE.Vector3(0.06, 0.8, 0.82),
      new THREE.Vector3(0.02, 1.05, 0.94), new THREE.Vector3(-0.14, 1.16, 0.83)
    ]);
    const tail = new THREE.Mesh(new THREE.TubeGeometry(tailCurve, 12, 0.075, 7, false), fur);
    group.add(tail);
    const shadow = new THREE.Mesh(new THREE.CircleGeometry(0.66, 24), new THREE.MeshBasicMaterial({ color: 0x02060a, transparent: true, opacity: 0.3, depthWrite: false }));
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.015;
    group.add(shadow);
    if (player.skin === "ginger") {
      for (const z of [-0.02, 0.2, 0.4]) {
        const stripe = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.025, 4, 20, Math.PI), dark);
        stripe.position.set(0, 0.55, z);
        stripe.rotation.y = Math.PI / 2;
        group.add(stripe);
      }
    } else if (player.skin === "calico") {
      const patch = new THREE.Mesh(sphere, dark);
      patch.position.set(-0.23, 0.67, 0.12);
      patch.scale.set(0.15, 0.17, 0.25);
      group.add(patch);
      const patch2 = new THREE.Mesh(sphere, new THREE.MeshStandardMaterial({ color: 0xd68b46, roughness: 0.9 }));
      patch2.position.set(0.23, 0.66, 0.02);
      patch2.scale.set(0.13, 0.14, 0.22);
      group.add(patch2);
    }
    const labelCanvas = document.createElement("canvas");
    labelCanvas.width = 512; labelCanvas.height = 96;
    const ctx = labelCanvas.getContext("2d");
    ctx.fillStyle = "rgba(4, 8, 14, .72)";
    roundRect(ctx, 5, 6, 502, 84, 26);
    ctx.fill();
    ctx.strokeStyle = "rgba(154, 221, 255, .5)"; ctx.lineWidth = 3;
    roundRect(ctx, 5, 6, 502, 84, 26); ctx.stroke();
    ctx.fillStyle = "#f2f7ff"; ctx.font = "700 38px ui-monospace, monospace"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(String(player.nickname).slice(0, 18), 256, 48);
    const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(labelCanvas), transparent: true, depthTest: false }));
    label.scale.set(2.1, 0.42, 1);
    label.position.set(0, 1.8, 0);
    group.add(label);
    arena.add(group);
    return { group, target: new THREE.Vector3(), yaw: 0, player, baseY: 0 };
  }

  function randomRange(a, b) { return a + Math.random() * (b - a); }
  function roundRect(ctx, x, y, width, height, radius) {
    ctx.beginPath(); ctx.moveTo(x + radius, y); ctx.arcTo(x + width, y, x + width, y + height, radius);
    ctx.arcTo(x + width, y + height, x, y + height, radius); ctx.arcTo(x, y + height, x, y, radius);
    ctx.arcTo(x, y, x + width, y, radius); ctx.closePath();
  }

  function resize() {
    if (!renderer || !canvas.isConnected) return;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    renderer.setSize(rect.width, rect.height, false);
    const aspect = rect.width / rect.height;
    const halfHeight = 22.5;
    camera.left = -halfHeight * aspect;
    camera.right = halfHeight * aspect;
    camera.top = halfHeight;
    camera.bottom = -halfHeight;
    camera.updateProjectionMatrix();
  }
  resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(canvas);
  resize();

  function setStatus(value) {
    if (status) status.textContent = value;
  }
  function showToast(message) {
    toast.textContent = message;
    toast.classList.add("is-visible");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove("is-visible"), 2600);
  }
  function sendInput(jump = false) {
    if (!socket || socket.readyState !== WebSocket.OPEN) return;
    socket.send(JSON.stringify({ type: "input", input: held, jump }));
  }
  function getSocketUrl() {
    const params = new URLSearchParams(location.search);
    const api = params.get("api") || (LOCAL ? `${location.protocol}//${location.hostname}:8787` : "https://goho-party-api.noisehoho.workers.dev");
    const target = new URL("/api/games/cat-clash/ws", api);
    target.protocol = target.protocol === "https:" ? "wss:" : "ws:";
    target.searchParams.set("resume", token);
    return target.toString();
  }
  function connect() {
    if (intentionalLeave) return;
    setStatus("CONNECTING");
    let current;
    try { current = new WebSocket(getSocketUrl()); }
    catch {
      setStatus("RETRYING");
      reconnectTimer = window.setTimeout(connect, reconnectDelay);
      reconnectDelay = Math.min(8000, reconnectDelay * 1.7);
      return;
    }
    socket = current;
    current.addEventListener("open", () => { reconnectDelay = 600; setStatus("CONNECTED"); });
    current.addEventListener("message", (event) => {
      let data;
      try { data = JSON.parse(event.data); } catch { return; }
      if (data.type === "ready") {
        ownId = data.playerId;
        wasQueued = data.status === "queued";
        setStatus(data.status === "queued" ? "QUEUED" : "IN ARENA");
        if (data.status === "queued") showToast(`You're in the line · position ${data.queuePosition}`);
      } else if (data.type === "state") {
        latest = data;
        updateStateUI();
        updateModels();
      } else if (data.type === "error") {
        showToast(data.message || "Connection error");
      }
    });
    current.addEventListener("close", () => {
      if (socket === current) socket = null;
      if (intentionalLeave) return;
      setStatus("RECONNECTING");
      reconnectTimer = window.setTimeout(connect, reconnectDelay);
      reconnectDelay = Math.min(8000, reconnectDelay * 1.7);
    });
    current.addEventListener("error", () => { setStatus("RECONNECTING"); });
  }

  function updateStateUI() {
    playersLabel.innerHTML = `PLAYERS <strong>${latest.activeCount || 0} / ${latest.playerLimit || 10}</strong>`;
    const queueIndex = (latest.queued || []).findIndex((item) => item.id === ownId);
    queueLabel.innerHTML = queueIndex >= 0 ? `QUEUE <strong>${queueIndex + 1}</strong>` : "QUEUE <strong>—</strong>";
    queueLabel.classList.toggle("cat-clash-queue", queueIndex >= 0);
    const me = (latest.players || []).find((player) => player.id === ownId);
    if (me) {
      if (wasQueued) {
        wasQueued = false;
        sendInput();
        showToast("A spot opened. You're in the arena!");
      }
      scoreLabel.innerHTML = `KNOCKOUTS <strong>${me.knockouts || 0}</strong> · FALLS <strong>${me.falls || 0}</strong>`;
      setStatus(me.respawning ? "RESPAWNING" : (me.invulnerable ? "SPAWN SHIELD" : "IN ARENA"));
    } else if (queueIndex >= 0) setStatus("QUEUED");
  }

  function updateModels() {
    const activeIds = new Set((latest.players || []).map((player) => player.id));
    for (const player of latest.players || []) {
      let model = models.get(player.id);
      if (!model) { model = makeCat(player); models.set(player.id, model); }
      model.player = player;
      model.target.set(player.x, Math.max(-2, player.y), player.z);
    }
    for (const [id, model] of models) {
      if (!activeIds.has(id)) { arena.remove(model.group); models.delete(id); }
    }
  }

  const keyMap = { w: "up", arrowup: "up", s: "down", arrowdown: "down", a: "left", arrowleft: "left", d: "right", arrowright: "right" };
  const isTyping = (target) => target instanceof HTMLElement && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));
  function keyDown(event) {
    if (isTyping(event.target) || !root.contains(document.activeElement)) return;
    const key = event.key.toLowerCase();
    if (keyMap[key]) {
      if (!held[keyMap[key]]) { held[keyMap[key]] = true; sendInput(); }
      event.preventDefault();
    } else if (event.code === "Space") {
      event.preventDefault();
      if (!event.repeat) sendInput(true);
    }
  }
  function keyUp(event) {
    const key = event.key.toLowerCase();
    if (keyMap[key] && held[keyMap[key]]) { held[keyMap[key]] = false; sendInput(); event.preventDefault(); }
  }
  function clearHeld() {
    for (const key of Object.keys(held)) held[key] = false;
    sendInput();
  }
  canvas.addEventListener("pointerdown", () => canvas.focus());
  window.addEventListener("keydown", keyDown);
  window.addEventListener("keyup", keyUp);
  window.addEventListener("blur", clearHeld);

  root.querySelectorAll("[data-key]").forEach((button) => {
    const key = button.dataset.key;
    const press = (event) => { event.preventDefault(); try { button.setPointerCapture(event.pointerId); } catch { /* unsupported */ } held[key] = true; sendInput(); };
    const release = (event) => { event.preventDefault(); held[key] = false; sendInput(); };
    button.addEventListener("pointerdown", press);
    button.addEventListener("pointerup", release);
    button.addEventListener("pointercancel", release);
    button.addEventListener("pointerleave", (event) => { if (event.buttons) release(event); });
  });
  root.querySelector("[data-jump]")?.addEventListener("pointerdown", (event) => { event.preventDefault(); sendInput(true); });
  root.querySelector('[data-cat-action="leave"]')?.addEventListener("click", () => {
    intentionalLeave = true;
    clearTimeout(reconnectTimer);
    try { socket?.send(JSON.stringify({ type: "leave" })); socket?.close(1000, "left game"); } catch { /* closing */ }
    location.hash = "games";
  });

  let lastRenderedAt = 0;
  function renderFrame(time) {
    raf = requestAnimationFrame(renderFrame);
    if (time - lastRenderedAt < 1000 / 45) return;
    lastRenderedAt = time;
    const seconds = time * 0.001;
    stars.rotation.y = seconds * 0.002;
    edge.material.emissiveIntensity = 0.65 + Math.sin(seconds * 1.2) * 0.22;
    for (const [id, model] of models) {
      const player = model.player;
      model.group.position.lerp(model.target, 0.23);
      const speed = Math.hypot(player.vx || 0, player.vz || 0);
      if (speed > 0.1) model.yaw = Math.atan2(-player.vx, -player.vz);
      model.group.rotation.y += (model.yaw - model.group.rotation.y) * 0.18;
      const shield = player.invulnerable ? (0.88 + Math.sin(seconds * 13) * 0.08) : 1;
      model.group.scale.setScalar(id === ownId ? shield : 1);
      const body = model.group.children[0];
      if (body) body.scale.y = 0.38 + Math.min(speed, 6) * 0.012 + Math.sin(seconds * (7 + speed * 1.4)) * Math.min(speed, 5) * 0.006;
    }
    renderer.render(scene, camera);
  }
  raf = requestAnimationFrame(renderFrame);
  connect();

  return () => {
    intentionalLeave = true;
    cancelAnimationFrame(raf);
    clearTimeout(reconnectTimer);
    clearTimeout(toastTimer);
    window.removeEventListener("keydown", keyDown);
    window.removeEventListener("keyup", keyUp);
    window.removeEventListener("blur", clearHeld);
    resizeObserver?.disconnect();
    try { socket?.send(JSON.stringify({ type: "leave" })); socket?.close(1000, "page changed"); } catch { /* already closed */ }
    for (const model of models.values()) {
      model.group.traverse((item) => {
        if (item instanceof THREE.Mesh || item instanceof THREE.Sprite) {
          item.geometry?.dispose?.();
          const materials = Array.isArray(item.material) ? item.material : [item.material];
          materials.forEach((material) => { material.map?.dispose?.(); material.dispose?.(); });
        }
      });
    }
    renderer?.dispose();
  };
}
