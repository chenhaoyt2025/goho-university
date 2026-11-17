import { authFor, getSessionUser } from "./auth";
import type { Env } from "./env";
import {
  canModerateRoom, cleanText, corsHeaders, ensureProfile, HttpError, json, newId,
  nowIso, rateLimit, readJson, requestKey, requireAdmin, requireUser, withCors
} from "./http";
import { RoomHub } from "./room-hub";

export { RoomHub };

const GAME_KEY = "goho-coin-hunt";

async function listRooms(env: Env, kind?: string) {
  const sql = `SELECT r.id,r.name,r.description,r.kind,r.game_key,r.visibility,r.created_at,
    (SELECT COUNT(*) FROM room_members m WHERE m.room_id=r.id AND m.banned_at IS NULL) AS member_count
    FROM rooms r WHERE r.visibility='public' ${kind ? "AND r.kind=?" : ""} ORDER BY r.created_at ASC`;
  const result = kind ? await env.DB.prepare(sql).bind(kind).all<Record<string, unknown>>() : await env.DB.prepare(sql).all<Record<string, unknown>>();
  return Promise.all(result.results.map(async (room) => {
    const stub = env.ROOMS.get(env.ROOMS.idFromName(String(room.id)));
    const response = await stub.fetch(new Request("https://room.internal/presence", { headers: { "X-GOHO-Internal": env.BETTER_AUTH_SECRET || "", "X-GOHO-Room": String(room.id) } }));
    const presence = response.ok ? await response.json() as { onlineCount?: number } : {};
    return { ...room, online_count: presence.onlineCount || 0 };
  }));
}

async function api(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/$/, "") || "/";
  const method = request.method.toUpperCase();

  if (path.startsWith("/api/auth/")) return authFor(env).handler(request);
  if (path === "/api/health" && method === "GET") {
    const db = await env.DB.prepare("SELECT 1 AS ok").first<{ ok: number }>();
    return json({ ok: db?.ok === 1, service: "goho-party-api", environment: "test", media: { configured: env.MEDIA_PROVIDER_ACTIVE === "true" } });
  }
  if (path === "/api/media/provider" && method === "GET") {
    return json({ provider: env.MEDIA_PROVIDER_ACTIVE === "true" ? "configured" : "unconfigured", configured: env.MEDIA_PROVIDER_ACTIVE === "true", video: false, voice: false });
  }

  if (path === "/api/me" && method === "GET") {
    const user = await requireUser(request, env);
    const profile = await ensureProfile(env, user);
    return json({ user: { id: user.id, name: user.name, email: user.email, image: user.image || null, isAnonymous: Boolean(user.isAnonymous) }, profile });
  }
  if (path === "/api/profile" && method === "GET") {
    const user = await requireUser(request, env);
    const profile = await ensureProfile(env, user);
    const posts = await env.DB.prepare("SELECT id,title,created_at FROM forum_posts WHERE user_id=? AND deleted_at IS NULL ORDER BY created_at DESC LIMIT 20").bind(user.id).all();
    const comments = await env.DB.prepare("SELECT id,post_id,body,created_at FROM forum_comments WHERE user_id=? AND deleted_at IS NULL ORDER BY created_at DESC LIMIT 20").bind(user.id).all();
    const chat = await env.DB.prepare("SELECT m.id,m.body,m.created_at,r.name AS room_name FROM chat_messages m JOIN rooms r ON r.id=m.room_id WHERE m.user_id=? ORDER BY m.created_at DESC LIMIT 20").bind(user.id).all();
    const games = await env.DB.prepare("SELECT game_key,score,played_at FROM game_records WHERE user_id=? ORDER BY played_at DESC LIMIT 30").bind(user.id).all();
    return json({ profile, posts: posts.results, comments: comments.results, chat: chat.results, games: games.results });
  }
  if (path === "/api/profile" && method === "PUT") {
    const user = await requireUser(request, env);
    const body = await readJson<{ nickname?: unknown; bio?: unknown }>(request);
    const nickname = cleanText(body.nickname, 2, 32, "Nickname");
    if (typeof body.bio !== "string" || body.bio.length > 240) throw new HttpError(400, "Bio must be at most 240 characters.");
    const now = nowIso();
    await env.DB.prepare(`INSERT INTO user_profiles(user_id,nickname,bio,created_at,updated_at) VALUES(?,?,?,?,?)
      ON CONFLICT(user_id) DO UPDATE SET nickname=excluded.nickname,bio=excluded.bio,updated_at=excluded.updated_at`)
      .bind(user.id, nickname, body.bio.trim(), now, now).run();
    return json({ ok: true, profile: await ensureProfile(env, { ...user, name: nickname }) });
  }
  if (path === "/api/settings" && method === "GET") {
    const user = await requireUser(request, env);
    const rows = await env.DB.prepare("SELECT setting_key,setting_value FROM user_settings WHERE user_id=?").bind(user.id).all<{ setting_key: string; setting_value: string }>();
    return json({ settings: Object.fromEntries(rows.results.map((row) => [row.setting_key, JSON.parse(row.setting_value)])) });
  }
  if (path === "/api/settings" && method === "PUT") {
    const user = await requireUser(request, env);
    const body = await readJson<{ settings?: Record<string, unknown> }>(request);
    if (!body.settings || typeof body.settings !== "object" || Array.isArray(body.settings) || Object.keys(body.settings).length > 40) throw new HttpError(400, "Invalid settings object.");
    const now = nowIso();
    const statements = Object.entries(body.settings).map(([key, value]) => {
      if (!/^[a-z0-9_.-]{1,64}$/i.test(key)) throw new HttpError(400, "Invalid setting key.");
      const serialized = JSON.stringify(value);
      if (serialized.length > 4096) throw new HttpError(400, "Setting value is too large.");
      return env.DB.prepare(`INSERT INTO user_settings(user_id,setting_key,setting_value,updated_at) VALUES(?,?,?,?)
        ON CONFLICT(user_id,setting_key) DO UPDATE SET setting_value=excluded.setting_value,updated_at=excluded.updated_at`)
        .bind(user.id, key, serialized, now);
    });
    if (statements.length) await env.DB.batch(statements);
    return json({ ok: true });
  }
  if (path === "/api/profile/avatar" && method === "POST") {
    const user = await requireUser(request, env);
    const form = await request.formData();
    const file = form.get("avatar");
    if (!(file instanceof File)) throw new HttpError(400, "Avatar file is required.");
    if (file.size > 2 * 1024 * 1024) throw new HttpError(413, "Avatar must be 2 MB or smaller.");
    const type = file.type.toLowerCase();
    if (!["image/png", "image/jpeg", "image/webp", "image/gif"].includes(type)) throw new HttpError(415, "Use PNG, JPEG, WebP, or GIF.");
    if (!env.AVATARS) throw new HttpError(503, "Avatar storage is not configured.");
    const key = `${user.id}/${crypto.randomUUID()}.${type.split("/")[1].replace("jpeg", "jpg")}`;
    await env.AVATARS.put(key, file.stream(), { httpMetadata: { contentType: type }, customMetadata: { ownerId: user.id } });
    await env.DB.prepare("UPDATE user_profiles SET avatar_key=?,updated_at=? WHERE user_id=?").bind(key, nowIso(), user.id).run();
    return json({ ok: true, avatar: `/api/media/${encodeURIComponent(key)}` });
  }
  if (path.startsWith("/api/media/") && method === "GET") {
    const key = decodeURIComponent(path.slice("/api/media/".length));
    if (!key || key.includes("..") || key.startsWith("/")) throw new HttpError(400, "Invalid media key.");
    const object = await env.AVATARS.get(key);
    if (!object) throw new HttpError(404, "Media not found.");
    const headers = new Headers({ "Cache-Control": "public, max-age=86400", "X-Content-Type-Options": "nosniff" });
    object.writeHttpMetadata(headers);
    return new Response(object.body, { headers });
  }

  if (path === "/api/rooms" && method === "GET") return json({ rooms: await listRooms(env, url.searchParams.get("kind") || undefined) });
  if (path === "/api/rooms" && method === "POST") {
    const user = await requireUser(request, env);
    if (!await rateLimit(env.DB, `${requestKey(request, user.id)}:create-room`, 5, 60_000)) throw new HttpError(429, "Room creation rate limit reached.");
    const body = await readJson<{ name?: unknown; description?: unknown; kind?: unknown; gameKey?: unknown }>(request);
    const name = cleanText(body.name, 3, 48, "Room name");
    const description = typeof body.description === "string" ? body.description.trim().slice(0, 240) : "";
    const kind = body.kind;
    if (!["chat", "space", "game", "voice"].includes(String(kind))) throw new HttpError(400, "Invalid room type.");
    const id = newId();
    const now = nowIso();
    const gameKey = kind === "game" ? (typeof body.gameKey === "string" ? body.gameKey : GAME_KEY) : null;
    const statements = [
      env.DB.prepare("INSERT INTO rooms(id,name,description,kind,game_key,created_by,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)")
        .bind(id, name, description, kind, gameKey, user.id, now, now),
      env.DB.prepare("INSERT INTO room_members(room_id,user_id,role,joined_at) VALUES(?,?,'owner',?)").bind(id, user.id, now)
    ];
    if (kind === "voice") statements.push(env.DB.prepare("INSERT INTO voice_rooms(id,title,description,provider,created_at) VALUES(?,?,?,'unconfigured',?)").bind(id, name, description, now));
    await env.DB.batch(statements);
    return json({ room: { id, name, description, kind, game_key: gameKey } }, 201);
  }
  const roomMatch = path.match(/^\/api\/rooms\/([^/]+)(?:\/(.*))?$/);
  if (roomMatch) {
    const roomId = decodeURIComponent(roomMatch[1]);
    const sub = roomMatch[2] || "";
    const room = await env.DB.prepare("SELECT id,name,description,kind,game_key,visibility,created_by,created_at FROM rooms WHERE id=?").bind(roomId).first<Record<string, unknown>>();
    if (!room || room.visibility !== "public") throw new HttpError(404, "Room not found.");
    if (sub === "" && method === "GET") {
      const members = await env.DB.prepare(`SELECT p.user_id,p.nickname,p.avatar_key,m.role,m.joined_at
        FROM room_members m JOIN user_profiles p ON p.user_id=m.user_id
        WHERE m.room_id=? AND m.banned_at IS NULL ORDER BY m.joined_at ASC LIMIT 100`).bind(roomId).all();
      return json({ room, members: members.results });
    }
    if (sub === "presence" && method === "GET") {
      const stub = env.ROOMS.get(env.ROOMS.idFromName(roomId));
      const response = await stub.fetch(new Request("https://room.internal/presence", { headers: { "X-GOHO-Internal": env.BETTER_AUTH_SECRET || "", "X-GOHO-Room": roomId } }));
      return new Response(response.body, { status: response.status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
    }
    if (sub === "join" && method === "POST") {
      const user = await requireUser(request, env);
      const existing = await env.DB.prepare("SELECT banned_at FROM room_members WHERE room_id=? AND user_id=?").bind(roomId, user.id).first<{ banned_at: string | null }>();
      if (existing?.banned_at) throw new HttpError(403, "You are banned from this room.");
      await env.DB.prepare("INSERT INTO room_members(room_id,user_id,role,joined_at) VALUES(?,?,'member',?) ON CONFLICT(room_id,user_id) DO UPDATE SET banned_at=NULL")
        .bind(roomId, user.id, nowIso()).run();
      return json({ ok: true });
    }
    if (sub === "leave" && method === "POST") {
      const user = await requireUser(request, env);
      const current = await env.DB.prepare("SELECT role FROM room_members WHERE room_id=? AND user_id=?").bind(roomId, user.id).first<{ role: string }>();
      if (current?.role === "owner") {
        const successor = await env.DB.prepare("SELECT user_id FROM room_members WHERE room_id=? AND user_id!=? AND banned_at IS NULL ORDER BY CASE role WHEN 'moderator' THEN 0 ELSE 1 END,joined_at ASC LIMIT 1")
          .bind(roomId, user.id).first<{ user_id: string }>();
        if (successor) await env.DB.prepare("UPDATE room_members SET role='owner' WHERE room_id=? AND user_id=?").bind(roomId, successor.user_id).run();
      }
      await env.DB.prepare("DELETE FROM room_members WHERE room_id=? AND user_id=?").bind(roomId, user.id).run();
      return json({ ok: true });
    }
    if (sub === "messages" && method === "GET") {
      const user = await requireUser(request, env);
      const member = await env.DB.prepare("SELECT 1 FROM room_members WHERE room_id=? AND user_id=? AND banned_at IS NULL").bind(roomId, user.id).first();
      if (!member) throw new HttpError(403, "Join this room to read its chat history.");
      const limit = Math.min(100, Math.max(1, Number(url.searchParams.get("limit") || 40)));
      const before = url.searchParams.get("before");
      const result = before
        ? await env.DB.prepare(`SELECT m.id,m.body,m.created_at,p.user_id,p.nickname,p.avatar_key FROM chat_messages m JOIN user_profiles p ON p.user_id=m.user_id WHERE m.room_id=? AND m.created_at<? ORDER BY m.created_at DESC LIMIT ?`).bind(roomId, before, limit).all()
        : await env.DB.prepare(`SELECT m.id,m.body,m.created_at,p.user_id,p.nickname,p.avatar_key FROM chat_messages m JOIN user_profiles p ON p.user_id=m.user_id WHERE m.room_id=? ORDER BY m.created_at DESC LIMIT ?`).bind(roomId, limit).all();
      return json({ messages: result.results.reverse() });
    }
    if (sub === "ws" && method === "GET") {
      const user = await requireUser(request, env);
      const member = await env.DB.prepare("SELECT 1 FROM room_members WHERE room_id=? AND user_id=? AND banned_at IS NULL").bind(roomId, user.id).first();
      if (!member) throw new HttpError(403, "Join this room before connecting.");
      const headers = new Headers(request.headers);
      headers.set("X-GOHO-Internal", env.BETTER_AUTH_SECRET || "");
      headers.set("X-GOHO-Room", roomId);
      headers.set("X-GOHO-Mode", String(room.kind));
      const stub = env.ROOMS.get(env.ROOMS.idFromName(roomId));
      return stub.fetch(new Request("https://room.internal/ws", { method: "GET", headers }));
    }
    if (sub === "moderation" && method === "POST") {
      const actor = await requireUser(request, env);
      if (!await canModerateRoom(env, actor.id, roomId)) throw new HttpError(403, "Room moderator access required.");
      const body = await readJson<{ userId?: unknown; action?: unknown; minutes?: unknown }>(request);
      if (typeof body.userId !== "string" || body.userId === actor.id) throw new HttpError(400, "Choose another room member.");
      if (body.action === "unmute") {
        await env.DB.prepare("UPDATE room_members SET muted_until=NULL WHERE room_id=? AND user_id=?").bind(roomId, body.userId).run();
      } else if (body.action === "mute") {
        const minutes = Math.min(1440, Math.max(1, Number(body.minutes || 10)));
        const until = new Date(Date.now() + minutes * 60_000).toISOString();
        await env.DB.prepare("UPDATE room_members SET muted_until=? WHERE room_id=? AND user_id=?").bind(until, roomId, body.userId).run();
      } else if (body.action === "ban" || body.action === "unban") {
        const value = body.action === "ban" ? nowIso() : null;
        await env.DB.prepare("UPDATE room_members SET banned_at=? WHERE room_id=? AND user_id=?").bind(value, roomId, body.userId).run();
      } else throw new HttpError(400, "Unknown moderation action.");
      const id = newId();
      await env.DB.prepare("INSERT INTO admin_audit(id,actor_user_id,action,subject_type,subject_id,created_at) VALUES(?,?,?,?,?,?)")
        .bind(id, actor.id, `room:${String(body.action)}`, "user", body.userId, nowIso()).run();
      return json({ ok: true });
    }
    throw new HttpError(404, "Room endpoint not found.");
  }

  if (path === "/api/forum/categories" && method === "GET") {
    const rows = await env.DB.prepare("SELECT id,name,description FROM forum_categories ORDER BY sort_order").all();
    return json({ categories: rows.results });
  }
  if (path === "/api/forum/posts" && method === "GET") {
    const category = url.searchParams.get("category");
    const q = url.searchParams.get("q")?.trim().slice(0, 80);
    const requestedPage = Number(url.searchParams.get("page") || 1);
    const page = Number.isSafeInteger(requestedPage) && requestedPage > 0 ? Math.min(requestedPage, 100_000) : 1;
    const limit = 20;
    const offset = (page - 1) * limit;
    const params: unknown[] = [];
    let where = "p.deleted_at IS NULL";
    if (category) { where += " AND p.category_id=?"; params.push(category); }
    if (q) { where += " AND (p.title LIKE ? OR p.body LIKE ?)"; params.push(`%${q}%`, `%${q}%`); }
    const result = await env.DB.prepare(`SELECT p.id,p.category_id,p.title,substr(p.body,1,300) AS excerpt,p.created_at,p.updated_at,
      u.id AS user_id,COALESCE(up.nickname,u.name) AS nickname,up.avatar_key,
      (SELECT COUNT(*) FROM forum_comments c WHERE c.post_id=p.id AND c.deleted_at IS NULL) AS comment_count,
      (SELECT COUNT(*) FROM post_likes l WHERE l.post_id=p.id) AS like_count
      FROM forum_posts p JOIN "user" u ON u.id=p.user_id LEFT JOIN user_profiles up ON up.user_id=u.id
      WHERE ${where} ORDER BY p.created_at DESC LIMIT ? OFFSET ?`).bind(...params, limit, offset).all();
    const total = await env.DB.prepare(`SELECT COUNT(*) AS count FROM forum_posts p WHERE ${where}`).bind(...params).first<{ count: number }>();
    const pages = Math.max(1, Math.ceil((total?.count || 0) / limit));
    return json({ posts: result.results, page, pageSize: limit, pages, total: total?.count || 0 });
  }
  if (path === "/api/forum/posts" && method === "POST") {
    const user = await requireUser(request, env);
    if (!await rateLimit(env.DB, `${requestKey(request, user.id)}:post`, 5, 60_000)) throw new HttpError(429, "Posting too quickly.");
    const body = await readJson<{ categoryId?: unknown; title?: unknown; body?: unknown }>(request);
    const categoryId = cleanText(body.categoryId, 1, 48, "Category");
    const title = cleanText(body.title, 4, 120, "Title");
    const content = cleanText(body.body, 1, 20_000, "Post");
    const category = await env.DB.prepare("SELECT id FROM forum_categories WHERE id=?").bind(categoryId).first();
    if (!category) throw new HttpError(400, "Unknown forum category.");
    const id = newId(); const now = nowIso();
    await ensureProfile(env, user);
    await env.DB.prepare("INSERT INTO forum_posts(id,category_id,user_id,title,body,created_at,updated_at) VALUES(?,?,?,?,?,?,?)")
      .bind(id, categoryId, user.id, title, content, now, now).run();
    return json({ id }, 201);
  }
  const postMatch = path.match(/^\/api\/forum\/posts\/([^/]+)(?:\/(.*))?$/);
  if (postMatch) {
    const postId = decodeURIComponent(postMatch[1]);
    const sub = postMatch[2] || "";
    const post = await env.DB.prepare(`SELECT p.*,COALESCE(up.nickname,u.name) AS nickname,up.avatar_key,
      (SELECT COUNT(*) FROM post_likes l WHERE l.post_id=p.id) AS like_count
      FROM forum_posts p JOIN "user" u ON u.id=p.user_id LEFT JOIN user_profiles up ON up.user_id=u.id
      WHERE p.id=? AND p.deleted_at IS NULL`).bind(postId).first<Record<string, unknown>>();
    if (!post) throw new HttpError(404, "Post not found.");
    if (sub === "" && method === "GET") {
      const comments = await env.DB.prepare(`SELECT c.id,c.parent_id,c.body,c.created_at,c.updated_at,c.user_id,
        COALESCE(p.nickname,u.name) AS nickname,p.avatar_key FROM forum_comments c JOIN "user" u ON u.id=c.user_id
        LEFT JOIN user_profiles p ON p.user_id=u.id WHERE c.post_id=? AND c.deleted_at IS NULL ORDER BY c.created_at ASC LIMIT 500`)
        .bind(postId).all();
      return json({ post, comments: comments.results });
    }
    if (sub === "" && method === "PUT") {
      const user = await requireUser(request, env);
      const profile = await ensureProfile(env, user);
      if (post.user_id !== user.id && profile?.role !== "admin") throw new HttpError(403, "You can only edit your own post.");
      const body = await readJson<{ title?: unknown; body?: unknown; categoryId?: unknown }>(request);
      const title = cleanText(body.title, 4, 120, "Title");
      const content = cleanText(body.body, 1, 20_000, "Post");
      const categoryId = cleanText(body.categoryId, 1, 48, "Category");
      await env.DB.prepare("UPDATE forum_posts SET title=?,body=?,category_id=?,updated_at=? WHERE id=?")
        .bind(title, content, categoryId, nowIso(), postId).run();
      return json({ ok: true });
    }
    if (sub === "" && method === "DELETE") {
      const user = await requireUser(request, env);
      const profile = await ensureProfile(env, user);
      if (post.user_id !== user.id && profile?.role !== "admin") throw new HttpError(403, "You can only delete your own post.");
      await env.DB.prepare("UPDATE forum_posts SET deleted_at=?,updated_at=? WHERE id=?").bind(nowIso(), nowIso(), postId).run();
      return json({ ok: true });
    }
    if (sub === "comments" && method === "POST") {
      const user = await requireUser(request, env);
      if (!await rateLimit(env.DB, `${requestKey(request, user.id)}:comment`, 12, 60_000)) throw new HttpError(429, "Commenting too quickly.");
      const body = await readJson<{ body?: unknown; parentId?: unknown }>(request);
      const content = cleanText(body.body, 1, 5000, "Comment");
      const parentId = typeof body.parentId === "string" ? body.parentId : null;
      if (parentId) {
        const parent = await env.DB.prepare("SELECT id FROM forum_comments WHERE id=? AND post_id=? AND deleted_at IS NULL").bind(parentId, postId).first();
        if (!parent) throw new HttpError(400, "Reply target is not in this post.");
      }
      await ensureProfile(env, user);
      const id = newId(); const now = nowIso();
      await env.DB.prepare("INSERT INTO forum_comments(id,post_id,parent_id,user_id,body,created_at,updated_at) VALUES(?,?,?,?,?,?,?)")
        .bind(id, postId, parentId, user.id, content, now, now).run();
      return json({ id }, 201);
    }
    if (sub === "like" && method === "POST") {
      const user = await requireUser(request, env);
      const existing = await env.DB.prepare("SELECT 1 FROM post_likes WHERE post_id=? AND user_id=?").bind(postId, user.id).first();
      if (existing) await env.DB.prepare("DELETE FROM post_likes WHERE post_id=? AND user_id=?").bind(postId, user.id).run();
      else await env.DB.prepare("INSERT INTO post_likes(post_id,user_id,created_at) VALUES(?,?,?)").bind(postId, user.id, nowIso()).run();
      return json({ liked: !existing });
    }
    if (sub === "report" && method === "POST") {
      const user = await requireUser(request, env);
      const body = await readJson<{ reason?: unknown }>(request);
      const reason = cleanText(body.reason, 4, 500, "Reason");
      await env.DB.prepare("INSERT INTO reports(id,reporter_user_id,target_type,target_id,reason,created_at) VALUES(?,?,'post',?,?,?)")
        .bind(newId(), user.id, postId, reason, nowIso()).run();
      return json({ ok: true }, 201);
    }
    throw new HttpError(404, "Forum endpoint not found.");
  }
  const commentMatch = path.match(/^\/api\/forum\/comments\/([^/]+)$/);
  if (commentMatch && (method === "PUT" || method === "DELETE")) {
    const user = await requireUser(request, env);
    const id = decodeURIComponent(commentMatch[1]);
    const comment = await env.DB.prepare("SELECT user_id FROM forum_comments WHERE id=? AND deleted_at IS NULL").bind(id).first<{ user_id: string }>();
    if (!comment) throw new HttpError(404, "Comment not found.");
    const profile = await ensureProfile(env, user);
    if (comment.user_id !== user.id && profile?.role !== "admin") throw new HttpError(403, "You can only edit your own comment.");
    if (method === "DELETE") await env.DB.prepare("UPDATE forum_comments SET deleted_at=?,updated_at=? WHERE id=?").bind(nowIso(), nowIso(), id).run();
    else {
      const body = await readJson<{ body?: unknown }>(request);
      const content = cleanText(body.body, 1, 5000, "Comment");
      await env.DB.prepare("UPDATE forum_comments SET body=?,updated_at=? WHERE id=?").bind(content, nowIso(), id).run();
    }
    return json({ ok: true });
  }

  if (path === "/api/games/history" && method === "GET") {
    const user = await requireUser(request, env);
    const rows = await env.DB.prepare(`SELECT gr.id,gr.game_key,gr.score,gr.played_at,r.name AS room_name
      FROM game_records gr JOIN rooms r ON r.id=gr.room_id WHERE gr.user_id=? ORDER BY gr.played_at DESC LIMIT 50`).bind(user.id).all();
    return json({ records: rows.results });
  }

  if (path === "/api/live/rooms" && method === "GET") {
    const result = await env.DB.prepare(`SELECT l.id,l.title,l.description,l.status,l.provider,l.created_at,
      COALESCE(p.nickname,u.name) AS host_name FROM live_rooms l JOIN "user" u ON u.id=l.host_user_id
      LEFT JOIN user_profiles p ON p.user_id=u.id ORDER BY l.created_at DESC LIMIT 100`).all();
    return json({ rooms: result.results, media: { configured: env.MEDIA_PROVIDER_ACTIVE === "true" } });
  }
  if (path === "/api/live/rooms" && method === "POST") {
    const user = await requireUser(request, env);
    const body = await readJson<{ title?: unknown; description?: unknown }>(request);
    const title = cleanText(body.title, 3, 80, "Title");
    const description = typeof body.description === "string" ? body.description.trim().slice(0, 500) : "";
    const id = newId(); const now = nowIso();
    await env.DB.prepare("INSERT INTO live_rooms(id,title,description,host_user_id,status,provider,created_at,updated_at) VALUES(?,?,?,?,'offline','unconfigured',?,?)")
      .bind(id, title, description, user.id, now, now).run();
    return json({ id, mediaConfigured: false }, 201);
  }
  const liveStart = path.match(/^\/api\/live\/rooms\/([^/]+)\/start$/);
  if (liveStart && method === "POST") {
    const user = await requireUser(request, env);
    const room = await env.DB.prepare("SELECT host_user_id FROM live_rooms WHERE id=?").bind(decodeURIComponent(liveStart[1])).first<{ host_user_id: string }>();
    if (!room) throw new HttpError(404, "Live room not found.");
    if (room.host_user_id !== user.id) throw new HttpError(403, "Only the host can start this room.");
    if (env.MEDIA_PROVIDER_ACTIVE !== "true") throw new HttpError(503, "Media provider is not configured. No live stream has started.");
    throw new HttpError(501, "The configured provider adapter is not implemented yet.");
  }
  if (path === "/api/voice/rooms" && method === "GET") {
    const result = await env.DB.prepare("SELECT id,title,description,provider,created_at FROM voice_rooms ORDER BY created_at ASC").all();
    return json({ rooms: result.results, media: { configured: env.MEDIA_PROVIDER_ACTIVE === "true" } });
  }
  const voiceRoomMatch = path.match(/^\/api\/voice\/rooms\/([^/]+)$/);
  if (voiceRoomMatch && method === "GET") {
    const id = decodeURIComponent(voiceRoomMatch[1]);
    const room = await env.DB.prepare("SELECT id,title,description,provider,created_at FROM voice_rooms WHERE id=?").bind(id).first<Record<string, unknown>>();
    if (!room) throw new HttpError(404, "Voice room not found.");
    const stub = env.ROOMS.get(env.ROOMS.idFromName(id));
    const presenceResponse = await stub.fetch(new Request("https://room.internal/presence", { headers: { "X-GOHO-Internal": env.BETTER_AUTH_SECRET || "", "X-GOHO-Room": id } }));
    const presence = await presenceResponse.json() as { onlineCount?: number; users?: unknown[] };
    const user = await getSessionUser(request, env);
    const member = user ? await env.DB.prepare("SELECT 1 FROM room_members WHERE room_id=? AND user_id=? AND banned_at IS NULL").bind(id, user.id).first() : null;
    return json({ room, participants: presence.users || [], participantCount: presence.onlineCount || 0, joined: Boolean(member), media: { configured: env.MEDIA_PROVIDER_ACTIVE === "true" } });
  }
  const voiceJoin = path.match(/^\/api\/voice\/rooms\/([^/]+)\/join$/);
  if (voiceJoin && method === "POST") {
    const user = await requireUser(request, env);
    const id = decodeURIComponent(voiceJoin[1]);
    const room = await env.DB.prepare("SELECT id FROM voice_rooms WHERE id=?").bind(id).first();
    if (!room) throw new HttpError(404, "Voice room not found.");
    await env.DB.prepare("INSERT INTO room_members(room_id,user_id,role,joined_at) VALUES(?,?,'member',?) ON CONFLICT(room_id,user_id) DO UPDATE SET banned_at=NULL")
      .bind(id, user.id, nowIso()).run();
    return json({ joined: true, mediaConfigured: env.MEDIA_PROVIDER_ACTIVE === "true", message: "Room presence joined; voice transmission is not configured." });
  }
  const voiceLeave = path.match(/^\/api\/voice\/rooms\/([^/]+)\/leave$/);
  if (voiceLeave && method === "POST") {
    const user = await requireUser(request, env);
    await env.DB.prepare("DELETE FROM room_members WHERE room_id=? AND user_id=?").bind(decodeURIComponent(voiceLeave[1]), user.id).run();
    return json({ left: true });
  }

  if (path === "/api/admin/stats" && method === "GET") {
    await requireAdmin(request, env);
    const [users, rooms, posts, reports] = await Promise.all([
      env.DB.prepare('SELECT COUNT(*) AS n FROM "user"').first<{ n: number }>(),
      env.DB.prepare("SELECT COUNT(*) AS n FROM rooms").first<{ n: number }>(),
      env.DB.prepare("SELECT COUNT(*) AS n FROM forum_posts WHERE deleted_at IS NULL").first<{ n: number }>(),
      env.DB.prepare("SELECT COUNT(*) AS n FROM reports WHERE status='open'").first<{ n: number }>()
    ]);
    return json({ users: users?.n || 0, rooms: rooms?.n || 0, posts: posts?.n || 0, openReports: reports?.n || 0 });
  }
  if (path === "/api/admin/users" && method === "GET") {
    await requireAdmin(request, env);
    const users = await env.DB.prepare(`SELECT u.id,u.name,u.email,u.isAnonymous,u.createdAt,p.nickname,p.role,p.status,p.avatar_key
      FROM "user" u LEFT JOIN user_profiles p ON p.user_id=u.id ORDER BY u.createdAt DESC LIMIT 200`).all();
    return json({ users: users.results });
  }
  if (path === "/api/admin/rooms" && method === "GET") {
    await requireAdmin(request, env);
    return json({ rooms: await listRooms(env) });
  }
  if (path === "/api/admin/reports" && method === "GET") {
    await requireAdmin(request, env);
    const rows = await env.DB.prepare("SELECT * FROM reports ORDER BY CASE status WHEN 'open' THEN 0 ELSE 1 END,created_at DESC LIMIT 200").all();
    return json({ reports: rows.results });
  }
  const adminUserMatch = path.match(/^\/api\/admin\/users\/([^/]+)\/status$/);
  if (adminUserMatch && method === "PATCH") {
    const actor = await requireAdmin(request, env);
    const targetId = decodeURIComponent(adminUserMatch[1]);
    if (targetId === actor.id) throw new HttpError(400, "You cannot change your own administrator status here.");
    const body = await readJson<{ status?: unknown }>(request);
    if (body.status !== "active" && body.status !== "banned") throw new HttpError(400, "Status must be active or banned.");
    const exists = await env.DB.prepare('SELECT id FROM "user" WHERE id=?').bind(targetId).first();
    if (!exists) throw new HttpError(404, "User not found.");
    await ensureProfile(env, { id: targetId, name: "Member", email: "" });
    const now = nowIso();
    await env.DB.batch([
      env.DB.prepare("UPDATE user_profiles SET status=?,updated_at=? WHERE user_id=?").bind(body.status, now, targetId),
      env.DB.prepare("INSERT INTO admin_audit(id,actor_user_id,action,subject_type,subject_id,details,created_at) VALUES(?,?,?,?,?,?,?)")
        .bind(newId(), actor.id, `user:${body.status}`, "user", targetId, "{}", now)
    ]);
    return json({ ok: true });
  }
  if (path === "/api/admin/reports/review" && method === "POST") {
    const actor = await requireAdmin(request, env);
    const body = await readJson<{ reportId?: unknown; status?: unknown }>(request);
    if (typeof body.reportId !== "string" || !["reviewing", "closed"].includes(String(body.status))) throw new HttpError(400, "Invalid report update.");
    const now = nowIso();
    await env.DB.batch([
      env.DB.prepare("UPDATE reports SET status=?,reviewed_by=?,reviewed_at=? WHERE id=?").bind(body.status, actor.id, now, body.reportId),
      env.DB.prepare("INSERT INTO admin_audit(id,actor_user_id,action,subject_type,subject_id,created_at) VALUES(?,?,?,?,?,?)")
        .bind(newId(), actor.id, `report:${String(body.status)}`, "report", body.reportId, now)
    ]);
    return json({ ok: true });
  }

  return json({ error: "Not found." }, 404);
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const origin = request.headers.get("Origin");
    const allowed = new Set([
      "http://localhost:4173", "http://127.0.0.1:4173", "http://localhost:8787", "http://127.0.0.1:8787",
      "https://goho.party", "https://www.goho.party",
      ...(env.FRONTEND_ORIGINS || "").split(",").map((item) => item.trim()).filter(Boolean)
    ]);
    if (origin && !allowed.has(origin)) return json({ error: "Origin not allowed." }, 403);
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders(request, env) });
    if (request.headers.get("Upgrade")?.toLowerCase() === "websocket" && !origin) return json({ error: "WebSocket Origin is required." }, 403);
    try {
      const response = await api(request, env);
      if (response.status === 101) return response;
      return withCors(response, request, env);
    } catch (error) {
      if (error instanceof HttpError) return withCors(json({ error: error.message }, error.status), request, env);
      console.error("GOHO PARTY API error", error);
      return withCors(json({ error: "Internal server error." }, 500), request, env);
    }
  }
} satisfies ExportedHandler<Env>;
