PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS "user" (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  emailVerified INTEGER NOT NULL DEFAULT 0,
  image TEXT,
  createdAt INTEGER NOT NULL,
  updatedAt INTEGER NOT NULL,
  isAnonymous INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS session (
  id TEXT PRIMARY KEY NOT NULL,
  expiresAt INTEGER NOT NULL,
  token TEXT NOT NULL UNIQUE,
  createdAt INTEGER NOT NULL,
  updatedAt INTEGER NOT NULL,
  ipAddress TEXT,
  userAgent TEXT,
  userId TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS session_user_idx ON session(userId);
CREATE TABLE IF NOT EXISTS account (
  id TEXT PRIMARY KEY NOT NULL,
  accountId TEXT NOT NULL,
  providerId TEXT NOT NULL,
  userId TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  accessToken TEXT,
  refreshToken TEXT,
  idToken TEXT,
  accessTokenExpiresAt INTEGER,
  refreshTokenExpiresAt INTEGER,
  scope TEXT,
  password TEXT,
  createdAt INTEGER NOT NULL,
  updatedAt INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS account_user_idx ON account(userId);
CREATE TABLE IF NOT EXISTS verification (
  id TEXT PRIMARY KEY NOT NULL,
  identifier TEXT NOT NULL,
  value TEXT NOT NULL,
  expiresAt INTEGER NOT NULL,
  createdAt INTEGER,
  updatedAt INTEGER
);
CREATE INDEX IF NOT EXISTS verification_identifier_idx ON verification(identifier);

CREATE TABLE IF NOT EXISTS user_profiles (
  user_id TEXT PRIMARY KEY NOT NULL REFERENCES "user"(id) ON DELETE RESTRICT,
  nickname TEXT NOT NULL,
  avatar_key TEXT,
  bio TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL DEFAULT 'member' CHECK(role IN ('member','admin')),
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','banned')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS user_settings (
  user_id TEXT NOT NULL REFERENCES "user"(id) ON DELETE RESTRICT,
  setting_key TEXT NOT NULL,
  setting_value TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY(user_id, setting_key)
);

CREATE TABLE IF NOT EXISTS rooms (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  kind TEXT NOT NULL CHECK(kind IN ('chat','space','game','voice')),
  game_key TEXT,
  visibility TEXT NOT NULL DEFAULT 'public' CHECK(visibility IN ('public','private')),
  created_by TEXT REFERENCES "user"(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS rooms_public_kind_idx ON rooms(visibility, kind, created_at);
CREATE TABLE IF NOT EXISTS room_members (
  room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES "user"(id) ON DELETE RESTRICT,
  role TEXT NOT NULL DEFAULT 'member' CHECK(role IN ('member','moderator','owner')),
  joined_at TEXT NOT NULL,
  muted_until TEXT,
  banned_at TEXT,
  PRIMARY KEY(room_id, user_id)
);
CREATE INDEX IF NOT EXISTS room_members_user_idx ON room_members(user_id, joined_at DESC);
CREATE TABLE IF NOT EXISTS chat_messages (
  id TEXT PRIMARY KEY NOT NULL,
  room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES "user"(id) ON DELETE RESTRICT,
  body TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS chat_room_time_idx ON chat_messages(room_id, created_at DESC, id DESC);

CREATE TABLE IF NOT EXISTS forum_categories (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL UNIQUE,
  description TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS forum_posts (
  id TEXT PRIMARY KEY NOT NULL,
  category_id TEXT NOT NULL REFERENCES forum_categories(id) ON DELETE RESTRICT,
  user_id TEXT NOT NULL REFERENCES "user"(id) ON DELETE RESTRICT,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT
);
CREATE INDEX IF NOT EXISTS forum_posts_feed_idx ON forum_posts(category_id, deleted_at, created_at DESC);
CREATE INDEX IF NOT EXISTS forum_posts_author_idx ON forum_posts(user_id, created_at DESC);
CREATE TABLE IF NOT EXISTS forum_comments (
  id TEXT PRIMARY KEY NOT NULL,
  post_id TEXT NOT NULL REFERENCES forum_posts(id) ON DELETE CASCADE,
  parent_id TEXT REFERENCES forum_comments(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES "user"(id) ON DELETE RESTRICT,
  body TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT
);
CREATE INDEX IF NOT EXISTS forum_comments_post_idx ON forum_comments(post_id, created_at ASC);
CREATE TABLE IF NOT EXISTS post_likes (
  post_id TEXT NOT NULL REFERENCES forum_posts(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES "user"(id) ON DELETE RESTRICT,
  created_at TEXT NOT NULL,
  PRIMARY KEY(post_id, user_id)
);

CREATE TABLE IF NOT EXISTS game_sessions (
  id TEXT PRIMARY KEY NOT NULL,
  room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  game_key TEXT NOT NULL,
  started_at TEXT NOT NULL,
  ended_at TEXT
);
CREATE INDEX IF NOT EXISTS game_sessions_room_idx ON game_sessions(room_id, started_at DESC);
CREATE TABLE IF NOT EXISTS game_scores (
  session_id TEXT NOT NULL REFERENCES game_sessions(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES "user"(id) ON DELETE RESTRICT,
  score INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL,
  PRIMARY KEY(session_id, user_id)
);
CREATE INDEX IF NOT EXISTS game_scores_user_idx ON game_scores(user_id, updated_at DESC);
CREATE TABLE IF NOT EXISTS game_records (
  id TEXT PRIMARY KEY NOT NULL,
  session_id TEXT NOT NULL REFERENCES game_sessions(id) ON DELETE CASCADE,
  room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES "user"(id) ON DELETE RESTRICT,
  game_key TEXT NOT NULL,
  score INTEGER NOT NULL,
  played_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS game_records_user_idx ON game_records(user_id, played_at DESC);

CREATE TABLE IF NOT EXISTS live_rooms (
  id TEXT PRIMARY KEY NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  host_user_id TEXT NOT NULL REFERENCES "user"(id) ON DELETE RESTRICT,
  status TEXT NOT NULL DEFAULT 'offline' CHECK(status IN ('offline','live','ended')),
  provider TEXT NOT NULL DEFAULT 'unconfigured',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS live_rooms_status_idx ON live_rooms(status, created_at DESC);
CREATE TABLE IF NOT EXISTS voice_rooms (
  id TEXT PRIMARY KEY NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  provider TEXT NOT NULL DEFAULT 'unconfigured',
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS reports (
  id TEXT PRIMARY KEY NOT NULL,
  reporter_user_id TEXT NOT NULL REFERENCES "user"(id) ON DELETE RESTRICT,
  target_type TEXT NOT NULL CHECK(target_type IN ('user','post','comment','message','room')),
  target_id TEXT NOT NULL,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','reviewing','closed')),
  created_at TEXT NOT NULL,
  reviewed_by TEXT REFERENCES "user"(id) ON DELETE SET NULL,
  reviewed_at TEXT
);
CREATE INDEX IF NOT EXISTS reports_status_idx ON reports(status, created_at DESC);
CREATE TABLE IF NOT EXISTS admin_audit (
  id TEXT PRIMARY KEY NOT NULL,
  actor_user_id TEXT NOT NULL REFERENCES "user"(id) ON DELETE RESTRICT,
  action TEXT NOT NULL,
  subject_type TEXT NOT NULL,
  subject_id TEXT NOT NULL,
  details TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS rate_limits (
  bucket_key TEXT PRIMARY KEY NOT NULL,
  window_start INTEGER NOT NULL,
  request_count INTEGER NOT NULL
);

INSERT OR IGNORE INTO forum_categories(id, name, description, sort_order) VALUES
  ('general','General','GOHO and creative technology conversations',1),
  ('modules','Modules','Eurorack modules, pedals and firmware',2),
  ('showcase','Showcase','Share music, patches and projects',3);
INSERT OR IGNORE INTO rooms(id,name,description,kind,visibility,created_at,updated_at) VALUES
  ('lobby','GOHO Lobby','Public community chat room','chat','public',datetime('now'),datetime('now')),
  ('social-space','Social Space','Shared 2D hangout space','space','public',datetime('now'),datetime('now')),
  ('coin-hunt','GOHO Coin Hunt','Multiplayer coin collection test room','game','public',datetime('now'),datetime('now'));
INSERT OR IGNORE INTO rooms(id,name,description,kind,visibility,created_at,updated_at) VALUES
  ('chat-01','Patch Lab','Public GOHO chat room','chat','public',datetime('now'),datetime('now')),
  ('chat-02','Eurorack Workshop','Public GOHO chat room','chat','public',datetime('now'),datetime('now')),
  ('chat-03','Pedal Bench','Public GOHO chat room','chat','public',datetime('now'),datetime('now')),
  ('chat-04','Sound Design','Public GOHO chat room','chat','public',datetime('now'),datetime('now')),
  ('chat-05','Showcase','Public GOHO chat room','chat','public',datetime('now'),datetime('now')),
  ('chat-06','Firmware Talk','Public GOHO chat room','chat','public',datetime('now'),datetime('now')),
  ('chat-07','VST and Apps','Public GOHO chat room','chat','public',datetime('now'),datetime('now')),
  ('chat-08','Max MSP','Public GOHO chat room','chat','public',datetime('now'),datetime('now')),
  ('chat-09','Off Topic','Public GOHO chat room','chat','public',datetime('now'),datetime('now')),
  ('voice-lounge','Voice Lounge','Voice room presence only; media provider is not configured','voice','public',datetime('now'),datetime('now'));
INSERT OR IGNORE INTO voice_rooms(id,title,description,provider,created_at) VALUES
  ('voice-lounge','Voice Lounge','Voice interface preview; media provider is not configured','unconfigured',datetime('now'));
