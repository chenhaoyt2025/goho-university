import { spawnSync } from "node:child_process";

const email = process.argv[2]?.trim();
if (!email || !/^[^\s'";]+@[^\s'";]+\.[^\s'";]+$/.test(email)) {
  console.error("Usage: npm run admin:grant:local -- account@example.com");
  process.exit(2);
}
const sql = `UPDATE user_profiles SET role='admin',updated_at=datetime('now') WHERE user_id IN (SELECT id FROM "user" WHERE email='${email}')`;
const result = spawnSync("npx", ["wrangler", "d1", "execute", "goho-party-test", "--local", "--command", sql, "--config", "wrangler.jsonc"], { stdio: "inherit" });
if (result.error) throw result.error;
if (result.status !== 0) process.exit(result.status || 1);
