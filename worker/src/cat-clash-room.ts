import type { InfraEnv } from "./infra-env";

const MAX_PLAYERS = 10;
const PLATFORM_RADIUS = 32;
const PLAYER_RADIUS = 0.58;
const TICK_MS = 1000 / 30;
const RESUME_MS = 20_000;
const allowedOrigins = new Set([
  "https://goho.party",
  "https://www.goho.party",
  "https://goho-university.pages.dev",
  "https://cat-clash-prototype.goho-university.pages.dev",
  "https://codex-game-cat-clash-latest.goho-university.pages.dev",
  "http://localhost:4173",
  "http://127.0.0.1:4173"
]);

type InputState = { up: boolean; down: boolean; left: boolean; right: boolean };
type Player = {
  id: string;
  token: string;
  nickname: string;
  slot: number | null;
  status: "active" | "queued" | "reserved";
  x: number; z: number; y: number;
  vx: number; vz: number; vy: number;
  runDistance: number;
  headingX: number; headingZ: number;
  input: InputState;
  inputPulse?: InputState;
  lastSimulationInput?: InputState;
  jumpQueued: boolean;
  grounded: boolean;
  knockouts: number;
  falls: number;
  hitBy: string | null;
  lastHitAt: number;
  respawnAt: number;
  invulnerableUntil: number;
  disconnectedAt: number;
};
type SocketAttachment = { playerId: string; token: string; inputWindowStart?: number; inputCount?: number };
type StoredGame = { players: Player[]; queue: string[]; serial: number };
export type CollisionBody = Pick<Player, "id" | "x" | "z" | "y" | "vx" | "vz" | "vy" | "grounded" | "runDistance" | "hitBy" | "lastHitAt" | "invulnerableUntil">;
export type FallVictim = { id: string; falls: number; hitBy: string | null; lastHitAt: number };
export type KnockoutRecord = { id: string; knockouts: number };

const emptyInput = (): InputState => ({ up: false, down: false, left: false, right: false });
const clamp = (value: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, value));
const randomBetween = (lo: number, hi: number) => lo + Math.random() * (hi - lo);

export function accelerationForRunDistance(distance: number) {
  return 5 + 10 * clamp(distance / 26, 0, 1);
}

export function resolveCatCollision(a: CollisionBody, b: CollisionBody, now: number) {
  if (now < a.invulnerableUntil || now < b.invulnerableUntil || Math.abs(a.y - b.y) > 1.25) return 0;
  let dx = b.x - a.x; let dz = b.z - a.z;
  let distance = Math.hypot(dx, dz);
  const minimum = PLAYER_RADIUS * 2;
  if (distance >= minimum) return 0;
  if (distance < 0.0001) { dx = 1; dz = 0; distance = 1; }
  const nx = dx / distance; const nz = dz / distance;
  const overlap = minimum - distance;
  a.x -= nx * overlap * 0.5; a.z -= nz * overlap * 0.5;
  b.x += nx * overlap * 0.5; b.z += nz * overlap * 0.5;
  const relative = (b.vx - a.vx) * nx + (b.vz - a.vz) * nz;
  if (relative >= 0) return 0;
  const impulse = -(1 + 0.62) * relative / 2;
  a.vx -= impulse * nx; a.vz -= impulse * nz;
  b.vx += impulse * nx; b.vz += impulse * nz;
  const impact = -relative;
  if (impact > 2.1) {
    const lift = Math.min(3.4, impact * 0.25);
    a.vy = Math.max(a.vy, lift * 0.7);
    b.vy = Math.max(b.vy, lift);
    a.grounded = b.grounded = false;
    a.hitBy = b.id; b.hitBy = a.id;
    a.lastHitAt = b.lastHitAt = now;
    if (impact > 3.4) { a.runDistance *= 0.35; b.runDistance *= 0.35; }
  }
  return impact;
}

export function recordCatFall(victim: FallVictim, players: Iterable<KnockoutRecord>, now: number) {
  victim.falls++;
  if (now - victim.lastHitAt > 4_000 || !victim.hitBy || victim.hitBy === victim.id) return null;
  const hitter = [...players].find((player) => player.id === victim.hitBy);
  if (!hitter) return null;
  hitter.knockouts++;
  return hitter.id;
}

export class CatClashRoom {
  private players = new Map<string, Player>();
  private queue: string[] = [];
  private serial = 0;
  private loaded: Promise<void>;
  private tickTimer: ReturnType<typeof setTimeout> | null = null;
  private lastTickAt = 0;
  private lastSavedAt = 0;

  constructor(private readonly ctx: DurableObjectState, private readonly env: InfraEnv) {
    this.loaded = this.restore();
  }

  async fetch(request: Request): Promise<Response> {
    await this.loaded;
    // A Durable Object can keep in-memory player records across a Worker deploy.
    // Migrate records created before player slots were introduced before reusing them.
    this.assignRestoredSlots();
    const url = new URL(request.url);
    if (url.pathname !== "/api/games/cat-clash/ws") return new Response("Not found", { status: 404 });
    if (this.env.GOHO_ENV !== "TEST") return new Response("Not found", { status: 404 });
    const origin = request.headers.get("Origin");
    if (!origin || !allowedOrigins.has(origin)) return new Response("Origin not allowed", { status: 403 });
    if (request.method !== "GET" || request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
      return new Response("WebSocket upgrade required", { status: 426 });
    }

    const token = url.searchParams.get("resume");
    if (!token || !/^[a-f0-9-]{32,64}$/i.test(token)) return new Response("Invalid game session", { status: 400 });
    let player = [...this.players.values()].find((item) => item.token === token);
    if (player && player.status !== "reserved") {
      const alreadyConnected = this.ctx.getWebSockets().some((socket) => {
        const attachment = socket.deserializeAttachment() as SocketAttachment | null;
        return attachment?.playerId === player?.id;
      });
      if (alreadyConnected) return new Response("Game session is already connected", { status: 409 });
    }

    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];
    if (player && player.status === "reserved" && Date.now() - player.disconnectedAt > RESUME_MS) {
      this.removePlayer(player.id);
      player = undefined;
    }
    if (!player) {
      player = this.createPlayer(token);
    } else {
      player.input = emptyInput();
      player.inputPulse = emptyInput();
      player.lastSimulationInput = emptyInput();
      player.jumpQueued = false;
      player.disconnectedAt = 0;
      if (player.status === "reserved") player.status = "active";
    }

    server.serializeAttachment({ playerId: player.id, token } satisfies SocketAttachment);
    this.ctx.acceptWebSocket(server);
    this.promoteQueue();
    this.startSimulation();
    this.send(server, {
      type: "ready",
      playerId: player.id,
      nickname: player.nickname,
      slot: player.slot,
      status: player.status,
      queuePosition: player.status === "queued" ? this.queue.indexOf(player.id) + 1 : 0,
      playerLimit: MAX_PLAYERS
    });
    this.broadcastState();
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(socket: WebSocket, message: string | ArrayBuffer) {
    await this.loaded;
    const attachment = socket.deserializeAttachment() as SocketAttachment | null;
    const player = attachment && this.players.get(attachment.playerId);
    if (!player) return this.sendError(socket, "Game session expired. Rejoin the arena.");

    try {
      const raw = typeof message === "string" ? message : new TextDecoder().decode(message);
      if (raw.length > 512) return this.sendError(socket, "Input message too large.");
      const data = JSON.parse(raw) as { type?: string; input?: Partial<InputState>; jump?: unknown; clientTime?: number };
      if (data.type === "ping") {
        this.send(socket, { type: "pong", clientTime: data.clientTime, serverTime: Date.now() });
        return;
      }
      if (data.type === "leave") {
        this.removePlayer(player.id);
        try { socket.close(1000, "left game"); } catch { /* already closed */ }
        this.broadcastState();
        return;
      }
      if (data.type !== "input" || player.status !== "active") return;

      const now = Date.now();
      if (!attachment.inputWindowStart || now - attachment.inputWindowStart >= 1_000) {
        attachment.inputWindowStart = now;
        attachment.inputCount = 0;
      }
      if ((attachment.inputCount ?? 0) >= 60) return this.sendError(socket, "Input rate limit exceeded.");
      attachment.inputCount = (attachment.inputCount ?? 0) + 1;
      socket.serializeAttachment(attachment);
      const input = data.input || {};
      const nextInput: InputState = {
        up: input.up === true,
        down: input.down === true,
        left: input.left === true,
        right: input.right === true
      };
      const inputPulse = player.inputPulse ||= emptyInput();
      for (const key of ["up", "down", "left", "right"] as const) {
        if (nextInput[key] && !player.input[key]) inputPulse[key] = true;
      }
      player.input = nextInput;
      if (data.jump === true && player.grounded && now >= player.invulnerableUntil) player.jumpQueued = true;
    } catch {
      this.sendError(socket, "Invalid input.");
    }
  }

  async webSocketClose(socket: WebSocket) {
    await this.loaded;
    this.disconnect(socket);
  }

  async webSocketError(socket: WebSocket) {
    await this.loaded;
    this.disconnect(socket);
  }

  async alarm() {
    await this.loaded;
    const now = Date.now();
    for (const player of this.players.values()) {
      if (player.status === "reserved" && now - player.disconnectedAt >= RESUME_MS) this.removePlayer(player.id);
    }
    this.promoteQueue();
    this.startSimulation();
    this.broadcastState();
    await this.save();
    await this.scheduleReservationAlarm();
  }

  private async restore() {
    const stored = await this.ctx.storage.get<StoredGame>("cat-clash-state");
    if (stored) {
      this.players = new Map(stored.players.map((player) => [player.id, player]));
      this.queue = stored.queue.filter((id) => this.players.get(id)?.status === "queued");
      this.serial = stored.serial;
    }
    const connected = new Set<string>();
    for (const socket of this.ctx.getWebSockets()) {
      const attachment = socket.deserializeAttachment() as SocketAttachment | null;
      if (attachment) connected.add(attachment.playerId);
    }
    const now = Date.now();
    for (const player of this.players.values()) {
      player.inputPulse ||= emptyInput();
      player.lastSimulationInput ||= emptyInput();
      if (connected.has(player.id)) {
        player.status = this.queue.includes(player.id) ? "queued" : "active";
        player.disconnectedAt = 0;
      } else if (player.status === "active") {
        player.status = "reserved";
        player.disconnectedAt ||= now;
        player.input = emptyInput();
        player.inputPulse = emptyInput();
        player.lastSimulationInput = emptyInput();
      }
    }
    this.assignRestoredSlots();
    await this.scheduleReservationAlarm();
    if (this.ctx.getWebSockets().length) this.startSimulation();
  }

  private createPlayer(token: string): Player {
    const id = crypto.randomUUID();
    const nickname = `Cat-${String(++this.serial).padStart(3, "0")}`;
    const slot = this.availableSlot();
    const player: Player = {
      id, token, nickname, slot,
      status: slot === null ? "queued" : "active",
      x: 0, z: 0, y: 0, vx: 0, vz: 0, vy: 0, runDistance: 0,
      headingX: 0, headingZ: 1, input: emptyInput(), inputPulse: emptyInput(), lastSimulationInput: emptyInput(), jumpQueued: false, grounded: true,
      knockouts: 0, falls: 0, hitBy: null, lastHitAt: 0, respawnAt: 0, invulnerableUntil: Date.now() + 2500,
      disconnectedAt: 0
    };
    this.players.set(id, player);
    if (player.status === "queued") this.queue.push(id);
    else this.spawn(player);
    return player;
  }

  private availableSlot() {
    const occupied = new Set([...this.players.values()]
      .filter((player) => player.status === "active" || player.status === "reserved")
      .map((player) => player.slot)
      .filter((slot): slot is number => Number.isInteger(slot) && slot! >= 0 && slot! < MAX_PLAYERS));
    for (let slot = 0; slot < MAX_PLAYERS; slot++) if (!occupied.has(slot)) return slot;
    return null;
  }

  private assignRestoredSlots() {
    const occupied = new Set<number>();
    const queued = new Set(this.queue);
    for (const player of this.players.values()) {
      if (player.status === "queued") {
        player.slot = null;
        continue;
      }
      if (Number.isInteger(player.slot) && player.slot! >= 0 && player.slot! < MAX_PLAYERS && !occupied.has(player.slot!)) {
        occupied.add(player.slot!);
        continue;
      }
      let slot = 0;
      while (slot < MAX_PLAYERS && occupied.has(slot)) slot++;
      if (slot === MAX_PLAYERS) {
        player.slot = null;
        player.status = "queued";
        if (!queued.has(player.id)) { this.queue.push(player.id); queued.add(player.id); }
      } else {
        player.slot = slot;
        occupied.add(slot);
      }
    }
  }

  private spawn(player: Player) {
    const angle = Math.random() * Math.PI * 2;
    const radius = randomBetween(0, 15.5);
    player.x = Math.cos(angle) * radius;
    player.z = Math.sin(angle) * radius;
    player.y = player.vy = player.vx = player.vz = 0;
    player.runDistance = 0;
    player.inputPulse = emptyInput();
    player.lastSimulationInput = emptyInput();
    player.hitBy = null;
    player.lastHitAt = 0;
    player.respawnAt = 0;
    player.grounded = true;
    player.invulnerableUntil = Date.now() + 2500;
  }

  private disconnect(socket: WebSocket) {
    const attachment = socket.deserializeAttachment() as SocketAttachment | null;
    const player = attachment && this.players.get(attachment.playerId);
    if (!player) return;
    const stillConnected = this.ctx.getWebSockets().some((candidate) => candidate !== socket && (() => {
      const value = candidate.deserializeAttachment() as SocketAttachment | null;
      return value?.playerId === player.id;
    })());
    if (stillConnected) return;
    if (player.status === "queued") {
      this.queue = this.queue.filter((id) => id !== player.id);
      this.players.delete(player.id);
    } else {
      player.status = "reserved";
      player.disconnectedAt = Date.now();
      player.input = emptyInput();
      player.inputPulse = emptyInput();
      player.lastSimulationInput = emptyInput();
      player.jumpQueued = false;
    }
    this.promoteQueue();
    this.broadcastState();
    void this.save();
    void this.scheduleReservationAlarm();
    if (this.activeCount() === 0) this.stopSimulation();
  }

  private removePlayer(id: string) {
    this.players.delete(id);
    this.queue = this.queue.filter((item) => item !== id);
  }

  private activeCount() {
    return [...this.players.values()].filter((player) => player.status === "active").length;
  }

  private slotCount() {
    return [...this.players.values()].filter((player) => player.status === "active" || player.status === "reserved").length;
  }

  private promoteQueue() {
    while (this.slotCount() < MAX_PLAYERS && this.queue.length) {
      const id = this.queue.shift()!;
      const player = this.players.get(id);
      if (!player || player.status !== "queued") continue;
      const slot = this.availableSlot();
      if (slot === null) { this.queue.unshift(id); break; }
      player.slot = slot;
      player.status = "active";
      this.spawn(player);
    }
  }

  private startSimulation() {
    if (this.tickTimer || this.activeCount() === 0) return;
    this.lastTickAt = Date.now();
    this.tickTimer = setTimeout(() => this.tick(), TICK_MS);
  }

  private stopSimulation() {
    if (this.tickTimer) clearTimeout(this.tickTimer);
    this.tickTimer = null;
  }

  private tick() {
    this.tickTimer = null;
    const now = Date.now();
    const dt = clamp((now - this.lastTickAt) / 1000, 0.001, 0.06);
    this.lastTickAt = now;
    this.simulate(dt, now);
    this.broadcastState();
    if (now - this.lastSavedAt >= 500) {
      this.lastSavedAt = now;
      void this.save();
    }
    if (this.activeCount() > 0) this.tickTimer = setTimeout(() => this.tick(), TICK_MS);
    else void this.scheduleReservationAlarm();
  }

  private simulate(dt: number, now: number) {
    const active = [...this.players.values()].filter((player) => player.status === "active");
    for (const player of active) {
      if (player.respawnAt && now >= player.respawnAt) this.spawn(player);
      if (player.respawnAt) {
        player.lastSimulationInput = emptyInput();
        continue;
      }

      if (player.jumpQueued && player.grounded && now >= player.invulnerableUntil) {
        player.vy = 11.5;
        player.grounded = false;
      }
      player.jumpQueued = false;

      const inputPulse = player.inputPulse || emptyInput();
      const movementInput: InputState = {
        up: player.input.up || inputPulse.up,
        down: player.input.down || inputPulse.down,
        left: player.input.left || inputPulse.left,
        right: player.input.right || inputPulse.right
      };
      player.inputPulse = emptyInput();
      player.lastSimulationInput = movementInput;
      let dx = Number(movementInput.right) - Number(movementInput.left);
      let dz = Number(movementInput.down) - Number(movementInput.up);
      const magnitude = Math.hypot(dx, dz);
      if (magnitude > 0) { dx /= magnitude; dz /= magnitude; }
      if (magnitude > 0) {
        if (dx * player.headingX + dz * player.headingZ < -0.25) player.runDistance *= 0.25;
        player.headingX = dx; player.headingZ = dz;
        const acceleration = accelerationForRunDistance(player.runDistance);
        player.vx += dx * acceleration * dt;
        player.vz += dz * acceleration * dt;
        player.runDistance = Math.min(36, player.runDistance + Math.hypot(player.vx, player.vz) * dt);
      } else {
        player.runDistance = Math.max(0, player.runDistance - 8 * dt);
        player.vx *= Math.exp(-2.7 * dt);
        player.vz *= Math.exp(-2.7 * dt);
      }
      const speed = Math.hypot(player.vx, player.vz);
      if (speed > 9.5) { player.vx *= 9.5 / speed; player.vz *= 9.5 / speed; }
      if (!player.grounded) {
        player.vy -= 19 * dt;
        player.y += player.vy * dt;
        if (player.y <= 0 && player.vy < 0) { player.y = 0; player.vy = 0; player.grounded = true; }
      }
      player.x += player.vx * dt;
      player.z += player.vz * dt;
      if (Math.hypot(player.x, player.z) > PLATFORM_RADIUS + 0.5 || player.y < -5) this.fall(player, now);
    }

    for (let i = 0; i < active.length; i++) {
      const a = active[i];
      if (a.respawnAt) continue;
      for (let j = i + 1; j < active.length; j++) {
        const b = active[j];
        if (b.respawnAt) continue;
        resolveCatCollision(a, b, now);
      }
    }
  }

  private fall(player: Player, now: number) {
    if (player.respawnAt) return;
    recordCatFall(player, this.players.values(), now);
    player.input = emptyInput();
    player.inputPulse = emptyInput();
    player.lastSimulationInput = emptyInput();
    player.vx = player.vz = 0;
    player.respawnAt = now + 1300;
    player.y = Math.min(player.y, -0.2);
    player.runDistance = 0;
  }

  private snapshot() {
    const connectedIds = new Set(this.ctx.getWebSockets().map((socket) => {
      const attachment = socket.deserializeAttachment() as SocketAttachment | null;
      return attachment?.playerId;
    }));
    const players = [...this.players.values()].filter((player) => player.status !== "reserved").map((player) => ({
      id: player.id, nickname: player.nickname, slot: player.slot, status: player.status,
      x: player.x, z: player.z, y: player.y, vx: player.vx, vz: player.vz, vy: player.vy,
      headingX: player.headingX, headingZ: player.headingZ,
      grounded: player.grounded, runDistance: player.runDistance, knockouts: player.knockouts, falls: player.falls,
      input: player.lastSimulationInput || emptyInput(),
      invulnerable: Date.now() < player.invulnerableUntil, respawning: player.respawnAt > 0,
      connected: connectedIds.has(player.id)
    }));
    const queued = this.queue.map((id) => this.players.get(id)).filter((p): p is Player => Boolean(p)).map((player, index) => ({ id: player.id, nickname: player.nickname, position: index + 1 }));
    return { players, queued, activeCount: this.slotCount(), playerLimit: MAX_PLAYERS, serverTime: Date.now() };
  }

  private broadcastState() {
    const payload = JSON.stringify({ type: "state", ...this.snapshot() });
    for (const socket of this.ctx.getWebSockets()) {
      try { socket.send(payload); } catch { /* closed socket */ }
    }
  }

  private send(socket: WebSocket, payload: unknown) {
    try { socket.send(JSON.stringify(payload)); } catch { /* closed socket */ }
  }

  private sendError(socket: WebSocket, message: string) {
    this.send(socket, { type: "error", message });
  }

  private async save() {
    const stored: StoredGame = { players: [...this.players.values()], queue: this.queue, serial: this.serial };
    await this.ctx.storage.put("cat-clash-state", stored);
  }

  private async scheduleReservationAlarm() {
    const deadlines = [...this.players.values()]
      .filter((player) => player.status === "reserved")
      .map((player) => player.disconnectedAt + RESUME_MS);
    if (deadlines.length) await this.ctx.storage.setAlarm(Math.min(...deadlines));
    else await this.ctx.storage.deleteAlarm();
  }
}
