import type { InfraEnv } from "./infra-env";

interface ChatAttachment {
  connectionId: string;
  nickname: string;
  lastMessageAt: number;
}

interface ChatMessage {
  id: string;
  sender_id: string;
  sender_name: string;
  body: string;
  created_at: string;
}

const chatOrigins = new Set([
  "https://goho.party",
  "https://www.goho.party",
  "https://goho-university.pages.dev",
  "http://localhost:4173",
  "http://127.0.0.1:4173"
]);

export class RoomHub {
  constructor(private readonly ctx: DurableObjectState, private readonly env: InfraEnv) {}

  async fetch(request: Request): Promise<Response> {
    const path = new URL(request.url).pathname;
    if (path === "/api/chat/ws") return this.connectChat(request);

    if (this.env.GOHO_ENV !== "TEST") return new Response("Not found", { status: 404 });
    if (!this.env.GOHO_TEST_SECRET || request.headers.get("X-GOHO-Test-Secret") !== this.env.GOHO_TEST_SECRET) {
      return new Response("Forbidden", { status: 403 });
    }

    if (path === "/__infra/health" && request.method === "GET") {
      const count = await this.ctx.storage.get<number>("probe-count") ?? 0;
      return Response.json({ status: "ok", class: "RoomHub", storage: "sqlite", count });
    }
    if (path === "/__infra/state" && request.method === "GET") {
      const count = await this.ctx.storage.get<number>("probe-count") ?? 0;
      return Response.json({ room: "infrastructure-test-room", count });
    }
    if (path === "/__infra/increment" && request.method === "POST") {
      let count = 0;
      await this.ctx.blockConcurrencyWhile(async () => {
        count = (await this.ctx.storage.get<number>("probe-count") ?? 0) + 1;
        await this.ctx.storage.put("probe-count", count);
      });
      return Response.json({ room: "infrastructure-test-room", count });
    }
    return new Response("Not found", { status: 404 });
  }

  private async connectChat(request: Request): Promise<Response> {
    const origin = request.headers.get("Origin");
    if (!origin || !chatOrigins.has(origin)) return new Response("Origin not allowed", { status: 403 });
    if (request.method !== "GET" || request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
      return new Response("WebSocket upgrade required", { status: 426 });
    }

    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];
    const connectionId = crypto.randomUUID();
    const nickname = `Guest-${crypto.getRandomValues(new Uint16Array(1))[0].toString().padStart(4, "0")}`;
    server.serializeAttachment({ connectionId, nickname, lastMessageAt: 0 } satisfies ChatAttachment);
    this.ctx.acceptWebSocket(server);
    server.send(JSON.stringify({ type: "chat:ready", connectionId, nickname }));

    try {
      const rows = await this.env.DB.prepare(`SELECT id,sender_id,sender_name,body,created_at
        FROM public_chat_messages ORDER BY created_at DESC,id DESC LIMIT 50`).all<ChatMessage>();
      server.send(JSON.stringify({ type: "chat:history", messages: rows.results.reverse() }));
    } catch {
      server.send(JSON.stringify({ type: "chat:error", message: "聊天记录暂时不可用。" }));
    }

    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(socket: WebSocket, message: string | ArrayBuffer) {
    const attachment = socket.deserializeAttachment() as ChatAttachment | null;
    if (!attachment) return;

    try {
      const raw = typeof message === "string" ? message : new TextDecoder().decode(message);
      if (raw.length > 1_024) return this.sendChat(socket, { type: "chat:error", message: "消息太长。" });
      const data = JSON.parse(raw) as { type?: string; body?: unknown };
      if (data.type !== "chat:send") return;
      const body = typeof data.body === "string" ? data.body.trim() : "";
      if (!body || body.length > 300) return this.sendChat(socket, { type: "chat:error", message: "消息长度需为 1–300 个字符。" });

      const now = Date.now();
      if (now - attachment.lastMessageAt < 700) return this.sendChat(socket, { type: "chat:error", message: "发送太快了。" });
      attachment.lastMessageAt = now;
      socket.serializeAttachment(attachment);

      const chatMessage = {
        id: crypto.randomUUID(),
        sender_id: attachment.connectionId,
        sender_name: attachment.nickname,
        body,
        created_at: new Date(now).toISOString()
      } satisfies ChatMessage;
      await this.env.DB.prepare(`INSERT INTO public_chat_messages(id,sender_id,sender_name,body,created_at)
        VALUES(?,?,?,?,?)`).bind(chatMessage.id, chatMessage.sender_id, chatMessage.sender_name, chatMessage.body, chatMessage.created_at).run();
      this.broadcastChat({ type: "chat:message", message: chatMessage });
    } catch {
      this.sendChat(socket, { type: "chat:error", message: "消息发送失败，请重试。" });
    }
  }

  private sendChat(socket: WebSocket, payload: unknown) {
    try { socket.send(JSON.stringify(payload)); } catch { /* socket already closed */ }
  }

  private broadcastChat(payload: unknown) {
    const encoded = JSON.stringify(payload);
    for (const socket of this.ctx.getWebSockets()) {
      try { socket.send(encoded); } catch { /* socket will close */ }
    }
  }
}
