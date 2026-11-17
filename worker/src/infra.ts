import type { InfraEnv } from "./infra-env";
export { RoomHub } from "./infra-room-hub";
export { CatClashRoom } from "./cat-clash-room";

const jsonError = (message: string, status: number) => Response.json({ error: message }, { status });

async function roomRequest(env: InfraEnv, name: string, path: string, method = "GET") {
  if (!env.GOHO_TEST_SECRET) throw new Error("GOHO_TEST_SECRET is not configured");
  const id = env.ROOMS.idFromName(name);
  const stub = env.ROOMS.get(id);
  return stub.fetch(`https://room.internal${path}`, {
    method,
    headers: { "X-GOHO-Test-Secret": env.GOHO_TEST_SECRET }
  });
}

async function health(env: InfraEnv) {
  const result = {
    worker: "goho-party-api",
    environment: env.GOHO_ENV,
    status: "ok",
    api: "ok",
    d1: "ok",
    r2: "ok",
    durableObjects: "ok"
  };

  const checks = await Promise.allSettled([
    env.DB.prepare("SELECT 1 AS ok").first<{ ok: number }>(),
    env.ASSETS.head("__goho/health-check"),
    roomRequest(env, "__goho-health-check", "/__infra/health")
  ]);

  if (checks[0].status === "rejected" || checks[0].value?.ok !== 1) result.d1 = "error";
  if (checks[1].status === "rejected") result.r2 = "error";
  if (checks[2].status === "rejected" || !checks[2].value.ok) result.durableObjects = "error";
  if (result.d1 !== "ok" || result.r2 !== "ok" || result.durableObjects !== "ok") result.status = "degraded";
  return Response.json(result, { status: result.status === "ok" ? 200 : 503 });
}

async function checkD1(env: InfraEnv) {
  const id = crypto.randomUUID();
  const value = `probe-${crypto.randomUUID()}`;
  await env.DB.prepare("INSERT INTO __goho_infrastructure_probe(probe_id,probe_value,created_at) VALUES(?,?,?)")
    .bind(id, value, new Date().toISOString()).run();
  try {
    const row = await env.DB.prepare("SELECT probe_value FROM __goho_infrastructure_probe WHERE probe_id=?")
      .bind(id).first<{ probe_value: string }>();
    if (row?.probe_value !== value) throw new Error("D1 read did not match the written value");
    return true;
  } finally {
    await env.DB.prepare("DELETE FROM __goho_infrastructure_probe WHERE probe_id=?").bind(id).run();
  }
}

async function checkR2(env: InfraEnv) {
  const key = `__goho-infrastructure-tests/${crypto.randomUUID()}.txt`;
  const value = `r2-probe-${crypto.randomUUID()}`;
  await env.ASSETS.put(key, value, { httpMetadata: { contentType: "text/plain; charset=utf-8" } });
  try {
    const object = await env.ASSETS.get(key);
    if (!object || await object.text() !== value) throw new Error("R2 read did not match the written value");
    return true;
  } finally {
    await env.ASSETS.delete(key);
  }
}

async function checkRoomHub(env: InfraEnv) {
  const roomName = "__goho-infrastructure-test-room";
  const beforeResponse = await roomRequest(env, roomName, "/__infra/state");
  if (!beforeResponse.ok) throw new Error(`RoomHub read failed (${beforeResponse.status})`);
  const before = await beforeResponse.json() as { count: number };
  const incrementResponse = await roomRequest(env, roomName, "/__infra/increment", "POST");
  if (!incrementResponse.ok) throw new Error(`RoomHub update failed (${incrementResponse.status})`);
  const afterResponse = await roomRequest(env, roomName, "/__infra/state");
  if (!afterResponse.ok) throw new Error(`RoomHub persistence read failed (${afterResponse.status})`);
  const after = await afterResponse.json() as { count: number };
  if (after.count !== before.count + 1) throw new Error("RoomHub state did not persist the increment");
  return { before: before.count, after: after.count };
}

async function infrastructureTest(env: InfraEnv, request: Request) {
  if (env.GOHO_ENV !== "TEST") return jsonError("Not found", 404);
  if (!env.GOHO_TEST_SECRET || request.headers.get("X-GOHO-Test-Secret") !== env.GOHO_TEST_SECRET) {
    return jsonError("Forbidden", 403);
  }

  const checks: Record<string, { ok: boolean; detail?: unknown; error?: string }> = {};
  const outcomes = await Promise.allSettled([
    checkD1(env),
    checkR2(env),
    checkRoomHub(env)
  ]);
  for (const [index, name] of ["d1", "r2", "durableObjects"].entries()) {
    const outcome = outcomes[index];
    checks[name] = outcome.status === "fulfilled"
      ? { ok: true, detail: outcome.value }
      : { ok: false, error: outcome.reason instanceof Error ? outcome.reason.message : "Unknown error" };
  }
  const ok = Object.values(checks).every((item) => item.ok);
  return Response.json({ worker: "goho-party-api", environment: env.GOHO_ENV, status: ok ? "ok" : "failed", checks }, { status: ok ? 200 : 503 });
}

export default {
  async fetch(request: Request, env: InfraEnv): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === "/health" && request.method === "GET") return health(env);
    if (url.pathname === "/__test/infrastructure" && request.method === "POST") return infrastructureTest(env, request);
    if (url.pathname === "/api/chat/ws" && request.method === "GET" && request.headers.get("Upgrade")?.toLowerCase() === "websocket") {
      const id = env.ROOMS.idFromName("goho-party-global-chat");
      return env.ROOMS.get(id).fetch(request);
    }
    if (url.pathname === "/api/games/cat-clash/ws" && request.method === "GET" && request.headers.get("Upgrade")?.toLowerCase() === "websocket") {
      const id = env.CAT_CLASH.idFromName("cat-clash-main");
      return env.CAT_CLASH.get(id).fetch(request);
    }
    return jsonError("Not found", 404);
  }
};
