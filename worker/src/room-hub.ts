import type { Env, RoomAttachment, SessionUser } from "./env";
import { authFor } from "./auth";
import { ensureProfile, nowIso, rateLimit, requestKey } from "./http";

interface Coin { id: string; x: number; y: number; }
interface GameState { active: boolean; sessionId: string | null; startedAt: string | null; coins: Coin[]; }
interface PlayerView { userId: string; nickname: string; avatarKey: string | null; x: number; y: number; score?: number; }

const defaultGame: GameState = { active: false, sessionId: null, startedAt: null, coins: [] };

export class RoomHub {
  constructor(private readonly ctx: DurableObjectState, private readonly env: Env) {}

  async fetch(request: Request): Promise<Response> {
    if (request.headers.get("X-GOHO-Internal") !== this.env.BETTER_AUTH_SECRET) return new Response("Forbidden", { status: 403 });
    if (new URL(request.url).pathname === "/presence") {
      const users = this.players();
      return Response.json({ onlineCount: new Set(users.map((user) => user.userId)).size, users });
    }
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") return new Response("WebSocket required", { status: 426 });
    const roomId = request.headers.get("X-GOHO-Room") || "";
    const mode = request.headers.get("X-GOHO-Mode") as RoomAttachment["mode"];
    if (!roomId || !["chat", "space", "game", "voice"].includes(mode)) return new Response("Invalid room", { status: 400 });
    const user = await authFor(this.env).api.getSession({ headers: request.headers });
    if (!user?.user) return new Response("Unauthorized", { status: 401 });
    const member = await this.env.DB.prepare(`SELECT m.muted_until,m.banned_at,p.nickname,p.avatar_key,p.status
      FROM room_members m JOIN user_profiles p ON p.user_id=m.user_id WHERE m.room_id=? AND m.user_id=?`)
      .bind(roomId, user.user.id).first<{ muted_until: string | null; banned_at: string | null; nickname: string; avatar_key: string | null; status: string }>();
    if (!member || member.banned_at || member.status === "banned") return new Response("Room access denied", { status: 403 });
    const room = await this.env.DB.prepare("SELECT kind FROM rooms WHERE id=?").bind(roomId).first<{ kind: string }>();
    if (!room || room.kind !== mode) return new Response("Room type mismatch", { status: 409 });

    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];
    const attachment: RoomAttachment = {
      userId: user.user.id,
      nickname: member.nickname || (user.user as SessionUser).name || "Guest",
      avatarKey: member.avatar_key,
      roomId,
      mode,
      x: 500 + Math.random() * 80 - 40,
      y: 325 + Math.random() * 80 - 40,
      lastMoveAt: 0
    };
    server.serializeAttachment(attachment);
    this.ctx.acceptWebSocket(server);
    server.send(JSON.stringify({ type: "system:ready", roomId, mode, player: this.toView(attachment) }));
    await this.broadcastPresence();
    if (mode === "game") {
      const state = await this.getGameState();
      server.send(JSON.stringify({ type: "game:state", state, players: this.players() }));
    }
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(socket: WebSocket, message: string | ArrayBuffer) {
    const attachment = socket.deserializeAttachment() as RoomAttachment | null;
    if (!attachment) return;
    try {
      const raw = typeof message === "string" ? message : new TextDecoder().decode(message);
      if (raw.length > 8_192) return this.send(socket, { type: "error", message: "Message is too large." });
      const data = JSON.parse(raw) as { type?: string; body?: unknown; x?: unknown; y?: unknown };
      if (data.type === "chat:send" && attachment.mode === "chat") await this.chat(socket, attachment, data.body);
      else if (data.type === "player:move" && ["space", "game"].includes(attachment.mode)) await this.move(socket, attachment, data.x, data.y);
      else if (data.type === "game:start" && attachment.mode === "game") await this.startGame(socket, attachment);
      else if (data.type === "game:collect" && attachment.mode === "game") await this.collectCoin(socket, attachment);
      else this.send(socket, { type: "error", message: "Unsupported event." });
    } catch {
      this.send(socket, { type: "error", message: "Invalid event." });
    }
  }

  async webSocketClose(_socket: WebSocket, _code: number, _reason: string, _wasClean: boolean) {
    await this.broadcastPresence();
  }

  async webSocketError(_socket: WebSocket, _error: unknown) {
    await this.broadcastPresence();
  }

  private send(socket: WebSocket, message: unknown) {
    try { socket.send(JSON.stringify(message)); } catch { /* closed socket */ }
  }

  private broadcast(message: unknown, except?: WebSocket) {
    const encoded = JSON.stringify(message);
    for (const socket of this.ctx.getWebSockets()) {
      if (socket === except) continue;
      try { socket.send(encoded); } catch { /* socket will close */ }
    }
  }

  private players(): PlayerView[] {
    return this.ctx.getWebSockets().flatMap((socket) => {
      const attachment = socket.deserializeAttachment() as RoomAttachment | null;
      return attachment ? [this.toView(attachment)] : [];
    });
  }

  private toView(attachment: RoomAttachment): PlayerView {
    return { userId: attachment.userId, nickname: attachment.nickname, avatarKey: attachment.avatarKey, x: attachment.x, y: attachment.y };
  }

  private async broadcastPresence() {
    this.broadcast({ type: "presence:update", users: this.players() });
  }

  private async chat(socket: WebSocket, attachment: RoomAttachment, bodyValue: unknown) {
    const body = typeof bodyValue === "string" ? bodyValue.trim() : "";
    if (!body || body.length > 2000) return this.send(socket, { type: "error", message: "Message must be 1-2000 characters." });
    const member = await this.env.DB.prepare("SELECT muted_until,banned_at FROM room_members WHERE room_id=? AND user_id=?")
      .bind(attachment.roomId, attachment.userId).first<{ muted_until: string | null; banned_at: string | null }>();
    if (!member || member.banned_at) return this.send(socket, { type: "error", message: "Room access revoked." });
    if (member.muted_until && Date.parse(member.muted_until) > Date.now()) return this.send(socket, { type: "error", message: "You are muted in this room." });
    if (!await rateLimit(this.env.DB, `${requestKey(new Request("https://internal"), attachment.userId)}:chat`, 8, 10_000)) {
      return this.send(socket, { type: "error", message: "Please slow down." });
    }
    const id = crypto.randomUUID();
    const createdAt = nowIso();
    await ensureProfile(this.env, { id: attachment.userId, name: attachment.nickname, email: "" });
    await this.env.DB.prepare("INSERT INTO chat_messages(id,room_id,user_id,body,created_at) VALUES(?,?,?,?,?)")
      .bind(id, attachment.roomId, attachment.userId, body, createdAt).run();
    this.broadcast({ type: "chat:message", message: { id, roomId: attachment.roomId, userId: attachment.userId, nickname: attachment.nickname, avatarKey: attachment.avatarKey, body, createdAt } });
  }

  private async move(socket: WebSocket, attachment: RoomAttachment, xValue: unknown, yValue: unknown) {
    const now = Date.now();
    if (now - attachment.lastMoveAt < 32) return;
    const x = Number(xValue); const y = Number(yValue);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    const nx = Math.max(20, Math.min(980, x)); const ny = Math.max(20, Math.min(630, y));
    const elapsed = Math.max(32, now - attachment.lastMoveAt);
    const maxDistance = Math.min(160, elapsed * 0.7 + 12);
    if (attachment.lastMoveAt && Math.hypot(nx - attachment.x, ny - attachment.y) > maxDistance) return;
    attachment.x = nx;
    attachment.y = ny;
    attachment.lastMoveAt = now;
    socket.serializeAttachment(attachment);
    this.broadcast({ type: "player:moved", player: this.toView(attachment) }, socket);
  }

  private async getGameState(): Promise<GameState> {
    return (await this.ctx.storage.get<GameState>("coin-hunt-state")) || { ...defaultGame };
  }

  private async startGame(socket: WebSocket, attachment: RoomAttachment) {
    const current = await this.getGameState();
    if (current.active) return this.send(socket, { type: "game:state", state: current, players: this.players() });
    const now = nowIso(); const sessionId = crypto.randomUUID();
    const coins: Coin[] = Array.from({ length: 30 }, (_, index) => ({ id: `${sessionId.slice(0, 8)}-${index}`, x: 40 + Math.random() * 920, y: 40 + Math.random() * 560 }));
    const state: GameState = { active: true, sessionId, startedAt: now, coins };
    await this.env.DB.batch([
      this.env.DB.prepare("INSERT INTO game_sessions(id,room_id,game_key,started_at) VALUES(?,?,?,?)").bind(sessionId, attachment.roomId, "goho-coin-hunt", now),
      this.env.DB.prepare("INSERT INTO game_scores(session_id,user_id,score,updated_at) VALUES(?,?,0,?) ON CONFLICT(session_id,user_id) DO NOTHING").bind(sessionId, attachment.userId, now)
    ]);
    await this.ctx.storage.put("coin-hunt-state", state);
    this.broadcast({ type: "game:state", state, players: this.players() });
  }

  private async collectCoin(socket: WebSocket, attachment: RoomAttachment) {
    const state = await this.getGameState();
    if (!state.active || !state.sessionId) return this.send(socket, { type: "error", message: "Start a new round first." });
    const index = state.coins.findIndex((coin) => Math.hypot(coin.x - attachment.x, coin.y - attachment.y) <= 46);
    if (index < 0) return this.send(socket, { type: "game:miss" });
    const [coin] = state.coins.splice(index, 1);
    const now = nowIso();
    const updated = await this.env.DB.prepare(`INSERT INTO game_scores(session_id,user_id,score,updated_at) VALUES(?,?,1,?)
      ON CONFLICT(session_id,user_id) DO UPDATE SET score=game_scores.score+1,updated_at=excluded.updated_at RETURNING score`)
      .bind(state.sessionId, attachment.userId, now).first<{ score: number }>();
    await this.ctx.storage.put("coin-hunt-state", state);
    this.broadcast({ type: "game:coin", coinId: coin.id, userId: attachment.userId, nickname: attachment.nickname, score: updated?.score || 1, remaining: state.coins.length });
    if (!state.coins.length) {
      const endedAt = nowIso();
      await this.env.DB.batch([
        this.env.DB.prepare("UPDATE game_sessions SET ended_at=? WHERE id=?").bind(endedAt, state.sessionId),
        this.env.DB.prepare(`INSERT INTO game_records(id,session_id,room_id,user_id,game_key,score,played_at)
          SELECT lower(hex(randomblob(16))),gs.session_id,?,gs.user_id,'goho-coin-hunt',gs.score,? FROM game_scores gs WHERE gs.session_id=?`)
          .bind(attachment.roomId, endedAt, state.sessionId)
      ]);
      state.active = false;
      await this.ctx.storage.put("coin-hunt-state", state);
      const scores = await this.env.DB.prepare(`SELECT gs.user_id,gs.score,p.nickname FROM game_scores gs JOIN user_profiles p ON p.user_id=gs.user_id WHERE gs.session_id=? ORDER BY gs.score DESC`)
        .bind(state.sessionId).all();
      this.broadcast({ type: "game:finished", state, scores: scores.results });
    }
  }
}
