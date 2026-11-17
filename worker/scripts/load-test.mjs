import { WebSocket } from "ws";

const args = new Map();
for (let index = 2; index < process.argv.length; index += 2) args.set(process.argv[index], process.argv[index + 1]);
const base = (args.get("--base-url") || "http://127.0.0.1:8787").replace(/\/$/, "");
const count = Math.max(2, Math.min(100, Number(args.get("--users") || 100)));
const origin = "http://127.0.0.1:4173";

function assert(condition, message) { if (!condition) throw new Error(message); }
function wait(ms) { return new Promise((resolve) => setTimeout(resolve, ms)); }

class Client {
  constructor(index) { this.index = index; this.cookie = ""; this.socket = null; this.sockets = []; this.messages = []; this.waiters = []; }
  async request(path, options = {}) {
    const headers = new Headers({ Origin: origin });
    if (this.cookie) headers.set("Cookie", this.cookie);
    let body;
    if (options.body !== undefined) { headers.set("Content-Type", "application/json"); body = JSON.stringify(options.body); }
    const response = await fetch(`${base}${path}`, { method: options.method || "GET", headers, body });
    const setCookies = response.headers.getSetCookie?.() || [];
    for (const setCookie of setCookies) {
      const pair = setCookie.split(";")[0];
      const sep = pair.indexOf("=");
      if (sep > 0) {
        const key = pair.slice(0, sep);
        const values = new Map(this.cookie.split(/;\s*/).filter(Boolean).map((item) => [item.split("=")[0], item.slice(item.indexOf("=") + 1)]));
        values.set(key, pair.slice(sep + 1));
        this.cookie = [...values].map(([name, value]) => `${name}=${value}`).join("; ");
      }
    }
    const contentType = response.headers.get("content-type") || "";
    const data = contentType.includes("json") ? await response.json() : await response.text();
    if (!response.ok) throw new Error(`${path} returned ${response.status}: ${data?.error || data?.message || data}`);
    return data;
  }
  async connect(roomId) {
    const wsBase = base.replace(/^http/, "ws");
    this.socket = new WebSocket(`${wsBase}/api/rooms/${encodeURIComponent(roomId)}/ws`, { headers: { Cookie: this.cookie, Origin: origin } });
    this.sockets.push(this.socket);
    this.socket.on("message", (payload) => {
      let message; try { message = JSON.parse(payload.toString()); } catch { return; }
      this.messages.push(message);
      for (const waiter of [...this.waiters]) if (waiter.predicate(message)) { this.waiters.splice(this.waiters.indexOf(waiter), 1); waiter.resolve(message); }
    });
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`WebSocket open timeout for client ${this.index}`)), 20_000);
      this.socket.once("open", () => { clearTimeout(timer); resolve(); });
      this.socket.once("error", (error) => { clearTimeout(timer); reject(error); });
    });
    return this.waitFor((message) => message.type === "system:ready", 10_000);
  }
  waitFor(predicate, timeoutMs = 5000) {
    const existing = this.messages.find(predicate);
    if (existing) return Promise.resolve(existing);
    return new Promise((resolve, reject) => {
      const waiter = { predicate, resolve, reject };
      this.waiters.push(waiter);
      const timer = setTimeout(() => { const index = this.waiters.indexOf(waiter); if (index >= 0) this.waiters.splice(index, 1); reject(new Error(`Message timeout for client ${this.index}`)); }, timeoutMs);
      const originalResolve = waiter.resolve;
      waiter.resolve = (message) => { clearTimeout(timer); originalResolve(message); };
    });
  }
  send(value) { this.socket.send(JSON.stringify(value)); }
  close() { for (const socket of this.sockets) if (socket.readyState < WebSocket.CLOSING) socket.close(); }
}

async function main() {
  const health = await fetch(`${base}/api/health`);
  assert(health.ok, "TEST Worker API is unavailable. Start `npm run dev` first.");
  const clients = Array.from({ length: count }, (_, index) => new Client(index));
  const creationStarted = Date.now();
  await Promise.all(clients.map((client) => client.request("/api/auth/sign-in/anonymous", { method: "POST", body: {} })));
  const identities = await Promise.all(clients.map((client) => client.request("/api/me")));
  assert(new Set(identities.map((item) => item.user.id)).size === count, "Guest IDs are not unique.");
  const checkRefresh = await clients[0].request("/api/me");
  assert(checkRefresh.user.id === identities[0].user.id, "Guest session did not survive a refresh request.");
  console.log(`PASS ${count} Guest sessions persisted (${Date.now() - creationStarted} ms).`);

  const roomsData = await clients[0].request("/api/rooms?kind=chat");
  const roomIds = roomsData.rooms.slice(0, 10).map((room) => room.id);
  assert(roomIds.length >= 10, `Expected 10 seeded chat rooms; got ${roomIds.length}.`);
  await Promise.all(clients.map((client, index) => client.request(`/api/rooms/${encodeURIComponent(roomIds[Math.floor(index / 10) % 10])}/join`, { method: "POST", body: {} })));
  await Promise.all(clients.map((client, index) => client.connect(roomIds[Math.floor(index / 10) % 10])));
  const readyRooms = await clients[0].request("/api/rooms?kind=chat");
  assert(readyRooms.rooms.length >= 10, "Room list request failed.");
  console.log(`PASS ${count} simultaneous WebSockets across 10 isolated rooms.`);

  const peer = clients[1];
  const isolated = clients[10];
  const marker = `load-chat-${crypto.randomUUID()}`;
  const received = peer.waitFor((message) => message.type === "chat:message" && message.message?.body === marker, 10_000);
  clients[0].send({ type: "chat:send", body: marker });
  await received;
  await wait(250);
  assert(!isolated.messages.some((message) => message.type === "chat:message" && message.message?.body === marker), "A chat message escaped its room.");
  console.log("PASS same-room realtime chat and cross-room isolation.");

  const moderatedRoom = await clients[0].request("/api/rooms", { method: "POST", body: { name: `Moderation Load ${crypto.randomUUID().slice(0, 8)}`, kind: "chat" } });
  const moderatedRoomId = moderatedRoom.room.id;
  await clients[1].request(`/api/rooms/${encodeURIComponent(moderatedRoomId)}/join`, { method: "POST", body: {} });
  await clients[0].connect(moderatedRoomId);
  await clients[1].connect(moderatedRoomId);
  await clients[0].request(`/api/rooms/${encodeURIComponent(moderatedRoomId)}/moderation`, { method: "POST", body: { userId: identities[1].user.id, action: "mute", minutes: 10 } });
  const muteNotice = clients[1].waitFor((message) => message.type === "error" && /muted/i.test(message.message), 5000);
  clients[1].send({ type: "chat:send", body: "This message must be blocked while muted." });
  await muteNotice;
  console.log("PASS room owner mute is server enforced.");

  await clients[0].request("/api/rooms/social-space/join", { method: "POST", body: {} });
  await clients[1].request("/api/rooms/social-space/join", { method: "POST", body: {} });
  const spaceReady = await clients[0].connect("social-space");
  await clients[1].connect("social-space");
  const moved = clients[1].waitFor((message) => message.type === "player:moved" && message.player?.userId === identities[0].user.id, 5000);
  clients[0].send({ type: "player:move", x: 400, y: 350 });
  await moved;
  console.log(`PASS two-player shared 2D space (${spaceReady.player.nickname}).`);

  await clients[2].request("/api/voice/rooms/voice-lounge/join", { method: "POST", body: {} });
  await clients[3].request("/api/voice/rooms/voice-lounge/join", { method: "POST", body: {} });
  await clients[2].connect("voice-lounge");
  const voicePresence = clients[2].waitFor((message) => message.type === "presence:update" && new Set((message.users || []).map((user) => user.userId)).size >= 2, 5000);
  await clients[3].connect("voice-lounge");
  await voicePresence;
  const voiceState = await clients[2].request("/api/voice/rooms/voice-lounge");
  assert(voiceState.joined && voiceState.participantCount >= 2, "Voice presence did not report both participants.");
  const mediaStatus = await clients[2].request("/api/media/provider");
  assert(!mediaStatus.configured && mediaStatus.video === false && mediaStatus.voice === false, "Unconfigured media was reported as available.");
  console.log("PASS voice room presence sync; media remains clearly unconfigured.");

  const gameRoom = await clients[0].request("/api/rooms", { method: "POST", body: { name: `Coin Hunt Load ${crypto.randomUUID().slice(0, 8)}`, kind: "game", gameKey: "goho-coin-hunt" } });
  const gameRoomId = gameRoom.room.id;
  await clients[0].request(`/api/rooms/${encodeURIComponent(gameRoomId)}/join`, { method: "POST", body: {} });
  const gameReady = await clients[0].connect(gameRoomId);
  const statePromise = clients[0].waitFor((message) => message.type === "game:state" && message.state?.active, 5000);
  clients[0].send({ type: "game:start" });
  const gameStateMessage = await statePromise;
  let x = gameReady.player.x;
  let y = gameReady.player.y;
  const remaining = [...gameStateMessage.state.coins];
  const finishedPromise = clients[0].waitFor((message) => message.type === "game:finished", 60_000);
  while (remaining.length) {
    remaining.sort((left, right) => Math.hypot(left.x - x, left.y - y) - Math.hypot(right.x - x, right.y - y));
    const target = remaining[0];
    const distance = Math.hypot(target.x - x, target.y - y);
    const steps = Math.max(1, Math.ceil(distance / 130));
    for (let step = 1; step <= steps; step++) {
      x += (target.x - x) / (steps - step + 1);
      y += (target.y - y) / (steps - step + 1);
      clients[0].send({ type: "player:move", x, y });
      await wait(250);
    }
    const coinPromise = clients[0].waitFor((message) => message.type === "game:coin" && remaining.some((coin) => coin.id === message.coinId), 5000);
    clients[0].send({ type: "game:collect" });
    const coinResult = await coinPromise;
    const found = remaining.findIndex((coin) => coin.id === coinResult.coinId);
    assert(found >= 0, "Coin Hunt returned an unknown coin event.");
    remaining.splice(found, 1);
  }
  const finished = await finishedPromise;
  assert(finished.scores?.some((item) => item.user_id === identities[0].user.id && Number(item.score) === 30), "Coin Hunt did not finalize and save the 30-point score.");
  const history = await clients[0].request("/api/games/history");
  assert(history.records.some((record) => record.game_key === "goho-coin-hunt" && Number(record.score) === 30), "Completed Coin Hunt score was not saved in D1 history.");
  console.log(`PASS Coin Hunt full round, saved 30-point history (${gameReady.player.nickname}).`);

  for (const client of clients) client.close();
  await wait(500);
  console.log(`LOAD TEST COMPLETE · ${count} concurrent sessions · ${roomIds.length} separate chat rooms.`);
}

main().catch((error) => {
  console.error(`LOAD TEST FAILED: ${error.stack || error}`);
  process.exitCode = 1;
});
