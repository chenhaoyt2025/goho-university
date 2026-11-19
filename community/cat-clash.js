import * as THREE from "three";

const playerPalettes = [
  { fur: 0xff5964, light: 0xffb0a8, dark: 0x702d37 },
  { fur: 0x43a6ff, light: 0x9bd4ff, dark: 0x1c4d78 },
  { fur: 0xffcf45, light: 0xffe99a, dark: 0x82601b },
  { fur: 0x42d69b, light: 0x9cf0c9, dark: 0x1c624a },
  { fur: 0xb778ff, light: 0xd7b0ff, dark: 0x56347a },
  { fur: 0xff8a3d, light: 0xffc08b, dark: 0x81421e },
  { fur: 0x35d4e4, light: 0x9af3f7, dark: 0x17606a },
  { fur: 0xff70b7, light: 0xffb5d9, dark: 0x783251 },
  { fur: 0xa9d944, light: 0xd8f29b, dark: 0x536c24 },
  { fur: 0xd3dce8, light: 0xffffff, dark: 0x606d7e }
];
const ARENA_HALF_WIDTH = 43;
const ARENA_HALF_DEPTH = 32;
const ARENA_CORNER_RADIUS = 8;

const escapeHtml = (value = "") => String(value).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const LOCAL = ["localhost", "127.0.0.1"].includes(location.hostname);

export function mountCatClash(root, { onLeave } = {}) {
  if (!root) return () => {};
  root.innerHTML = `
    <div class="cat-clash-arena">
      <canvas class="cat-clash-canvas" tabindex="0" aria-label="GOHO Cat Clash arena"></canvas>
      <div class="cat-clash-topline"><div class="cat-clash-metrics">
        <span class="cat-clash-chip" id="catClashPlayers">PLAYERS <strong>0 / 10</strong></span>
        <span class="cat-clash-chip" id="catClashQueue">QUEUE <strong>—</strong></span>
        <span class="cat-clash-chip" id="catClashScore">KNOCKOUTS <strong>0</strong> · FALLS <strong>0</strong></span>
        <span class="cat-clash-chip" id="catClashPing">PING —</span>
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
  const pingLabel = root.querySelector("#catClashPing");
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
  let layoutObserver;
  let pingTimer;

  let token;
  try {
    const key = "goho-cat-clash-session-v1";
    token = localStorage.getItem(key);
    if (!token) { token = crypto.randomUUID(); localStorage.setItem(key, token); }
  } catch { token = crypto.randomUUID(); }

  const scene = new THREE.Scene();
  scene.background = null;
  scene.fog = null;
  const camera = new THREE.OrthographicCamera(-18, 18, 18, -18, 0.1, 160);
  camera.position.set(0, 32, 68);
  camera.lookAt(0, 0, 0);
  try {
    renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: "high-performance" });
  } catch {
    root.innerHTML = `<div class="community-notice error">This browser could not start the 3D renderer. Try a browser with WebGL enabled.</div>`;
    if (status) status.textContent = "RENDERER UNAVAILABLE";
    return () => {};
  }
  // Keep the arena light enough to run beside the site's animated 3D background.
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setClearColor(0x000000, 0);
  scene.add(new THREE.HemisphereLight(0xffedcf, 0x422b31, 1.55));
  const keyLight = new THREE.DirectionalLight(0xfff0c9, 2.5);
  keyLight.position.set(-12, 23, 14);
  scene.add(keyLight);
  const rimLight = new THREE.PointLight(0x73d8ff, 32, 54);
  rimLight.position.set(20, 9, -22);
  scene.add(rimLight);

  const arena = new THREE.Group();
  scene.add(arena);
  function roundedRectShape(width, depth, radius) {
    const halfWidth = width / 2;
    const halfDepth = depth / 2;
    const r = Math.min(radius, halfWidth, halfDepth);
    const shape = new THREE.Shape();
    shape.moveTo(-halfWidth + r, -halfDepth);
    shape.lineTo(halfWidth - r, -halfDepth);
    shape.quadraticCurveTo(halfWidth, -halfDepth, halfWidth, -halfDepth + r);
    shape.lineTo(halfWidth, halfDepth - r);
    shape.quadraticCurveTo(halfWidth, halfDepth, halfWidth - r, halfDepth);
    shape.lineTo(-halfWidth + r, halfDepth);
    shape.quadraticCurveTo(-halfWidth, halfDepth, -halfWidth, halfDepth - r);
    shape.lineTo(-halfWidth, -halfDepth + r);
    shape.quadraticCurveTo(-halfWidth, -halfDepth, -halfWidth + r, -halfDepth);
    return shape;
  }
  function addArenaOutline(width, depth, radius, y, color, opacity = 1) {
    const points = roundedRectShape(width, depth, radius).getPoints(16)
      .map((point) => new THREE.Vector3(point.x, y, -point.y));
    const line = new THREE.LineLoop(
      new THREE.BufferGeometry().setFromPoints(points),
      new THREE.LineBasicMaterial({ color, transparent: opacity < 1, opacity })
    );
    arena.add(line);
    return line;
  }
  const platform = new THREE.Mesh(
    new THREE.ExtrudeGeometry(roundedRectShape(90, 68, 10), { depth: 1.6, bevelEnabled: false, curveSegments: 16 }),
    new THREE.MeshStandardMaterial({ color: 0x7d392e, roughness: 0.72, metalness: 0.06 })
  );
  platform.rotation.x = -Math.PI / 2;
  platform.position.y = -1.6;
  arena.add(platform);
  const top = new THREE.Mesh(
    new THREE.ShapeGeometry(roundedRectShape(86, 64, ARENA_CORNER_RADIUS), 16),
    new THREE.MeshStandardMaterial({ color: 0xd9bd82, roughness: 0.88, metalness: 0.01, flatShading: false })
  );
  top.rotation.x = -Math.PI / 2;
  top.position.y = 0.006;
  arena.add(top);
  addArenaOutline(89, 67, 9.5, 0.025, 0xffd881);
  addArenaOutline(85.6, 63.6, 8, 0.032, 0xb84d3a);
  const courtLines = new THREE.Group();
  const lineMaterial = new THREE.LineBasicMaterial({ color: 0x9b674c, transparent: true, opacity: 0.4 });
  const addCourtLine = (points, material = lineMaterial) => {
    courtLines.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(points), material));
  };
  for (let x = -36; x <= 36; x += 12) {
    addCourtLine([new THREE.Vector3(x, 0.038, -26), new THREE.Vector3(x, 0.038, 26)]);
  }
  for (let z = -24; z <= 24; z += 12) {
    addCourtLine([new THREE.Vector3(-38, 0.038, z), new THREE.Vector3(38, 0.038, z)]);
  }
  const centerRing = new THREE.Mesh(
    new THREE.RingGeometry(7.6, 8, 80),
    new THREE.MeshBasicMaterial({ color: 0xa74635, transparent: true, opacity: 0.84, side: THREE.DoubleSide })
  );
  centerRing.rotation.x = -Math.PI / 2;
  centerRing.position.y = 0.042;
  arena.add(centerRing);
  const centerMark = new THREE.Mesh(
    new THREE.CircleGeometry(0.42, 32),
    new THREE.MeshBasicMaterial({ color: 0xb44b38 })
  );
  centerMark.rotation.x = -Math.PI / 2;
  centerMark.position.y = 0.043;
  arena.add(centerMark);
  arena.add(courtLines);

  const sphere = new THREE.SphereGeometry(1, 32, 24);
  function makeCat(player) {
    const slot = Number.isInteger(player.slot) && player.slot >= 0 && player.slot < playerPalettes.length ? player.slot : 0;
    const palette = playerPalettes[slot];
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
    const shadow = new THREE.Mesh(new THREE.CircleGeometry(0.84, 32), new THREE.MeshBasicMaterial({ color: 0x02060a, transparent: true, opacity: 0.56, depthWrite: false }));
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = -0.047;
    arena.add(shadow);
    if (slot % 3 === 0) {
      for (const z of [-0.02, 0.2, 0.4]) {
        const stripe = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.025, 4, 20, Math.PI), dark);
        stripe.position.set(0, 0.55, z);
        stripe.rotation.y = Math.PI / 2;
        group.add(stripe);
      }
    } else if (slot % 3 === 1) {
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
    labelCanvas.width = 256; labelCanvas.height = 256;
    const ctx = labelCanvas.getContext("2d");
    const letter = String.fromCharCode(65 + slot);
    const color = `#${palette.fur.toString(16).padStart(6, "0")}`;
    ctx.font = "900 218px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineWidth = 15;
    ctx.strokeStyle = "rgba(20, 18, 25, .96)";
    ctx.strokeText(letter, 128, 136);
    ctx.fillStyle = color;
    ctx.shadowColor = color;
    ctx.shadowBlur = 5;
    ctx.fillText(letter, 128, 136);
    const labelTexture = new THREE.CanvasTexture(labelCanvas);
    labelTexture.colorSpace = THREE.SRGBColorSpace;
    labelTexture.anisotropy = renderer.capabilities.getMaxAnisotropy();
    const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: labelTexture, transparent: true, depthTest: false, depthWrite: false, toneMapped: false }));
    label.scale.set(0.94, 0.94, 1);
    label.position.set(0, 2.8, 0);
    label.renderOrder = 20;
    label.frustumCulled = false;
    group.add(label);
    arena.add(group);
    return { group, shadow, target: new THREE.Vector3(), yaw: 0, player, slot: player.slot, receivedAt: performance.now() };
  }

  function randomRange(a, b) { return a + Math.random() * (b - a); }
  function resize() {
    if (!renderer || !canvas.isConnected) return;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    renderer.setSize(rect.width, rect.height, false);
    const aspect = rect.width / rect.height;
    const halfHeight = Math.max(ARENA_HALF_DEPTH + 4, (ARENA_HALF_WIDTH + 5) / aspect);
    camera.left = -halfHeight * aspect;
    camera.right = halfHeight * aspect;
    camera.top = halfHeight;
    camera.bottom = -halfHeight;
    camera.updateProjectionMatrix();
  }
  const arenaElement = canvas.parentElement;
  const chatPanel = document.querySelector("#liveChat");
  const mainDock = document.querySelector(".command-dock-primary") || document.querySelector(".command-dock");
  function layoutArena() {
    if (!arenaElement || !arenaElement.isConnected) return;
    const dockRect = mainDock?.getBoundingClientRect();
    const chatRect = chatPanel?.getBoundingClientRect();
    const left = Math.max(62, Math.ceil((dockRect?.right || 48) + 18));
    let right = Math.max(14, Math.ceil(window.innerWidth - (chatRect?.left ?? window.innerWidth - 90) + 18));
    let top = 68;
    let bottom = 42;
    if (window.innerWidth <= 700 && chatRect && chatRect.width && chatRect.height) {
      right = 12;
      bottom = Math.max(18, Math.ceil(window.innerHeight - chatRect.top + 16));
    }
    if (window.innerWidth - left - right < 240) right = Math.max(12, window.innerWidth - left - 240);
    arenaElement.style.left = `${left}px`;
    arenaElement.style.right = `${right}px`;
    arenaElement.style.top = `${top}px`;
    arenaElement.style.bottom = `${bottom}px`;
    resize();
  }
  resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(canvas);
  layoutObserver = new ResizeObserver(layoutArena);
  if (chatPanel) layoutObserver.observe(chatPanel);
  if (mainDock) layoutObserver.observe(mainDock);
  window.addEventListener("resize", layoutArena, { passive: true });
  document.addEventListener("pointerup", layoutArena, { passive: true });
  layoutArena();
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
  function predictJump() {
    const model = models.get(ownId);
    if (model?.player.grounded && !model.player.invulnerable) model.jumpPredictionAt = performance.now();
    sendInput(true);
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
      } else if (data.type === "pong" && pingLabel) {
        const rtt = Math.max(0, Math.round(performance.now() - Number(data.clientTime || 0)));
        pingLabel.textContent = `PING ${rtt} MS`;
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

  pingTimer = window.setInterval(() => {
    if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ type: "ping", clientTime: performance.now() }));
  }, 2000);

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
    const activePlayers = (latest.players || []).filter((player) => player.status === "active");
    const activeIds = new Set(activePlayers.map((player) => player.id));
    for (const player of activePlayers) {
      let model = models.get(player.id);
      if (!model || model.slot !== player.slot) {
        if (model) {
          arena.remove(model.group, model.shadow);
          model.group.traverse((item) => {
            if (item instanceof THREE.Mesh || item instanceof THREE.Sprite) {
              item.geometry?.dispose?.();
              const materials = Array.isArray(item.material) ? item.material : [item.material];
              materials.forEach((material) => { material.map?.dispose?.(); material.dispose?.(); });
            }
          });
          model.shadow.geometry.dispose();
          model.shadow.material.dispose();
        }
        model = makeCat(player);
        models.set(player.id, model);
      }
      model.player = player;
      model.target.set(player.x, Math.max(-2, player.y), player.z);
      model.receivedAt = performance.now();
    }
    for (const [id, model] of models) {
      if (!activeIds.has(id)) {
        arena.remove(model.group, model.shadow);
        model.group.traverse((item) => {
          if (item instanceof THREE.Mesh || item instanceof THREE.Sprite) {
            item.geometry?.dispose?.();
            const materials = Array.isArray(item.material) ? item.material : [item.material];
            materials.forEach((material) => { material.map?.dispose?.(); material.dispose?.(); });
          }
        });
        model.shadow.geometry.dispose();
        model.shadow.material.dispose();
        models.delete(id);
      }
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
      if (!event.repeat) predictJump();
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
  root.querySelector("[data-jump]")?.addEventListener("pointerdown", (event) => { event.preventDefault(); predictJump(); });
  root.querySelector('[data-cat-action="leave"]')?.addEventListener("click", () => {
    intentionalLeave = true;
    clearTimeout(reconnectTimer);
    try { socket?.send(JSON.stringify({ type: "leave" })); socket?.close(1000, "left game"); } catch { /* closing */ }
    onLeave?.();
  });

  let lastRenderedAt = 0;
  function renderFrame(time) {
    raf = requestAnimationFrame(renderFrame);
    const dt = lastRenderedAt ? Math.min(0.05, Math.max(0.001, (time - lastRenderedAt) / 1000)) : 1 / 60;
    lastRenderedAt = time;
    const seconds = time * 0.001;
    edge.material.emissiveIntensity = 0.65 + Math.sin(seconds * 1.2) * 0.22;
    for (const [id, model] of models) {
      const player = model.player;
      const age = Math.min(0.12, Math.max(0, (time - model.receivedAt) / 1000));
      let velocityX = player.vx || 0;
      let velocityZ = player.vz || 0;
      let targetX = player.x + velocityX * age;
      let targetZ = player.z + velocityZ * age;
      if (id === ownId) {
        let inputX = Number(held.right) - Number(held.left);
        let inputZ = Number(held.down) - Number(held.up);
        const inputLength = Math.hypot(inputX, inputZ);
        if (inputLength > 0) {
          inputX /= inputLength;
          inputZ /= inputLength;
          const acceleration = 5 + 10 * Math.max(0, Math.min(1, (player.runDistance || 0) / 26));
          const ax = inputX * acceleration;
          const az = inputZ * acceleration;
          targetX += 0.5 * ax * age * age;
          targetZ += 0.5 * az * age * age;
          velocityX += ax * age;
          velocityZ += az * age;
        } else {
          const damping = Math.exp(-2.7 * age);
          targetX = player.x + velocityX * (1 - damping) / 2.7;
          targetZ = player.z + velocityZ * (1 - damping) / 2.7;
          velocityX *= damping;
          velocityZ *= damping;
        }
      }
      let predictedY = player.grounded ? player.y : Math.max(0, player.y + (player.vy || 0) * age - 9.5 * age * age);
      if (id === ownId && player.grounded && model.jumpPredictionAt) {
        const jumpAge = (time - model.jumpPredictionAt) / 1000;
        const localJumpY = 11.5 * jumpAge - 9.5 * jumpAge * jumpAge;
        if (localJumpY > 0) predictedY = Math.max(predictedY, localJumpY);
        else if (jumpAge > 1.3) model.jumpPredictionAt = 0;
      }
      model.target.set(targetX, Math.max(-2, predictedY), targetZ);
      model.group.position.lerp(model.target, 1 - Math.exp(-24 * dt));
      const speed = Math.hypot(velocityX, velocityZ);
      if (speed > 0.1) model.yaw = Math.atan2(-velocityX, -velocityZ);
      model.group.rotation.y += (model.yaw - model.group.rotation.y) * (1 - Math.exp(-18 * dt));
      model.shadow.position.set(model.group.position.x, -0.047, model.group.position.z);
      const jumpHeight = Math.max(0, model.group.position.y);
      model.shadow.material.opacity = Math.max(0.18, 0.56 - jumpHeight * 0.12);
      model.shadow.scale.setScalar(1 + jumpHeight * 0.12);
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
    clearInterval(pingTimer);
    window.removeEventListener("keydown", keyDown);
    window.removeEventListener("keyup", keyUp);
    window.removeEventListener("blur", clearHeld);
    window.removeEventListener("resize", layoutArena);
    document.removeEventListener("pointerup", layoutArena);
    resizeObserver?.disconnect();
    layoutObserver?.disconnect();
    try { socket?.send(JSON.stringify({ type: "leave" })); socket?.close(1000, "page changed"); } catch { /* already closed */ }
    for (const model of models.values()) {
      arena.remove(model.shadow);
      model.shadow.geometry.dispose();
      model.shadow.material.dispose();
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
