import test from "node:test";
import assert from "node:assert/strict";
import {
  addNode,
  createDefaultDraft,
  createHardwareMapping,
  migrateDraft,
  moveNode,
  removeMapping,
  removeNode,
  setParameter,
  validateLocalDraft
} from "../graph-model.mjs";
import { PARAMETER_IDS } from "../module-catalog.mjs";

test("default draft has a shared OSC, parallel branches, average Merge and final Master Volume", () => {
  const draft = createDefaultDraft();
  assert.equal(draft.source.id, "osc-main");
  assert.deepEqual(draft.chain_a, []);
  assert.deepEqual(draft.chain_b, []);
  assert.deepEqual(draft.merge, { enabled: true, mode: "average" });
  assert.equal(draft.post_merge[0].type, "master");
  assert.equal(validateLocalDraft(draft).valid, true);
});

test("effects can be added and reordered within branches and post-merge", () => {
  let draft = createDefaultDraft();
  draft = addNode(draft, "filter", "chain_a", "filter-a");
  draft = addNode(draft, "reverb", "chain_a", "reverb-a");
  draft = moveNode(draft, "reverb-a", "chain_a", 0);
  assert.deepEqual(draft.chain_a.map((node) => node.id), ["reverb-a", "filter-a"]);
  draft = moveNode(draft, "filter-a", "chain_b", 0);
  assert.equal(draft.chain_a.length, 1);
  assert.equal(draft.chain_b[0].id, "filter-a");
  draft = addNode(draft, "filter", "post_merge", "post-filter");
  assert.deepEqual(draft.post_merge.map((node) => node.type), ["filter", "master"]);
  assert.throws(() => moveNode(draft, "master-main", "chain_a", 0), /cannot be placed/);
  draft = removeNode(draft, "filter-a");
  assert.equal(draft.chain_b.length, 0);
});

test("Master Volume is unique and restricted to the post-merge chain", () => {
  const draft = createDefaultDraft();
  assert.throws(() => addNode(draft, "master", "chain_a", "bad-master"));
  assert.equal(addNode(draft, "master", "post_merge", "second-master").post_merge.length, 1);
});

test("parameters clamp to the GOHO schema ranges including normalized Reverb decay", () => {
  const draft = createDefaultDraft();
  assert.equal(setParameter(draft, "osc-main", "frequency_hz", 9000).source.params[PARAMETER_IDS.frequency], 2000);
  let withReverb = addNode(draft, "reverb", "chain_a", "reverb-a");
  withReverb = setParameter(withReverb, "reverb-a", "decay", 2);
  assert.equal(withReverb.chain_a[0].params[PARAMETER_IDS.reverbDecay], 1);
  assert.equal("decay_s" in withReverb.chain_a[0].params, false);
  assert.equal(draft.source.params[PARAMETER_IDS.frequency], 220);
});

test("mapping uses real GOHO control IDs and enforces one-to-one targets", () => {
  let draft = createDefaultDraft();
  draft = createHardwareMapping(draft, "pot.k3", "osc-main", "frequency_hz");
  assert.deepEqual(draft.mappings[0], {
    control_id: "pot.k3", node_id: "osc-main", parameter_id: PARAMETER_IDS.frequency,
    input_min: 0, input_max: 1, output_min: 20, output_max: 2000, curve: "log", invert: false
  });
  draft = createHardwareMapping(draft, "pot.k1", "osc-main", "frequency_hz");
  assert.equal(draft.mappings.length, 1);
  assert.equal(draft.mappings[0].control_id, "pot.k1");
  draft = removeMapping(draft, "pot.k1");
  assert.equal(draft.mappings.length, 0);
});

test("local validation rejects missing final Master Volume and invalid values", () => {
  const draft = createDefaultDraft();
  draft.post_merge = [];
  draft.source.params[PARAMETER_IDS.frequency] = 9000;
  draft.chain_a = [{ id: "f1", type: "filter", params: { [PARAMETER_IDS.cutoff]: 1000, [PARAMETER_IDS.resonance]: 0.2 } }, { id: "f2", type: "filter", params: { [PARAMETER_IDS.cutoff]: 1000, [PARAMETER_IDS.resonance]: 0.2 } }];
  const result = validateLocalDraft(draft);
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((error) => error.includes("Master Volume")));
  assert.ok(result.errors.some((error) => error.includes("OSC Frequency")));
});

test("old draft values and DEMO mappings are preserved as flagged legacy data", () => {
  const old = {
    local_draft_version: 1,
    source: { id: "source", type: "oscillator", params: { frequency_hz: 440, waveform: "sine" } },
    parallel: true,
    chain_a: [{ id: "legacy-filter-123456789012345678901", type: "filter", params: { cutoff_hz: 1000, resonance: 0.2 } }],
    chain_b: [{ id: "legacy-reverb", type: "reverb", params: { mix: 0.2, decay_s: 2.4 } }],
    merge: { enabled: true },
    post_merge: [{ id: "master", type: "master", params: { gain: 0.7 } }],
    mappings: [{ control_id: "offline-demo-01", node_id: "legacy-reverb", parameter_id: "mix", input_min: 0, input_max: 1, output_min: 0, output_max: 1, curve: "linear", invert: false }]
  };
  const migrated = migrateDraft(old);
  assert.equal(migrated.chain_b[0].legacy_parameters.decay_s, 2.4);
  assert.equal(migrated.chain_b[0].params[PARAMETER_IDS.reverbDecay], 0.55);
  assert.equal(migrated.source.params[PARAMETER_IDS.frequency], 440);
  assert.equal(migrated.local_draft_version, 3);
  assert.equal(migrated.chain_a[0].id.length <= 23, true);
  assert.equal(migrated.mappings.length, 0);
  assert.equal(migrated.legacy_mappings.length, 1);
  assert.ok(migrated.migrationWarnings.length >= 2);
  assert.equal(validateLocalDraft(migrated).valid, false);
});
