import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  plugins: [cloudflareTest(async () => {
    const migrations = await readD1Migrations(path.join(import.meta.dirname, "infra_migrations"));
    return {
      wrangler: { configPath: "./wrangler.jsonc" },
      miniflare: {
        bindings: {
          GOHO_TEST_SECRET: "local-infra-test-secret",
          TEST_MIGRATIONS: migrations
        }
      }
    };
  })],
  test: { include: ["test/infra.test.ts", "test/cat-clash-physics.test.ts"], setupFiles: ["./test/infra-apply-migrations.ts"] }
});
