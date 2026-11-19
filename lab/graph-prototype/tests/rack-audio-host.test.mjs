import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { GohoRackAudioHost } from "../rack-audio-host.mjs";

test("Rack audio host verifies its pinned manifest and every runtime asset", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input) => {
    const url = input instanceof URL ? input : new URL(input);
    const bytes = await readFile(fileURLToPath(url));
    return new Response(bytes, { status: 200 });
  };
  try {
    const states = [];
    const host = new GohoRackAudioHost({ onStatus: (state) => states.push(state.state) });
    assert.equal(await host.inspect(), true);
    const assets = await host.verifyRuntimeAssets();
    assert.equal(assets.size, 6);
    assert.deepEqual(states, ["ready"]);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
