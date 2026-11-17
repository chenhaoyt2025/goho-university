CREATE TABLE IF NOT EXISTS public_chat_messages (
  id TEXT PRIMARY KEY NOT NULL,
  sender_id TEXT NOT NULL,
  sender_name TEXT NOT NULL,
  body TEXT NOT NULL CHECK(length(body) BETWEEN 1 AND 300),
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS public_chat_messages_time_idx
  ON public_chat_messages(created_at DESC, id DESC);
