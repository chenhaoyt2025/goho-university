import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

const worker = exports.default as { fetch(request: Request): Promise<Response> };
const API = "https://goho-party-api.test";
const TEST_SECRET = "local-infra-test-secret";

describe("GOHO PARTY infrastructure test worker", () => {
  it("reports live D1, R2, and SQLite Durable Object bindings", async () => {
    const response = await worker.fetch(new Request(`${API}/health`));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      worker: "goho-party-api",
      environment: "TEST",
      status: "ok",
      api: "ok",
      d1: "ok",
      r2: "ok",
      durableObjects: "ok"
    });
  });

  it("rejects the infrastructure write test without its TEST secret", async () => {
    const response = await worker.fetch(new Request(`${API}/__test/infrastructure`, { method: "POST" }));
    expect(response.status).toBe(403);
  });

  it("writes and reads D1 and R2, then persists a RoomHub state update", async () => {
    const response = await worker.fetch(new Request(`${API}/__test/infrastructure`, {
      method: "POST",
      headers: { "X-GOHO-Test-Secret": TEST_SECRET }
    }));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      status: "ok",
      checks: {
        d1: { ok: true },
        r2: { ok: true },
        durableObjects: { ok: true }
      }
    });
  });

  it("protects the Cat Clash WebSocket handshake", async () => {
    const noOrigin = await worker.fetch(new Request(`${API}/api/games/cat-clash/ws`, {
      headers: { Upgrade: "websocket" }
    }));
    expect(noOrigin.status).toBe(403);

    const noResume = await worker.fetch(new Request(`${API}/api/games/cat-clash/ws`, {
      headers: { Upgrade: "websocket", Origin: "https://goho.party" }
    }));
    expect(noResume.status).toBe(400);

    const previewNoResume = await worker.fetch(new Request(`${API}/api/games/cat-clash/ws`, {
      headers: { Upgrade: "websocket", Origin: "https://cat-clash-prototype.goho-university.pages.dev" }
    }));
    expect(previewNoResume.status).toBe(400);
  });

  it("admits ten players and queues the eleventh, then promotes the first queued player", async () => {
    const opened: Array<{ socket: WebSocket; messages: Record<string, unknown>[] }> = [];
    const openPlayer = async (index: number) => {
      const response = await worker.fetch(new Request(`${API}/api/games/cat-clash/ws?resume=${crypto.randomUUID()}`, {
        headers: { Upgrade: "websocket", Origin: "https://goho.party" }
      }));
      expect(response.status).toBe(101);
      const socket = (response as Response & { webSocket: WebSocket }).webSocket;
      socket.accept();
      const messages: Record<string, unknown>[] = [];
      socket.addEventListener("message", (event) => {
        try { messages.push(JSON.parse(String(event.data)) as Record<string, unknown>); } catch { /* test reader */ }
      });
      opened.push({ socket, messages });
      await new Promise((resolve) => setTimeout(resolve, 20));
      return messages.find((message) => message.type === "ready");
    };

    try {
      const ready: Array<Record<string, unknown> | undefined> = [];
      for (let index = 0; index < 11; index++) ready.push(await openPlayer(index));
      expect(ready.slice(0, 10).every((message) => message?.status === "active")).toBe(true);
      expect(ready[10]).toMatchObject({ status: "queued", queuePosition: 1 });

      opened[2].socket.send(JSON.stringify({ type: "leave" }));
      await new Promise((resolve) => setTimeout(resolve, 80));
      const promoted = opened[10].messages.some((message) => {
        const players = message.players as Array<{ id: string }> | undefined;
        return message.type === "state" && players?.some((player) => player.id === ready[10]?.playerId);
      });
      expect(promoted).toBe(true);
    } finally {
      for (const item of opened) { try { item.socket.send(JSON.stringify({ type: "leave" })); } catch { /* closed */ } }
      await new Promise((resolve) => setTimeout(resolve, 120));
      for (const item of opened) { try { item.socket.close(1000, "test complete"); } catch { /* closed */ } }
    }
  });

  it("rejects duplicate active sessions and restores the same player after reconnect", async () => {
    const token = crypto.randomUUID();
    const connect = async () => {
      const response = await worker.fetch(new Request(`${API}/api/games/cat-clash/ws?resume=${token}`, {
        headers: { Upgrade: "websocket", Origin: "https://goho.party" }
      }));
      if (response.status !== 101) return { response, socket: undefined, ready: undefined };
      const socket = (response as Response & { webSocket: WebSocket }).webSocket;
      socket.accept();
      const readyPromise = new Promise<Record<string, unknown>>((resolve) => {
        socket.addEventListener("message", function onMessage(event) {
          try {
            const value = JSON.parse(String(event.data)) as Record<string, unknown>;
            if (value.type === "ready") { socket.removeEventListener("message", onMessage); resolve(value); }
          } catch { /* ignore non-json */ }
        });
      });
      return { response, socket, ready: await readyPromise };
    };

    const first = await connect();
    expect(first.response.status).toBe(101);
    const firstReady = first.ready;
    const duplicate = await worker.fetch(new Request(`${API}/api/games/cat-clash/ws?resume=${token}`, {
      headers: { Upgrade: "websocket", Origin: "https://goho.party" }
    }));
    expect(duplicate.status).toBe(409);

    first.socket?.close(1000, "simulate disconnect");
    await new Promise((resolve) => setTimeout(resolve, 60));
    const resumed = await connect();
    expect(resumed.response.status).toBe(101);
    expect(resumed.ready?.playerId).toBe(firstReady?.playerId);
    try { resumed.socket?.send(JSON.stringify({ type: "leave" })); } catch { /* closed */ }
    await new Promise((resolve) => setTimeout(resolve, 80));
    try { resumed.socket?.close(1000, "test complete"); } catch { /* closed */ }
  });

  it("moves from server input and ignores client-supplied coordinates", async () => {
    const response = await worker.fetch(new Request(`${API}/api/games/cat-clash/ws?resume=${crypto.randomUUID()}`, {
      headers: { Upgrade: "websocket", Origin: "https://goho.party" }
    }));
    expect(response.status).toBe(101);
    const socket = (response as Response & { webSocket: WebSocket }).webSocket;
    socket.accept();
    const messages: Record<string, unknown>[] = [];
    socket.addEventListener("message", (event) => {
      try { messages.push(JSON.parse(String(event.data)) as Record<string, unknown>); } catch { /* test reader */ }
    });
    await new Promise((resolve) => setTimeout(resolve, 140));
    const ready = messages.find((message) => message.type === "ready");
    const playerId = ready?.playerId;
    const locate = () => messages.flatMap((message) => (message.type === "state" ? (message.players as Array<Record<string, unknown>> || []) : []))
      .filter((player) => player.id === playerId).at(-1);
    const before = locate();
    expect(before).toBeDefined();

    socket.send(JSON.stringify({ type: "player:move", x: 1000, y: 1000 }));
    await new Promise((resolve) => setTimeout(resolve, 140));
    const afterForged = locate();
    expect(Math.abs(Number(afterForged?.x))).toBeLessThan(12);
    expect(Math.abs(Number(afterForged?.z))).toBeLessThan(12);

    socket.send(JSON.stringify({ type: "input", input: { right: true } }));
    await new Promise((resolve) => setTimeout(resolve, 450));
    const moved = locate();
    expect(Number(moved?.x)).toBeGreaterThan(Number(afterForged?.x) + 0.2);
    socket.send(JSON.stringify({ type: "leave" }));
    await new Promise((resolve) => setTimeout(resolve, 80));
    try { socket.close(1000, "test complete"); } catch { /* closed */ }
  });
});
