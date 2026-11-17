import { betterAuth } from "better-auth";
import { anonymous } from "better-auth/plugins";
import type { Env, SessionUser } from "./env";

const localOrigins = [
  "http://localhost:4173",
  "http://127.0.0.1:4173",
  "http://localhost:8787",
  "http://127.0.0.1:8787",
  "https://goho.party",
  "https://www.goho.party"
];

function migrateGuestRecords(db: D1Database, anonymousUser: { id: string; name?: string }, newUser: { id: string; name?: string }) {
  const from = anonymousUser.id;
  const to = newUser.id;
  const now = new Date().toISOString();
  return db.batch([
    db.prepare(`INSERT INTO user_profiles(user_id,nickname,avatar_key,bio,role,created_at,updated_at)
      VALUES(?,?,NULL,'','member',?,?)
      ON CONFLICT(user_id) DO UPDATE SET
        nickname=CASE WHEN user_profiles.nickname='' THEN excluded.nickname ELSE user_profiles.nickname END,
        updated_at=excluded.updated_at`)
      .bind(to, anonymousUser.name || newUser.name || "GOHO Guest", now, now),
    db.prepare("UPDATE chat_messages SET user_id=? WHERE user_id=?").bind(to, from),
    db.prepare("UPDATE forum_posts SET user_id=? WHERE user_id=?").bind(to, from),
    db.prepare("UPDATE forum_comments SET user_id=? WHERE user_id=?").bind(to, from),
    db.prepare(`INSERT OR IGNORE INTO post_likes(post_id,user_id,created_at)
      SELECT post_id,?,created_at FROM post_likes WHERE user_id=?`).bind(to, from),
    db.prepare("DELETE FROM post_likes WHERE user_id=?").bind(from),
    db.prepare(`INSERT OR IGNORE INTO room_members(room_id,user_id,role,joined_at,muted_until,banned_at)
      SELECT room_id,?,role,joined_at,muted_until,banned_at FROM room_members WHERE user_id=?`).bind(to, from),
    db.prepare(`UPDATE room_members SET role=CASE WHEN role='owner' THEN role ELSE
      (SELECT role FROM room_members old WHERE old.room_id=room_members.room_id AND old.user_id=?) END,
      muted_until=COALESCE(muted_until,(SELECT muted_until FROM room_members old WHERE old.room_id=room_members.room_id AND old.user_id=?)),
      banned_at=COALESCE(banned_at,(SELECT banned_at FROM room_members old WHERE old.room_id=room_members.room_id AND old.user_id=?))
      WHERE user_id=? AND EXISTS(SELECT 1 FROM room_members old WHERE old.room_id=room_members.room_id AND old.user_id=?)`)
      .bind(from, from, from, to, from),
    db.prepare("DELETE FROM room_members WHERE user_id=?").bind(from),
    db.prepare("UPDATE rooms SET created_by=? WHERE created_by=?").bind(to, from),
    db.prepare("UPDATE live_rooms SET host_user_id=? WHERE host_user_id=?").bind(to, from),
    db.prepare("UPDATE reports SET reporter_user_id=? WHERE reporter_user_id=?").bind(to, from),
    db.prepare("UPDATE reports SET reviewed_by=? WHERE reviewed_by=?").bind(to, from),
    db.prepare("UPDATE admin_audit SET actor_user_id=? WHERE actor_user_id=?").bind(to, from),
    db.prepare("UPDATE game_records SET user_id=? WHERE user_id=?").bind(to, from),
    db.prepare(`INSERT INTO game_scores(session_id,user_id,score,updated_at)
      SELECT session_id,?,score,updated_at FROM game_scores WHERE user_id=?
      ON CONFLICT(session_id,user_id) DO UPDATE SET score=game_scores.score+excluded.score,updated_at=excluded.updated_at`)
      .bind(to, from),
    db.prepare("DELETE FROM game_scores WHERE user_id=?").bind(from),
    db.prepare(`INSERT INTO user_settings(user_id,setting_key,setting_value,updated_at)
      SELECT ?,setting_key,setting_value,updated_at FROM user_settings WHERE user_id=?
      ON CONFLICT(user_id,setting_key) DO UPDATE SET setting_value=excluded.setting_value,updated_at=excluded.updated_at`)
      .bind(to, from),
    db.prepare("DELETE FROM user_settings WHERE user_id=?").bind(from),
    db.prepare(`INSERT INTO user_profiles(user_id,nickname,avatar_key,bio,role,created_at,updated_at)
      SELECT ?,nickname,avatar_key,bio,'member',created_at,? FROM user_profiles WHERE user_id=?
      ON CONFLICT(user_id) DO UPDATE SET
        nickname=excluded.nickname,
        avatar_key=COALESCE(excluded.avatar_key,user_profiles.avatar_key),
        bio=CASE WHEN excluded.bio='' THEN user_profiles.bio ELSE excluded.bio END,
        updated_at=excluded.updated_at`)
      .bind(to, now, from),
    db.prepare("DELETE FROM user_profiles WHERE user_id=?").bind(from)
  ]);
}

export function authFor(env: Env) {
  const secret = env.BETTER_AUTH_SECRET;
  if (!secret || secret.length < 32) throw new Error("BETTER_AUTH_SECRET must be set to a 32+ character Cloudflare Secret.");
  const auth = betterAuth({
    database: env.DB,
    secret,
    baseURL: env.BETTER_AUTH_URL || "http://127.0.0.1:8787",
    basePath: "/api/auth",
    trustedOrigins: [...localOrigins, ...(env.FRONTEND_ORIGINS || "").split(",").map((value) => value.trim()).filter(Boolean)],
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 10,
      autoSignIn: true
    },
    plugins: [
      anonymous({
        generateName: () => `Guest-${crypto.randomUUID().slice(0, 5).toUpperCase()}`,
        onLinkAccount: async ({ anonymousUser, newUser }) => {
          await migrateGuestRecords(env.DB, anonymousUser.user, newUser.user);
        }
      })
    ]
  });
  return auth;
}

export async function getSessionUser(request: Request, env: Env) {
  const session = await authFor(env).api.getSession({ headers: request.headers });
  return session?.user as (SessionUser & { isAnonymous?: boolean }) | undefined;
}
