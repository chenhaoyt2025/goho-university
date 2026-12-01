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

const escapeHtml = (value = "") => String(value).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const LOCAL = ["localhost", "127.0.0.1"].includes(location.hostname);

function predictionFrom(player) {
  return {
    x: player.x, z: player.z, y: player.y,
    vx: player.vx || 0, vz: player.vz || 0, vy: player.vy || 0,
    runDistance: player.runDistance || 0,
    headingX: Number.isFinite(Number(player.headingX)) ? Number(player.headingX) : 0,
    headingZ: Number.isFinite(Number(player.headingZ)) ? Number(player.headingZ) : 1,
    grounded: player.grounded !== false,
    respawning: Boolean(player.respawning)
  };
}

function advancePrediction(state, input, dt, now = 0) {
  if (state.respawning || dt <= 0) return;
  let inputX = Number(input?.right) - Number(input?.left);
  let inputZ = Number(input?.down) - Number(input?.up);
  const inputLength = Math.hypot(inputX, inputZ);
  if (inputLength > 0) {
    inputX /= inputLength;
    inputZ /= inputLength;
    if (inputX * state.headingX + inputZ * state.headingZ < -0.25) state.runDistance *= 0.25;
    state.headingX = inputX;
    state.headingZ = inputZ;
    const acceleration = 5 + 10 * Math.max(0, Math.min(1, state.runDistance / 26));
    state.vx += inputX * acceleration * dt;
    state.vz += inputZ * acceleration * dt;
    state.runDistance = Math.min(36, state.runDistance + Math.hypot(state.vx, state.vz) * dt);
  } else {
    state.runDistance = Math.max(0, state.runDistance - 8 * dt);
    const damping = Math.exp(-2.7 * dt);
    state.vx *= damping;
    state.vz *= damping;
  }
  const speed = Math.hypot(state.vx, state.vz);
  if (speed > 9.5) { state.vx *= 9.5 / speed; state.vz *= 9.5 / speed; }
  if (!state.grounded) {
    state.vy -= 19 * dt;
    state.y += state.vy * dt;
    if (state.y <= 0 && state.vy < 0) { state.y = 0; state.vy = 0; state.grounded = true; }
  }
  state.x += state.vx * dt;
  state.z += state.vz * dt;
  if (Math.hypot(state.x, state.z) > 32.5 || state.y < -5) {
    state.respawning = true;
    state.vx = 0;
    state.vz = 0;
    state.y = Math.min(state.y, -0.2);
    state.runDistance = 0;
    state.predictedFallAt = now;
  }
}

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
  let pingTimer;
  let serverClockOffset = null;

  let token;
  try {
    const key = "goho-cat-clash-session-v1";
    token = localStorage.getItem(key);
    if (!token) { token = crypto.randomUUID(); localStorage.setItem(key, token); }
  } catch { token = crypto.randomUUID(); }

  const scene = new THREE.Scene();
  scene.background = null;
  scene.fog = null;
  const camera = new THREE.OrthographicCamera(-18, 18, 18, -18, 0.1, 120);
  camera.position.set(0, 40, 48);
  camera.lookAt(0, 0, 0);
  try {
    renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: "high-performance" });
  } catch {
    root.innerHTML = `<div class="community-notice error">This browser could not start the 3D renderer. Try a browser with WebGL enabled.</div>`;
    if (status) status.textContent = "RENDERER UNAVAILABLE";
    return () => {};
  }
  // Keep the arena light enough to run beside the site's animated 3D background.
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setClearColor(0x000000, 0);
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
    new THREE.CylinderGeometry(32.25, 34.1, 1.55, 112, 1, false),
    new THREE.MeshStandardMaterial({ color: 0x182236, roughness: 0.7, metalness: 0.28 })
  );
  platform.position.y = -0.72;
  arena.add(platform);
  const top = new THREE.Mesh(
    new THREE.CircleGeometry(32.2, 112),
    new THREE.MeshStandardMaterial({ color: 0x202e40, roughness: 0.8, metalness: 0.08 })
  );
  top.rotation.x = -Math.PI / 2;
  top.position.y = -0.08;
  arena.add(top);
  const edge = new THREE.Mesh(new THREE.TorusGeometry(32.28, 0.2, 8, 144), new THREE.MeshStandardMaterial({ color: 0x66cfff, emissive: 0x12385b, metalness: 0.65, roughness: 0.3 }));
  edge.rotation.x = Math.PI / 2;
  edge.position.y = 0.03;
  arena.add(edge);
  for (const radius of [10, 20, 29]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.035, 4, 112), new THREE.MeshBasicMaterial({ color: 0x5c83a4, transparent: true, opacity: 0.32 }));
    ring.rotation.x = Math.PI / 2;
    ring.position.y = -0.055;
    arena.add(ring);
  }
  const grid = new THREE.GridHelper(64, 32, 0x46617d, 0x32465e);
  grid.position.y = -0.045;
  grid.material.transparent = true;
  grid.material.opacity = 0.2;
  arena.add(grid);

  const sphere = new THREE.SphereGeometry(1, 40, 28);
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
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.19, 0.42, 16), fur);
      ear.position.set(side * 0.27, 1.25, -0.35);
      ear.rotation.z = side * -0.17;
      group.add(ear);
      const inner = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.22, 12), pink);
      inner.position.set(side * 0.27, 1.27, -0.34);
      inner.rotation.z = side * -0.17;
      group.add(inner);
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.055, 20, 14), new THREE.MeshStandardMaterial({ color: 0x111722, roughness: 0.2 }));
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
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.075, 16, 12), pink);
    nose.scale.set(1, 0.7, 0.7);
    nose.position.set(0, 0.84, -0.78);
    group.add(nose);
    const tailCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.48, 0.53), new THREE.Vector3(0.06, 0.8, 0.82),
      new THREE.Vector3(0.02, 1.05, 0.94), new THREE.Vector3(-0.14, 1.16, 0.83)
    ]);
    const tail = new THREE.Mesh(new THREE.TubeGeometry(tailCurve, 24, 0.075, 10, false), fur);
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
    labelCanvas.width = 512; labelCanvas.height = 512;
    const ctx = labelCanvas.getContext("2d");
    const letter = String.fromCharCode(65 + slot);
    const color = `#${palette.fur.toString(16).padStart(6, "0")}`;
    ctx.font = "900 432px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineWidth = 24;
    ctx.strokeStyle = "rgba(3, 8, 16, .86)";
    ctx.strokeText(letter, 256, 264);
    ctx.fillStyle = color;
    ctx.shadowColor = color;
    ctx.shadowBlur = 5;
    ctx.fillText(letter, 256, 264);
    const labelTexture = new THREE.CanvasTexture(labelCanvas);
    labelTexture.colorSpace = THREE.SRGBColorSpace;
    const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: labelTexture, transparent: true, depthTest: false }));
    label.scale.set(0.88, 0.88, 1);
    label.position.set(0, 2.35, 0);
    label.renderOrder = 20;
    label.frustumCulled = false;
    group.add(label);
    arena.add(group);
    return {
      group, shadow, target: new THREE.Vector3(), correction: new THREE.Vector3(),
      prediction: null, predictedFallAt: 0, serverRespawning: Boolean(player.respawning),
      yaw: 0, player, slot: player.slot, receivedAt: performance.now()
    };
  }

  function randomRange(a, b) { return a + Math.random() * (b - a); }
  function resize() {
    if (!renderer || !canvas.isConnected) return;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    renderer.setSize(rect.width, rect.height, false);
    const aspect = rect.width / rect.height;
    const halfHeight = 39;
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
  function predictJump() {
    const model = models.get(ownId);
    if (model?.player.grounded && !model.player.invulnerable) {
      model.jumpPredictionAt = performance.now();
      if (model.prediction) {
        model.prediction.vy = 11.5;
        model.prediction.grounded = false;
      }
    }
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
    current.addEventListener("open", () => { reconnectDelay = 600; setStatus("CONNECTED"); sendPing(); });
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
      } else if (data.type === "pong") {
        const receivedAt = performance.now();
        const sentAt = Number(data.clientTime);
        const rtt = Math.max(0, receivedAt - (Number.isFinite(sentAt) ? sentAt : receivedAt));
        if (Number.isFinite(Number(data.serverTime)) && Number.isFinite(sentAt)) {
          serverClockOffset = Number(data.serverTime) - (sentAt + receivedAt) * 0.5;
        }
        if (pingLabel) pingLabel.textContent = `PING ${Math.round(rtt)} MS`;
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

  function sendPing() {
    if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ type: "ping", clientTime: performance.now() }));
  }
  pingTimer = window.setInterval(sendPing, 2000);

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
      const receivedAt = performance.now();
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
      const previousRespawning = model.serverRespawning;
      model.player = player;
      model.receivedAt = receivedAt;
      if (player.id === ownId) {
        const snapshotAge = serverClockOffset === null || !Number.isFinite(Number(latest.serverTime))
          ? 0
          : Math.max(0, Math.min(0.18, (receivedAt + serverClockOffset - Number(latest.serverTime)) / 1000));
        const aligned = predictionFrom(player);
        if (!player.respawning) advancePrediction(aligned, player.input || {}, snapshotAge, receivedAt);

        if (player.grounded && model.jumpPredictionAt) {
          const jumpAge = (receivedAt - model.jumpPredictionAt) / 1000;
          const jumpY = 11.5 * jumpAge - 9.5 * jumpAge * jumpAge;
          if (jumpY > 0) {
            aligned.y = jumpY;
            aligned.vy = 11.5 - 19 * jumpAge;
            aligned.grounded = false;
          } else if (jumpAge > 1.3) model.jumpPredictionAt = 0;
        } else if (!player.grounded) model.jumpPredictionAt = 0;

        const localFallPending = model.prediction?.respawning && !previousRespawning
          && !player.respawning && receivedAt - (model.predictedFallAt || 0) < 350;
        const justRespawned = previousRespawning && !player.respawning;
        if (!model.prediction || player.respawning || justRespawned) {
          model.prediction = aligned;
          model.correction.set(0, 0, 0);
        } else if (!localFallPending) {
          model.correction.set(
            model.prediction.x + model.correction.x - aligned.x,
            model.prediction.y + model.correction.y - aligned.y,
            model.prediction.z + model.correction.z - aligned.z
          );
          model.prediction = aligned;
        }
        model.serverRespawning = Boolean(player.respawning);
        if (model.prediction?.respawning) model.predictedFallAt ||= model.prediction.predictedFallAt || receivedAt;
        else model.predictedFallAt = 0;
      } else {
        model.target.set(player.x, Math.max(-2, player.y), player.z);
      }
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
      let velocityX = player.vx || 0;
      let velocityZ = player.vz || 0;
      let targetX = player.x;
      let targetZ = player.z;
      let targetY = player.y;
      if (id === ownId) {
        if (model.prediction) {
          advancePrediction(model.prediction, held, dt, time);
          if (model.prediction.respawning) model.predictedFallAt ||= time;
          model.correction.multiplyScalar(Math.exp(-12 * dt));
          targetX = model.prediction.x + model.correction.x;
          targetY = model.prediction.y + model.correction.y;
          targetZ = model.prediction.z + model.correction.z;
          velocityX = model.prediction.vx;
          velocityZ = model.prediction.vz;
        }
      } else {
        const age = Math.min(0.12, Math.max(0, (time - model.receivedAt) / 1000));
        targetX = player.x + velocityX * age;
        targetZ = player.z + velocityZ * age;
        targetY = player.grounded ? player.y : Math.max(0, player.y + (player.vy || 0) * age - 9.5 * age * age);
      }
      model.target.set(targetX, Math.max(-2, targetY), targetZ);
      if (id === ownId) model.group.position.copy(model.target);
      else model.group.position.lerp(model.target, 1 - Math.exp(-24 * dt));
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
    resizeObserver?.disconnect();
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
