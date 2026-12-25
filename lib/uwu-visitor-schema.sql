-- Applied once to UWU_DEMO_DB by the site owner before enabling the endpoint.
-- Stores only a digest of a random, first-party browser token. No IP/UA/time.
CREATE TABLE IF NOT EXISTS uwu_visitors_v1 (
  visitor_digest TEXT PRIMARY KEY CHECK(length(visitor_digest)=64)
) WITHOUT ROWID;
