import test from "node:test";
import assert from "node:assert/strict";
import { addNode, createDefaultDraft, createHardwareMapping, setParameter, validateLocalDraft, migrateDraft } from "../graph-model.mjs";
import { createGohoDspGraphV1, createHardwareConfig, mapControlValue, validateHardwareDraft } from "../hardware-config.mjs";
import { createWebPatch, parseWebPatch, restoreDraftFromWebPatch } from "../web-patch.mjs";
import { PARAMETER_IDS } from "../module-catalog.mjs";

const registry = {
  board_id: "GOHO-H743",
  potentiometers: [
    { control_id: "pot.k1", physical_label: "K1" },
    { control_id: "pot.k3", physical_label: "K3" }
  ]
};
const capabilities = {
  nodes: ["oscillator.basic", "filter.lowpass", "reverb.goho", "gain.volume"],
  parameters: ["frequency_hz", "waveform", "cutoff_hz", "resonance", "mix", "decay", "gain"],
  sample_rate_hz: 48000,
  controls: [{ id: "pot.k1" }, { id: "pot.k3" }]
};

function supportedDraft() {
  let draft = createDefaultDraft();
  draft = addNode(draft, "filter", "chain_a", "filter1");
  draft = addNode(draft, "reverb", "chain_b", "reverb1");
  draft = setParameter(draft, "reverb1", "decay", 0.8);
  draft = createHardwareMapping(draft, "pot.k3", "osc-main", "frequency_hz");
  return draft;
}

test("Schema v1 hardware config uses firmware field names, normalized reverb decay and real control IDs", () => {
  const config = createHardwareConfig(supportedDraft(), registry, capabilities);
  assert.equal(config.schema_version, 1);
  assert.equal(config.sample_rate_hz, 48000);
  assert.equal(config.source.id, "osc-main");
  assert.equal(config.source.type, "oscillator.basic");
  assert.deepEqual(Object.keys(config.source.params).sort(), ["frequency_hz", "waveform"]);
  assert.equal(Object.keys(config.source.params).some((key) => key.startsWith("goho.")), false);
  assert.deepEqual(config.parallel.merge, "average");
  assert.equal(config.parallel.chain_a[0].type, "filter.lowpass");
  assert.equal(config.parallel.chain_b[0].params.decay, 0.8);
  assert.equal("decay_s" in config.parallel.chain_b[0].params, false);
  assert.deepEqual(config.mappings[0], {
    control_id: "pot.k3",
    target: { node_id: "osc-main", parameter_id: "frequency_hz" },
    input: { min: 0, max: 1 },
    output: { min: 20, max: 2000 },
    curve: "log",
    invert: false
  });
});

test("local Web DSP payload is exactly Graph Config v1 and excludes hardware mappings", () => {
  const config = createGohoDspGraphV1(supportedDraft());
  assert.equal(config.schema_version, 1);
  assert.equal(config.source.params.waveform, "sine");
  assert.equal(config.parallel.chain_a[0].type, "filter.lowpass");
  assert.deepEqual(config.mappings, []);
  assert.equal(config.parallel.chain_b[0].params.decay, 0.8);
  let tooMany = supportedDraft();
  tooMany = addNode(tooMany, "filter", "chain_a", "filter2");
  tooMany = addNode(tooMany, "reverb", "chain_a", "reverb2");
  assert.throws(() => createGohoDspGraphV1(tooMany), /at most two effects per branch/);
});

test("deployment rejects missing capability, invalid IDs, unsupported settings and legacy data", () => {
  const draft = supportedDraft();
  const limited = { ...capabilities, nodes: ["oscillator.basic", "gain.volume"] };
  assert.equal(validateHardwareDraft(draft, registry, limited).valid, false);
  draft.chain_a[0].id = "a-node-id-that-is-too-long-for-schema-v1";
  assert.ok(validateHardwareDraft(draft, registry, capabilities).errors.some((message) => message.includes("1–23")));
  draft.chain_a[0].id = "filter1";
  draft.migrationWarnings.push("legacy");
  assert.equal(validateHardwareDraft(draft, registry, capabilities).valid, false);
});

test("mapping value applies normalized log scaling and inversion", () => {
  const mapping = { input_min: 0, input_max: 1, output_min: 20, output_max: 2000, curve: "log", invert: false };
  assert.equal(mapControlValue(mapping, 0), 20);
  assert.equal(mapControlValue(mapping, 1), 2000);
  assert.equal(mapControlValue(mapping, 0.5), 200);
  assert.equal(mapControlValue({ ...mapping, invert: true }, 0), 2000);
});

test("Web Patch export has typed edges and restores editor nodes without turning into device schema", () => {
  const draft = supportedDraft();
  const patch = createWebPatch(draft);
  assert.equal(patch.format, "goho.web-patch");
  assert.ok(patch.connections.length >= 6);
  assert.ok(patch.connections.every((edge) => edge.type && edge.from.port_id && edge.to.port_id));
  assert.doesNotThrow(() => parseWebPatch(JSON.stringify(patch)));
  const restored = restoreDraftFromWebPatch(patch);
  assert.equal(validateLocalDraft(restored).valid, true);
  assert.deepEqual(restored.chain_b[0].params, draft.chain_b[0].params);
  assert.equal(restored.mappings[0].control_id, "pot.k3");
  assert.equal(patch.format_version, 2);
  assert.equal(patch.catalog_version, 2);
  assert.equal(patch.hardware_mappings[0].target.parameter_id, PARAMETER_IDS.frequency);
  assert.equal(patch.hardware_mappings[0].hardware_graph_v1_target.parameter_id, "frequency_hz");
  assert.equal("schema_version" in patch, false);
});

test("Web Patch keeps the actual source instance ID in every source connection", () => {
  const draft = createDefaultDraft();
  draft.source.id = "osc-custom";
  const patch = createWebPatch(draft);
  assert.equal(patch.topology.source_id, "osc-custom");
  assert.ok(patch.connections.some((edge) => edge.from.node_id === "osc-custom"));
  assert.doesNotThrow(() => parseWebPatch(patch));
});

test("Web Patch v1 short keys migrate to stable Catalog v2 IDs without losing unsupported data", () => {
  const draft = supportedDraft();
  const patch = createWebPatch(draft);
  patch.format_version = 1;
  delete patch.catalog_version;
  delete patch.graph_schema_version;
  patch.editor_state.local_draft_version = 2;
  for (const node of patch.nodes) {
    if (!node.protocol_parameter_keys) continue;
    node.parameters = Object.fromEntries(Object.entries(node.parameters).map(([stableId, value]) => [node.protocol_parameter_keys[stableId], value]));
    delete node.protocol_parameter_keys;
  }
  patch.hardware_mappings = patch.hardware_mappings.map((mapping) => ({
    control_id: mapping.control_id,
    node_id: mapping.target.node_id,
    parameter_id: mapping.hardware_graph_v1_target.parameter_id,
    input_min: mapping.input.min,
    input_max: mapping.input.max,
    output_min: mapping.output.min,
    output_max: mapping.output.max,
    curve: mapping.curve,
    invert: mapping.invert
  }));
  patch.nodes.find((node) => node.id === "osc-main").parameters.unknown_future_parameter = 17;
  const restored = migrateDraft(restoreDraftFromWebPatch(parseWebPatch(patch)));
  assert.equal(restored.source.params[PARAMETER_IDS.frequency], 220);
  assert.equal(restored.source.legacy_parameters.unknown_future_parameter, 17);
  assert.ok(restored.migrationWarnings.some((warning) => warning.includes("unknown_future_parameter")));
  assert.equal(restored.local_draft_version, 3);
});

test("old prototype decay and demo assignments survive migration as flagged legacy data", () => {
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
  assert.equal(migrated.chain_a[0].id.length <= 23, true);
  assert.equal(migrated.mappings.length, 0);
  assert.equal(migrated.legacy_mappings.length, 1);
  assert.ok(migrated.migrationWarnings.length >= 2);
  assert.equal(validateLocalDraft(migrated).valid, false);
});
