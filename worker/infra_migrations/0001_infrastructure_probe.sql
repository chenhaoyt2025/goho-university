CREATE TABLE IF NOT EXISTS __goho_infrastructure_probe (
  probe_id TEXT PRIMARY KEY NOT NULL,
  probe_value TEXT NOT NULL,
  created_at TEXT NOT NULL
);
