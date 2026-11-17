import { env, exports } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";

const ORIGIN = "http://localhost:4173";
const API = "http://localhost:8787";
const worker = exports.default as { fetch(request: Request): Promise<Response> };

async function call(path: string, options: { method?: string; cookie?: string; body?: unknown; form?: FormData } = {}) {
  const headers = new Headers({ Origin: ORIGIN });
  let body: BodyInit | undefined;
  if (options.cookie) headers.set("Cookie", options.cookie);
  if (options.form) body = options.form;
  else if (options.body !== undefined) { headers.set("Content-Type", "application/json"); body = JSON.stringify(options.body); }
  const response = await worker.fetch(new Request(`${API}${path}`, { method: options.method || "GET", headers, body }));
  const data = response.headers.get("content-type")?.includes("json") ? await response.json() : await response.text();
  return { response, data: data as any };
}

function cookieFrom(response: Response, previous = "") {
  const headers = response.headers as Headers & { getSetCookie?: () => string[] };
  const setCookies = headers.getSetCookie?.() || (response.headers.get("set-cookie") ? [response.headers.get("set-cookie")!] : []);
  const values = new Map<string, string>();
  for (const cookie of [...(previous ? previous.split(/;\s*(?=[^;=]+=)/) : []), ...setCookies]) {
    const pair = cookie.split(";")[0];
    const equal = pair.indexOf("=");
    if (equal > 0) values.set(pair.slice(0, equal), pair.slice(equal + 1));
  }
  return [...values.entries()].map(([key, value]) => `${key}=${value}`).join("; ");
}

async function guest() {
  const result = await call("/api/auth/sign-in/anonymous", { method: "POST", body: {} });
  expect(result.response.ok).toBe(true);
  return cookieFrom(result.response);
}

describe("GOHO PARTY test platform", () => {
  it("restores a server-backed Guest session after a fresh request", async () => {
    const cookie = await guest();
    const first = await call("/api/me", { cookie });
    const refreshed = await call("/api/me", { cookie });
    expect(first.response.status).toBe(200);
    expect(first.data.user.isAnonymous).toBe(true);
    expect(refreshed.data.user.id).toBe(first.data.user.id);
    expect(refreshed.data.profile.nickname).toMatch(/^Guest-/);
  });

  it("preserves Guest profile, posts, comments, chat, scores, settings, likes, and room ownership when upgraded", async () => {
    const guestCookie = await guest();
    const guestMe = await call("/api/me", { cookie: guestCookie });
    const oldId = guestMe.data.user.id as string;
    await call("/api/profile", { method: "PUT", cookie: guestCookie, body: { nickname: "Guest Keeps Data", bio: "saved before conversion" } });
    const post = await call("/api/forum/posts", { method: "POST", cookie: guestCookie, body: { categoryId: "general", title: "Guest activity persists", body: "This post must move to the registered account." } });
    expect(post.response.status).toBe(201);
    const comment = await call(`/api/forum/posts/${post.data.id}/comments`, { method: "POST", cookie: guestCookie, body: { body: "Guest comment persists too." } });
    await call(`/api/forum/posts/${post.data.id}/like`, { method: "POST", cookie: guestCookie, body: {} });
    await call("/api/settings", { method: "PUT", cookie: guestCookie, body: { settings: { keepThis: "saved" } } });
    const room = await call("/api/rooms", { method: "POST", cookie: guestCookie, body: { name: "Guest Owned Room", kind: "chat" } });
    const now = new Date().toISOString();
    const sessionId = crypto.randomUUID();
    const chatId = crypto.randomUUID();
    const recordId = crypto.randomUUID();
    await env.DB.batch([
      env.DB.prepare("INSERT INTO chat_messages(id,room_id,user_id,body,created_at) VALUES(?,?,?,?,?)").bind(chatId, "lobby", oldId, "Guest chat persists.", now),
      env.DB.prepare("INSERT INTO game_sessions(id,room_id,game_key,started_at,ended_at) VALUES(?,?,?, ?,?)").bind(sessionId, "coin-hunt", "goho-coin-hunt", now, now),
      env.DB.prepare("INSERT INTO game_scores(session_id,user_id,score,updated_at) VALUES(?,?,?,?)").bind(sessionId, oldId, 17, now),
      env.DB.prepare("INSERT INTO game_records(id,session_id,room_id,user_id,game_key,score,played_at) VALUES(?,?,?,?,?,?,?)").bind(recordId, sessionId, "coin-hunt", oldId, "goho-coin-hunt", 17, now)
    ]);
    const email = `upgrade-${crypto.randomUUID()}@example.test`;
    const registered = await call("/api/auth/sign-up/email", { method: "POST", cookie: guestCookie, body: { name: "Registered GOHO", email, password: "LocalTestPassword!2026" } });
    expect(registered.response.ok).toBe(true);
    const upgradedCookie = cookieFrom(registered.response, guestCookie);
    const upgradedMe = await call("/api/me", { cookie: upgradedCookie });
    expect(upgradedMe.response.status).toBe(200);
    expect(upgradedMe.data.user.id).not.toBe(oldId);
    expect(upgradedMe.data.user.isAnonymous).toBe(false);
    const activity = await call("/api/profile", { cookie: upgradedCookie });
    expect(activity.data.profile.nickname).toBe("Guest Keeps Data");
    expect(activity.data.posts.some((item: { title: string }) => item.title === "Guest activity persists")).toBe(true);
    expect(activity.data.comments.some((item: { body: string }) => item.body === "Guest comment persists too.")).toBe(true);
    expect(activity.data.chat.some((item: { body: string }) => item.body === "Guest chat persists.")).toBe(true);
    expect(activity.data.games.some((item: { score: number }) => item.score === 17)).toBe(true);
    const detail = await call(`/api/forum/posts/${post.data.id}`, { cookie: upgradedCookie });
    expect(detail.data.comments.some((item: { user_id: string; body: string }) => item.user_id === upgradedMe.data.user.id && item.body === "Guest comment persists too.")).toBe(true);
    expect(detail.data.post.like_count).toBe(1);
    expect((await call("/api/settings", { cookie: upgradedCookie })).data.settings).toEqual({ keepThis: "saved" });
    const roomOwner = await env.DB.prepare("SELECT created_by FROM rooms WHERE id=?").bind(room.data.room.id).first<{ created_by: string }>();
    const roomMember = await env.DB.prepare("SELECT role FROM room_members WHERE room_id=? AND user_id=?").bind(room.data.room.id, upgradedMe.data.user.id).first<{ role: string }>();
    const movedScores = await env.DB.prepare("SELECT score FROM game_scores WHERE session_id=? AND user_id=?").bind(sessionId, upgradedMe.data.user.id).first<{ score: number }>();
    expect(roomOwner?.created_by).toBe(upgradedMe.data.user.id);
    expect(roomMember?.role).toBe("owner");
    expect(movedScores?.score).toBe(17);
  });

  it("registers, signs out, and signs back in using email and password", async () => {
    const email = `account-${crypto.randomUUID()}@example.test`;
    const created = await call("/api/auth/sign-up/email", { method: "POST", body: { name: "Local Member", email, password: "LocalTestPassword!2026" } });
    expect(created.response.ok).toBe(true);
    let cookie = cookieFrom(created.response);
    expect((await call("/api/me", { cookie })).response.status).toBe(200);
    const signedOut = await call("/api/auth/sign-out", { method: "POST", cookie, body: {} });
    cookie = cookieFrom(signedOut.response, cookie);
    const signedIn = await call("/api/auth/sign-in/email", { method: "POST", body: { email, password: "LocalTestPassword!2026" } });
    cookie = cookieFrom(signedIn.response, cookie);
    expect(signedIn.response.ok).toBe(true);
    expect((await call("/api/me", { cookie })).response.status).toBe(200);
  });

  it("persists forum posts, replies, likes, settings, and uploaded avatars in D1/R2", async () => {
    const cookie = await guest();
    const post = await call("/api/forum/posts", { method: "POST", cookie, body: { categoryId: "modules", title: "Persistence check", body: "Post content" } });
    const id = post.data.id as string;
    expect(post.response.status).toBe(201);
    const comment = await call(`/api/forum/posts/${id}/comments`, { method: "POST", cookie, body: { body: "First comment" } });
    expect(comment.response.status).toBe(201);
    const reply = await call(`/api/forum/posts/${id}/comments`, { method: "POST", cookie, body: { body: "Reply to comment", parentId: comment.data.id } });
    expect(reply.response.status).toBe(201);
    await call(`/api/forum/posts/${id}/like`, { method: "POST", cookie, body: {} });
    await call("/api/settings", { method: "PUT", cookie, body: { settings: { theme: "dark", compact: true } } });
    const form = new FormData();
    form.set("avatar", new File([new Uint8Array([137,80,78,71,13,10,26,10])], "avatar.png", { type: "image/png" }));
    const avatar = await call("/api/profile/avatar", { method: "POST", cookie, form });
    expect(avatar.response.status).toBe(200);
    const detail = await call(`/api/forum/posts/${id}`, { cookie });
    const settings = await call("/api/settings", { cookie });
    const avatarImage = await worker.fetch(new Request(`${API}${avatar.data.avatar}`, { headers: { Origin: ORIGIN } }));
    expect(detail.data.comments).toHaveLength(2);
    expect(detail.data.post.like_count).toBe(1);
    expect(settings.data.settings).toEqual({ theme: "dark", compact: true });
    expect(avatar.data.avatar).toContain("/api/media/");
    expect(avatarImage.status).toBe(200);
    expect(avatarImage.headers.get("Content-Type")).toBe("image/png");
  });

  it("keeps room data isolated and requires server-side admin permissions", async () => {
    const cookie = await guest();
    const rooms = await call("/api/rooms");
    expect(rooms.data.rooms.some((room: { id: string }) => room.id === "lobby")).toBe(true);
    const created = await call("/api/rooms", { method: "POST", cookie, body: { name: "Isolated Test Room", kind: "chat" } });
    expect(created.response.status).toBe(201);
    const owner = await call("/api/me", { cookie });
    const voiceCreated = await call("/api/rooms", { method: "POST", cookie, body: { name: "Test Voice Room", kind: "voice" } });
    expect(voiceCreated.response.status).toBe(201);
    const voiceDetail = await call(`/api/voice/rooms/${voiceCreated.data.room.id}`, { cookie });
    expect(voiceDetail.data.joined).toBe(true);
    const messages = await call(`/api/rooms/${created.data.room.id}/messages`, { cookie });
    expect(messages.response.status).toBe(200);
    expect(messages.data.messages).toEqual([]);
    const otherCookie = await guest();
    const other = await call("/api/me", { cookie: otherCookie });
    await call(`/api/rooms/${created.data.room.id}/join`, { method: "POST", cookie: otherCookie, body: {} });
    const forbiddenMute = await call(`/api/rooms/${created.data.room.id}/moderation`, { method: "POST", cookie: otherCookie, body: { userId: owner.data.user.id, action: "mute" } });
    expect(forbiddenMute.response.status).toBe(403);
    const memberMute = await call(`/api/rooms/${created.data.room.id}/moderation`, { method: "POST", cookie, body: { userId: other.data.user.id, action: "mute", minutes: 10 } });
    expect(memberMute.response.status).toBe(200);
    await call(`/api/rooms/${created.data.room.id}/leave`, { method: "POST", cookie, body: {} });
    const successor = await env.DB.prepare("SELECT role FROM room_members WHERE room_id=? AND user_id=?").bind(created.data.room.id, other.data.user.id).first<{ role: string }>();
    const formerOwner = await env.DB.prepare("SELECT 1 AS present FROM room_members WHERE room_id=? AND user_id=?").bind(created.data.room.id, owner.data.user.id).first();
    expect(successor?.role).toBe("owner");
    expect(formerOwner).toBeNull();
    const pagedPosts = await call("/api/forum/posts?page=1&q=Isolated", { cookie });
    expect(pagedPosts.data.page).toBe(1);
    expect(pagedPosts.data.pages).toBeGreaterThanOrEqual(1);
    const denied = await call("/api/admin/users", { cookie });
    expect(denied.response.status).toBe(403);
    await env.DB.prepare("UPDATE user_profiles SET role='admin' WHERE user_id=?").bind(owner.data.user.id).run();
    const allowed = await call("/api/admin/stats", { cookie });
    expect(allowed.response.status).toBe(200);
  });
});
