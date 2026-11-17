import test from "node:test";
import assert from "node:assert/strict";
import {
  applyHardwareConfigAndReadback,
  collectControlState,
  hardwareConfigsMatch,
  isParameterSetConfirmed
} from "../hardware-workflow.mjs";

const config = {
  schema_version: 1,
  source: { id: "osc-main", type: "oscillator.basic", params: { frequency_hz: 220, waveform: "sine" } },
  parallel: { merge: "average", chain_a: [], chain_b: [] },
  post_merge: [{ id: "master", type: "gain.volume", params: { gain: 0.8 } }],
  mappings: []
};

test("hardware config equality ignores JSON object key order but preserves values and array order", () => {
  const reordered = { mappings: [], post_merge: config.post_merge, parallel: config.parallel, source: config.source, schema_version: 1 };
  assert.equal(hardwareConfigsMatch(config, reordered), true);
  assert.equal(hardwareConfigsMatch(config, { ...reordered, sample_rate_hz: 48000 }), false);
  assert.equal(hardwareConfigsMatch(null, config), false);
});

test("Apply requires device acknowledgement and waits for matching GET_CONFIG readback", async () => {
  let reads = 0;
  let waits = 0;
  const calls = [];
  const client = {
    async applyConfig() { calls.push("apply"); return { applied: true }; },
    async getConfig() { calls.push("readback"); reads += 1; return reads < 3 ? { ...config, pending: true } : config; },
    async saveConfig() { calls.push("save"); }
  };
  const result = await applyHardwareConfigAndReadback(client, config, { intervalMs: 10, wait: async () => { waits += 1; } });
  assert.equal(result.appliedConfirmed, true);
  assert.equal(result.readbackVerified, true);
  assert.equal(result.readbackAttempts, 3);
  assert.equal(reads, 3);
  assert.equal(waits, 2);
  assert.equal(calls.includes("save"), false);
});

test("Apply refusal does not issue a GET_CONFIG retry or report success", async () => {
  let reads = 0;
  const client = {
    async applyConfig() { return { applied: false }; },
    async getConfig() { reads += 1; return config; }
  };
  const result = await applyHardwareConfigAndReadback(client, config);
  assert.equal(result.appliedConfirmed, false);
  assert.equal(result.readbackVerified, false);
  assert.equal(reads, 0);
});

test("Apply acknowledgement without matching readback stays unverified after bounded retries", async () => {
  let reads = 0;
  const client = {
    async applyConfig() { return { applied: true }; },
    async getConfig() { reads += 1; return { ...config, source: { ...config.source, id: "different" } }; }
  };
  const result = await applyHardwareConfigAndReadback(client, config, { attempts: 2, intervalMs: 0 });
  assert.equal(result.appliedConfirmed, true);
  assert.equal(result.readbackVerified, false);
  assert.equal(reads, 2);
});

test("GET_CONTROL_STATE establishes a baseline, then only reports bounded control changes", () => {
  const baseline = new Map();
  const first = collectControlState({ controls: [{ id: "pot.k3", value: 0.5 }] }, baseline);
  assert.equal(first.observed.length, 1);
  assert.equal(first.changed.length, 0);
  const jitter = collectControlState({ controls: [{ id: "pot.k3", value: 0.501 }] }, baseline);
  assert.equal(jitter.changed.length, 0);
  const moved = collectControlState({ controls: [{ id: "pot.k3", value: 0.53 }] }, baseline);
  assert.deepEqual(moved.changed, [{ id: "pot.k3", value: 0.53, previous: 0.501 }]);
  const invalid = collectControlState({ controls: [{ id: "pot.k3", value: 2 }, { id: "missing" }] }, baseline);
  assert.deepEqual(invalid, { observed: [], changed: [] });
});

test("parameter acknowledgement must be explicit", () => {
  assert.equal(isParameterSetConfirmed({ set: true }), true);
  assert.equal(isParameterSetConfirmed({ set: false }), false);
  assert.equal(isParameterSetConfirmed({ ok: true }), false);
});
