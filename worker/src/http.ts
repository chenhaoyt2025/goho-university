import type { Env, SessionUser } from "./env";
import { getSessionUser } from "./auth";

export function allowedOrigins(env: Env) {
  return new Set([
    "http://localhost:4173",
    "http://127.0.0.1:4173",
    "http://localhost:8787",
    "http://127.0.0.1:8787",
    "https://goho.party",
    "https://www.goho.party",
    ...(env.FRONTEND_ORIGINS || "").split(",").map((origin) => origin.trim()).filter(Boolean)
  ]);
}

export function corsHeaders(request: Request, env: Env) {
  const origin = request.headers.get("Origin");
  const headers = new Headers({
    "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Requested-With",
    "Access-Control-Allow-Credentials": "true",
    "Access-Control-Max-Age": "600",
    "Vary": "Origin"
  });
  if (origin && allowedOrigins(env).has(origin)) headers.set("Access-Control-Allow-Origin", origin);
  return headers;
}

export function withCors(response: Response, request: Request, env: Env) {
  const headers = new Headers(response.headers);
  for (const [key, value] of corsHeaders(request, env)) headers.set(key, value);
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

export function json(data: unknown, status = 200, headers?: HeadersInit) {
  const out = new Headers(headers);
  out.set("Content-Type", "application/json; charset=utf-8");
  out.set("Cache-Control", "no-store");
  return new Response(JSON.stringify(data), { status, headers: out });
}

export async function readJson<T>(request: Request): Promise<T> {
  const type = request.headers.get("Content-Type") || "";
  if (!type.toLowerCase().includes("application/json")) throw new HttpError(415, "Expected application/json.");
  try { return await request.json() as T; }
  catch { throw new HttpError(400, "Invalid JSON body."); }
}

export class HttpError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export async function requireUser(request: Request, env: Env): Promise<SessionUser> {
  const user = await getSessionUser(request, env);
  if (!user) throw new HttpError(401, "Sign in or enter as Guest first.");
  const profile = await env.DB.prepare("SELECT status FROM user_profiles WHERE user_id=?").bind(user.id).first<{ status: string }>();
  if (profile?.status === "banned") throw new HttpError(403, "This account is suspended.");
  return user;
}

export async function ensureProfile(env: Env, user: SessionUser) {
  const now = new Date().toISOString();
  const nickname = (user.name || "GOHO Guest").trim().slice(0, 32) || "GOHO Guest";
  await env.DB.prepare(`INSERT INTO user_profiles(user_id,nickname,created_at,updated_at)
    VALUES(?,?,?,?) ON CONFLICT(user_id) DO NOTHING`).bind(user.id, nickname, now, now).run();
  return env.DB.prepare("SELECT nickname,avatar_key,bio,role,status,created_at,updated_at FROM user_profiles WHERE user_id=?")
    .bind(user.id).first<Record<string, unknown>>();
}

export async function requireAdmin(request: Request, env: Env) {
  const user = await requireUser(request, env);
  const profile = await ensureProfile(env, user);
  if (profile?.role !== "admin") throw new HttpError(403, "Administrator access required.");
  return user;
}

export async function rateLimit(db: D1Database, key: string, max: number, windowMs: number) {
  const now = Date.now();
  const windowStart = Math.floor(now / windowMs) * windowMs;
  const result = await db.prepare(`INSERT INTO rate_limits(bucket_key,window_start,request_count)
    VALUES(?,?,1)
    ON CONFLICT(bucket_key) DO UPDATE SET
      request_count=CASE WHEN rate_limits.window_start=excluded.window_start THEN rate_limits.request_count+1 ELSE 1 END,
      window_start=excluded.window_start
    RETURNING request_count`).bind(key, windowStart).first<{ request_count: number }>();
  return (result?.request_count || 0) <= max;
}

export function requestKey(request: Request, userId?: string) {
  const ip = request.headers.get("CF-Connecting-IP") || "local";
  return userId ? `u:${userId}` : `ip:${ip}`;
}

export function cleanText(value: unknown, min: number, max: number, field: string) {
  if (typeof value !== "string") throw new HttpError(400, `${field} is required.`);
  const text = value.trim();
  if (text.length < min || text.length > max) throw new HttpError(400, `${field} must be ${min}-${max} characters.`);
  return text;
}

export function newId() { return crypto.randomUUID(); }
export function nowIso() { return new Date().toISOString(); }

export async function canModerateRoom(env: Env, userId: string, roomId: string) {
  const [member, profile] = await Promise.all([
    env.DB.prepare("SELECT role FROM room_members WHERE room_id=? AND user_id=?").bind(roomId, userId).first<{ role: string }>(),
    env.DB.prepare("SELECT role FROM user_profiles WHERE user_id=?").bind(userId).first<{ role: string }>()
  ]);
  return profile?.role === "admin" || member?.role === "owner" || member?.role === "moderator";
}
