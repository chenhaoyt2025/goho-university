import test from "node:test";
import assert from "node:assert/strict";
import {
  addNode,
  createDefaultDraft,
  createLocalConfigDraft,
  createOfflineMapping,
  moveNode,
  removeMapping,
  removeNode,
  setParameter,
  validateLocalDraft
} from "../graph-model.mjs";

test("default draft has shared OSC, parallel branches, merge, and post-merge master", () => {
  const draft = createDefaultDraft();
  assert.equal(draft.source.id, "osc-main");
  assert.deepEqual(draft.chain_a, []);
  assert.deepEqual(draft.chain_b, []);
  assert.deepEqual(draft.merge, { enabled: true });
  assert.equal(draft.post_merge[0].type, "master");
  assert.equal(validateLocalDraft(draft).valid, true);
});

test("branch nodes can be added, reordered across branches, and removed", () => {
  let draft = createDefaultDraft();
  draft = addNode(draft, "filter", "chain_a", "filter-a");
  draft = addNode(draft, "reverb", "chain_a", "reverb-a");
  draft = moveNode(draft, "reverb-a", "chain_a", 0);
  assert.deepEqual(draft.chain_a.map((node) => node.id), ["reverb-a", "filter-a"]);
  draft = moveNode(draft, "filter-a", "chain_b", 0);
  assert.equal(draft.chain_a.length, 1);
  assert.equal(draft.chain_b[0].id, "filter-a");
  draft = removeNode(draft, "filter-a");
  assert.equal(draft.chain_b.length, 0);
});

test("master is restricted to the post-merge chain and remains unique", () => {
  const draft = createDefaultDraft();
  assert.throws(() => addNode(draft, "master", "chain_a", "bad-master"));
  assert.equal(addNode(draft, "master", "post_merge", "second-master").post_merge.length, 1);
});

test("parameter changes clamp to prototype ranges", () => {
  const draft = createDefaultDraft();
  const changed = setParameter(draft, "osc-main", "frequency_hz", 9000);
  assert.equal(changed.source.params.frequency_hz, 2000);
  assert.equal(draft.source.params.frequency_hz, 220);
});

test("frequency mappings use a logarithmic local-only range and enforce one-to-one mapping", () => {
  let draft = createDefaultDraft();
  draft = createOfflineMapping(draft, "offline-demo-01", "osc-main", "frequency_hz");
  assert.deepEqual(draft.mappings[0], {
    control_id: "offline-demo-01",
    node_id: "osc-main",
    parameter_id: "frequency_hz",
    input_min: 0,
    input_max: 1,
    output_min: 20,
    output_max: 2000,
    curve: "log",
    invert: false,
    local_only: true
  });
  draft = createOfflineMapping(draft, "offline-demo-02", "osc-main", "frequency_hz");
  assert.equal(draft.mappings.length, 1);
  assert.equal(draft.mappings[0].control_id, "offline-demo-02");
  draft = removeMapping(draft, "offline-demo-02");
  assert.equal(draft.mappings.length, 0);
});

test("exported config is explicitly marked unverified and cannot claim schema validation", () => {
  const config = createLocalConfigDraft(createDefaultDraft());
  assert.equal(config.schema_version, null);
  assert.equal(config.draft_status, "LOCAL_ONLY_SCHEMA_PENDING");
  assert.equal(config.sample_rate_hz, 48000);
  assert.ok(Array.isArray(config.chain_a));
  assert.ok(Array.isArray(config.chain_b));
  assert.ok(Array.isArray(config.post_merge));
});

test("local validation rejects missing master and invalid source parameters", () => {
  const draft = createDefaultDraft();
  draft.post_merge = [];
  draft.source.params.frequency_hz = 9000;
  const result = validateLocalDraft(draft);
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((error) => error.includes("Master Volume")));
  assert.ok(result.errors.some((error) => error.includes("OSC Frequency")));
});

test("local validation enforces unique mapping targets and local-only data", () => {
  let draft = createDefaultDraft();
  draft = createOfflineMapping(draft, "offline-demo-01", "osc-main", "frequency_hz");
  draft = createOfflineMapping(draft, "offline-demo-02", "osc-main", "frequency_hz");
  assert.equal(validateLocalDraft(draft).valid, true);
  draft.mappings.push({ ...draft.mappings[0], control_id: "offline-demo-03", local_only: false });
  const result = validateLocalDraft(draft);
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((error) => error.includes("one control to one parameter")));
  assert.ok(result.errors.some((error) => error.includes("local-only")));
});
