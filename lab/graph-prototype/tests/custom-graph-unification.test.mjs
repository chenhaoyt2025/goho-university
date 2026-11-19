import test from "node:test";
import assert from "node:assert/strict";
import {
  CUSTOM_UNIT_DEFINITIONS,
  RACK_MODULES,
  addRackModule,
  compileRackRuntimeBundle,
  createDefaultCustomDefinition,
  createDefaultRackPatch,
  updateCustomDefinition,
  validateCustomDefinition,
} from "../rack-model.mjs";
import { customDefinitionFromLegacyDesigner } from "../custom-graph-migration.mjs";
import { layoutCustomGraph } from "../custom-graph-layout.mjs";
import { addNode, createDefaultDraft } from "../graph-model.mjs";
import { createWebPatch, parseWebPatch, restoreDraftFromWebPatch } from "../web-patch.mjs";

function makeNode(type, id, position) {
  const params = Object.fromEntries(Object.entries(CUSTOM_UNIT_DEFINITIONS[type].params)
    .map(([key, spec]) => [key, Array.isArray(spec) ? spec.at(-1) : spec[2]]));
  return { id, type, label: type, position, params };
}

function edge(id, from, to) {
  return { id, type: "audio.mono", from: { node_id: from, port_id: "out" }, to: { node_id: to, port_id: "in" } };
}

function threeBranchGraph() {
  const nodes = [
    makeNode("audio.input", "audio-in", { x: 0, y: 40 }),
    makeNode("oscillator.basic", "osc-main", { x: 10, y: 40 }),
    makeNode("filter.lowpass", "filter-a", { x: 30, y: 10 }),
    makeNode("reverb.goho", "reverb-b", { x: 30, y: 40 }),
    makeNode("gain.volume", "gain-c", { x: 30, y: 70 }),
    makeNode("mixer.average", "mixer-main", { x: 60, y: 40 }),
    makeNode("audio.output", "audio-out", { x: 90, y: 40 }),
  ];
  nodes.find((node) => node.id === "mixer-main").params.inputs = 3;
  return {
    ...createDefaultCustomDefinition(),
    nodes,
    connections: [
      { id: "a1", type: "audio.mono", from: { node_id: "osc-main", port_id: "out" }, to: { node_id: "filter-a", port_id: "in" } },
      { id: "a2", type: "audio.mono", from: { node_id: "filter-a", port_id: "out" }, to: { node_id: "mixer-main", port_id: "in1" } },
      { id: "b1", type: "audio.mono", from: { node_id: "osc-main", port_id: "out" }, to: { node_id: "reverb-b", port_id: "in" } },
      { id: "b2", type: "audio.mono", from: { node_id: "reverb-b", port_id: "out" }, to: { node_id: "mixer-main", port_id: "in2" } },
      { id: "c1", type: "audio.mono", from: { node_id: "osc-main", port_id: "out" }, to: { node_id: "gain-c", port_id: "in" } },
      { id: "c2", type: "audio.mono", from: { node_id: "gain-c", port_id: "out" }, to: { node_id: "mixer-main", port_id: "in3" } },
      edge("out", "mixer-main", "audio-out"),
    ],
  };
}

test("one Custom Graph supports shared source fan-out, three branches, and Mixer convergence", () => {
  const graph = threeBranchGraph();
  assert.equal(validateCustomDefinition(graph).valid, true);
  assert.deepEqual(layoutCustomGraph(graph).positions.get("mixer-main"), { x: 500, y: 24 });
  const mixer = graph.nodes.find((node) => node.id === "mixer-main");
  assert.deepEqual(mixer.params, { inputs: 3 });
  const fractionalMixer = structuredClone(graph);
  fractionalMixer.nodes.find((node) => node.id === "mixer-main").params.inputs = 2.5;
  assert.ok(validateCustomDefinition(fractionalMixer).errors.some((message) => message.includes("whole number")));
});

test("Custom Graph rejects duplicate occupied inputs and feedback cycles", () => {
  const graph = threeBranchGraph();
  graph.connections.push({
    id: "duplicate",
    type: "audio.mono",
    from: { node_id: "osc-main", port_id: "out" },
    to: { node_id: "mixer-main", port_id: "in1" },
  });
  assert.ok(validateCustomDefinition(graph).errors.some((message) => message.includes("only have one cable")));

  const cyclic = threeBranchGraph();
  cyclic.connections.push({
    id: "feedback",
    type: "audio.mono",
    from: { node_id: "mixer-main", port_id: "out" },
    to: { node_id: "filter-a", port_id: "in" },
  });
  assert.ok(validateCustomDefinition(cyclic).errors.some((message) => message.includes("feedback loops")));
});

test("the current RACK-008 runtime keeps the serial demo and refuses branched graphs without replacing it", () => {
  assert.doesNotThrow(() => compileRackRuntimeBundle(createDefaultRackPatch()));
  const withCustom = addRackModule(createDefaultRackPatch(), RACK_MODULES.custom.type);
  const branched = updateCustomDefinition(withCustom, threeBranchGraph());
  assert.throws(() => compileRackRuntimeBundle(branched), /awaits the unified Rack Runtime|cannot run this branched Custom graph/i);
});

test("legacy Designer drafts migrate to a loss-preserving Custom graph and Web Patch import", () => {
  let draft = createDefaultDraft();
  draft = addNode(draft, "filter", "chain_a");
  draft = addNode(draft, "reverb", "chain_b");
  const migrated = customDefinitionFromLegacyDesigner(draft, { sourceStorageKey: "test-designer" });
  assert.equal(validateCustomDefinition(migrated).valid, true);
  assert.ok(migrated.nodes.some((node) => node.type === "mixer.average"));
  assert.equal(migrated.nodes.find((node) => node.type === "filter.lowpass").params.cutoff_hz, 3000);
  assert.deepEqual(migrated.legacy_origin.original_draft, draft);

  const exported = createWebPatch(draft);
  const restored = restoreDraftFromWebPatch(parseWebPatch(exported));
  const fromWebPatch = customDefinitionFromLegacyDesigner(restored, { sourceStorageKey: "test-web-patch" });
  assert.equal(validateCustomDefinition(fromWebPatch).valid, true);
  assert.ok(fromWebPatch.legacy_origin.source_format.startsWith("local-draft-v"));
});

test("Designer layout is derived from dependencies and leaves saved Cable coordinates unchanged", () => {
  const graph = threeBranchGraph();
  const before = structuredClone(graph.nodes.map(({ id, position }) => ({ id, position })));
  const result = layoutCustomGraph(graph);
  assert.ok(result.positions.get("mixer-main").x > result.positions.get("filter-a").x);
  assert.ok(result.positions.get("audio-out").x > result.positions.get("mixer-main").x);
  assert.deepEqual(graph.nodes.map(({ id, position }) => ({ id, position })), before);
});
