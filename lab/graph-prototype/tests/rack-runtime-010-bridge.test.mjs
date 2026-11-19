import test from "node:test";
import assert from "node:assert/strict";
import {
  addRackModule,
  connectRackPorts,
  createDefaultRackPatch,
  createStereoDemoPatch,
  RACK_MODULES,
  updateCustomDefinition,
  validateCustomDefinition,
} from "../rack-model.mjs";
import { compileRack010Bundle } from "../rack-runtime-010-bridge.mjs";
import { loadRackPatchV2 } from "../rack-runtime-010/builds/20261119-cc22af3-r02/tools/rack_010/web/patch_adapter_v2.mjs";

test("RACK-010 bridge serializes the saved Plaits/Custom stereo demo", () => {
  const browserPatch = createStereoDemoPatch(createDefaultRackPatch());
  const before = structuredClone(browserPatch);
  const bundle = compileRack010Bundle(browserPatch);
  const checked = loadRackPatchV2(JSON.stringify(bundle));

  assert.deepEqual(browserPatch, before, "serialization must not mutate the user's saved Patch");
  assert.equal(checked.patch.schema, "goho.rack-patch.v2");
  assert.equal(checked.patch.modules.length, 2);
  assert.equal(checked.patch.master.id, "master-1");
  assert.equal(checked.patch.connections.length, 3);
  assert.equal(checked.customDefinitions["goho.custom.user"].schema, "goho.custom-definition.v2");
  assert.deepEqual(checked.customDefinitions["goho.custom.user"].nodes.map((node) => node.type), [
    "audio.input", "filter.lowpass", "gain", "audio.output",
  ]);
});

test("RACK-010 bridge maps the four original Mutable modules and their mono audio ports", () => {
  let patch = createDefaultRackPatch();
  for (const [type, hp] of [
    [RACK_MODULES.plaits.type, 0],
    ["mutable.rings", 12],
    ["mutable.warps", 26],
    ["mutable.clouds", 36],
    [RACK_MODULES.custom.type, 54],
  ]) patch = addRackModule(patch, type, { row: "top", hpStart: hp });
  const plaits = patch.modules.find((module) => module.type === RACK_MODULES.plaits.type);
  const rings = patch.modules.find((module) => module.type === "mutable.rings");
  const warps = patch.modules.find((module) => module.type === "mutable.warps");
  const clouds = patch.modules.find((module) => module.type === "mutable.clouds");
  const custom = patch.modules.find((module) => module.type === RACK_MODULES.custom.type);
  patch = connectRackPorts(patch, { module_id: plaits.id, port_id: "out" }, { module_id: rings.id, port_id: "in" });
  patch = connectRackPorts(patch, { module_id: plaits.id, port_id: "aux" }, { module_id: warps.id, port_id: "carrier" });
  patch = connectRackPorts(patch, { module_id: rings.id, port_id: "odd" }, { module_id: warps.id, port_id: "modulator" });
  patch = connectRackPorts(patch, { module_id: warps.id, port_id: "out" }, { module_id: clouds.id, port_id: "in_l" });
  patch = connectRackPorts(patch, { module_id: warps.id, port_id: "aux" }, { module_id: clouds.id, port_id: "in_r" });
  patch = connectRackPorts(patch, { module_id: clouds.id, port_id: "out_l" }, { module_id: custom.id, port_id: "in" });
  patch = connectRackPorts(patch, { module_id: custom.id, port_id: "out" }, { module_id: RACK_MODULES.master.id, port_id: "left" });
  patch = connectRackPorts(patch, { module_id: clouds.id, port_id: "out_r" }, { module_id: RACK_MODULES.master.id, port_id: "right" });

  const bundle = compileRack010Bundle(patch);
  const checked = loadRackPatchV2(JSON.stringify(bundle));
  const types = checked.patch.modules.map((module) => module.type);
  assert.deepEqual(types, [
    "mutable.plaits.original.v1", "mutable.rings.original.v1",
    "mutable.warps.original.v1", "mutable.clouds.original.v1", "goho.custom.v1",
  ]);
  assert.ok(checked.patch.connections.some((edge) => edge.to.port === "in.l"));
  assert.ok(checked.patch.connections.some((edge) => edge.from.port === "out.r"));
  assert.equal(checked.customDefinitions["goho.custom.user"].schema_version, 2);
});

test("Custom parallel branches preserve the shared Designer graph in Rack Patch v2", () => {
  const base = createStereoDemoPatch(createDefaultRackPatch());
  const custom = base.modules.find((module) => module.type === RACK_MODULES.custom.type);
  const definition = {
    ...custom.custom_definition,
    nodes: [
      { id: "audio-in", type: "audio.input", label: "Audio IN", position: { x: 0, y: 40 }, params: {} },
      { id: "filter-a", type: "filter.lowpass", label: "Filter", position: { x: 30, y: 20 }, params: { cutoff_hz: 2400, resonance: 0.2 } },
      { id: "filter-b", type: "filter.lowpass", label: "Filter", position: { x: 30, y: 70 }, params: { cutoff_hz: 8200, resonance: 0.1 } },
      { id: "mixer", type: "mixer.average", label: "Mixer", position: { x: 65, y: 45 }, params: { inputs: 2 } },
      { id: "audio-out", type: "audio.output", label: "Audio OUT", position: { x: 100, y: 45 }, params: {} },
    ],
    connections: [
      { id: "e1", type: "audio.mono", from: { node_id: "audio-in", port_id: "out" }, to: { node_id: "filter-a", port_id: "in" } },
      { id: "e2", type: "audio.mono", from: { node_id: "audio-in", port_id: "out" }, to: { node_id: "filter-b", port_id: "in" } },
      { id: "e3", type: "audio.mono", from: { node_id: "filter-a", port_id: "out" }, to: { node_id: "mixer", port_id: "in1" } },
      { id: "e4", type: "audio.mono", from: { node_id: "filter-b", port_id: "out" }, to: { node_id: "mixer", port_id: "in2" } },
      { id: "e5", type: "audio.mono", from: { node_id: "mixer", port_id: "out" }, to: { node_id: "audio-out", port_id: "in" } },
    ],
  };
  assert.equal(validateCustomDefinition(definition).valid, true);
  const patch = updateCustomDefinition(base, definition);
  const bundle = compileRack010Bundle(patch);
  const checked = loadRackPatchV2(JSON.stringify(bundle));
  const mixer = checked.customDefinitions[definition.module_id].nodes.find((node) => node.type === "mixer");
  assert.deepEqual(mixer.parameters.input_gains, [0.5, 0.5, 0, 0]);
  assert.ok(checked.customDefinitions[definition.module_id].connections.some((edge) => edge.destination_port_id === "in.0"));
  assert.ok(checked.customDefinitions[definition.module_id].connections.some((edge) => edge.destination_port_id === "in.1"));
});
