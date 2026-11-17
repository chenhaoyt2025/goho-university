import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  plugins: [cloudflareTest(async () => {
    const migrations = await readD1Migrations(path.join(import.meta.dirname, "migrations"));
    return {
      wrangler: { configPath: "./wrangler.jsonc" },
      miniflare: {
        bindings: {
          BETTER_AUTH_SECRET: "local-test-secret-only-32-characters-minimum",
          BETTER_AUTH_URL: "http://localhost:8787",
          FRONTEND_ORIGINS: "http://localhost:4173",
          TEST_MIGRATIONS: migrations
        }
      }
    };
  })],
  test: { include: ["test/**/*.test.ts"], setupFiles: ["./test/apply-migrations.ts"] }
});
