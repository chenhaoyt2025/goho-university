import test from "node:test";
import assert from "node:assert/strict";
import {
  RACK_CASE,
  RACK_MODULES,
  RACK_MODULE_SPECS,
  addCustomProcessor,
  addRackModule,
  connectCustomPorts,
  connectRackPorts,
  compileRackRuntimeBundle,
  createDefaultCustomDefinition,
  migrateRackPatch,
  createDefaultRackPatch,
  createStereoDemoPatch,
  getRackParameterSpec,
  disconnectCustomConnection,
  disconnectRackConnection,
  moveRackModule,
  removeCustomProcessor,
  removeRackModule,
  resolveMasterRouting,
  setCustomParameter,
  setRackParameter,
  validateCustomDefinition,
  validateRackPatch,
} from "../rack-model.mjs";

function monoDemo() {
  const patch = createStereoDemoPatch();
  patch.connections = patch.connections.filter((edge) => !(edge.to.module_id === RACK_MODULES.master.id && edge.to.port_id === "right"));
  return patch;
}

test("new System starts empty with only the fixed Master and no audio route", () => {
  const patch = createDefaultRackPatch();
  assert.equal(validateRackPatch(patch).valid, true);
  assert.deepEqual(patch.modules, [{ id: "master-1", type: "stereo.master", row: "1u", hp_start: 88, params: { volume: 0.5 } }]);
  assert.equal(patch.connections.length, 0);
  assert.equal(resolveMasterRouting(patch).state, "silent");
  assert.equal(RACK_CASE.hp, 104);
  assert.equal(RACK_CASE.hpPer3u, 25.3);
  assert.equal(RACK_CASE.hpPer1u, 7.8);
  assert.equal(RACK_CASE.gapHp, 1.5);
  assert.equal(RACK_CASE.masterHpStart + RACK_MODULE_SPECS[RACK_MODULES.master.type].hp, 104);
});

test("Plaits parameter objects normalize for rack controls, updates and migration", () => {
  assert.deepEqual(getRackParameterSpec(RACK_MODULES.plaits.type, "pitch"), {
    min: 0, max: 127, defaultValue: 57, step: 0.01,
  });
  const patch = addRackModule(createDefaultRackPatch(), RACK_MODULES.plaits.type);
  const changed = setRackParameter(patch, "plaits-1", "pitch", 64.5);
  assert.equal(changed.modules.find((module) => module.id === "plaits-1").params.pitch, 64.5);
  const legacy = structuredClone(patch);
  delete legacy.modules.find((module) => module.id === "plaits-1").params.harmonics;
  const migrated = migrateRackPatch(legacy);
  assert.equal(migrated.modules.find((module) => module.id === "plaits-1").params.harmonics, 0.63);
  assert.equal(validateRackPatch(migrated).valid, true);
});

test("library module widths are fixed and 3U modules install only into 3U rows", () => {
  let patch = createDefaultRackPatch();
  patch = addRackModule(patch, "mutable.plaits", { row: "top", hpStart: 2 });
  patch = addRackModule(patch, "mutable.rings", { row: "bottom", hpStart: 3 });
  patch = addRackModule(patch, "mutable.clouds", { row: "top", hpStart: 20 });
  patch = addRackModule(patch, "mutable.warps", { row: "bottom", hpStart: 22 });
  assert.equal(patch.modules.find((module) => module.type === "mutable.plaits").hp_start, 2);
  assert.equal(patch.modules.find((module) => module.type === "mutable.rings").row, "bottom");
  assert.equal(RACK_MODULE_SPECS["mutable.plaits"].hp, 12);
  assert.equal(RACK_MODULE_SPECS["mutable.rings"].hp, 14);
  assert.equal(RACK_MODULE_SPECS["mutable.clouds"].hp, 18);
  assert.equal(RACK_MODULE_SPECS["mutable.warps"].hp, 10);
  assert.equal(validateRackPatch(patch).valid, true);
  assert.throws(() => addRackModule(patch, RACK_MODULES.master.type), /cannot be installed/);
});

test("Rack migration preserves installed modules and Custom edits without mutating stored data", () => {
  const legacy = createStereoDemoPatch();
  const filter = legacy.modules.find((module) => module.type === RACK_MODULES.custom.type).custom_definition.nodes.find((node) => node.id === "filter-1");
  delete filter.params.resonance;
  filter.params.cutoff_hz = 4321;
  legacy.format_version = 1;
  delete legacy.case;
  legacy.modules = legacy.modules.map((module, index) => {
    const next = { ...module, position: { x: index === 0 ? 0 : index === 1 ? 20 : 90, y: module.type === RACK_MODULES.custom.type ? 75 : 20 } };
    delete next.row;
    delete next.hp_start;
    return next;
  });
  const migrated = migrateRackPatch(legacy);
  const custom = migrated.modules.find((module) => module.type === RACK_MODULES.custom.type);
  const nextFilter = custom.custom_definition.nodes.find((node) => node.id === "filter-1");
  assert.equal(nextFilter.params.resonance, 0.2);
  assert.equal(nextFilter.params.cutoff_hz, 4321);
  assert.equal(custom.row, "bottom");
  assert.equal(validateRackPatch(migrated).valid, true);
  assert.equal(filter.params.resonance, undefined, "migration must not mutate the stored input object");
});

test("audio jacks reject pending DSP modules and valid Plaits routes can be patched and unplugged", () => {
  let patch = monoDemo();
  const plaits = patch.modules.find((module) => module.type === RACK_MODULES.plaits.type);
  assert.throws(() => connectRackPorts(patch, { module_id: plaits.id, port_id: "out" }, { module_id: "rings-1", port_id: "in" }), /same type of input/);
  patch = connectRackPorts(patch, { module_id: plaits.id, port_id: "aux" }, { module_id: RACK_MODULES.master.id, port_id: "right" });
  assert.equal(validateRackPatch(patch).valid, true);
  assert.equal(resolveMasterRouting(patch).state, "stereo");
  assert.throws(() => connectRackPorts(patch, { module_id: plaits.id, port_id: "out" }, { module_id: RACK_MODULES.master.id, port_id: "right" }), /already has a cable/);
  patch = disconnectRackConnection(patch, patch.connections.find((edge) => edge.to.port_id === "right").id);
  assert.equal(resolveMasterRouting(patch).state, "mono-copy");
});

test("Stereo Master mirrors a single right input, keeps two inputs independent, and is silent when empty", () => {
  let patch = monoDemo();
  patch = disconnectRackConnection(patch, patch.connections.find((edge) => edge.to.module_id === RACK_MODULES.master.id && edge.to.port_id === "left").id);
  patch = connectRackPorts(patch, { module_id: RACK_MODULES.plaits.id, port_id: "aux" }, { module_id: RACK_MODULES.master.id, port_id: "right" });
  const rightOnly = resolveMasterRouting(patch);
  assert.equal(rightOnly.state, "mono-copy");
  assert.deepEqual(rightOnly.left, rightOnly.right);
  patch = connectRackPorts(patch, { module_id: RACK_MODULES.custom.id, port_id: "out" }, { module_id: RACK_MODULES.master.id, port_id: "left" });
  assert.equal(resolveMasterRouting(patch).state, "stereo");
  patch = disconnectRackConnection(patch, patch.connections.find((edge) => edge.to.port_id === "right").id);
  patch = disconnectRackConnection(patch, patch.connections.find((edge) => edge.to.port_id === "left").id);
  assert.equal(resolveMasterRouting(patch).state, "silent");
});

test("Rack parameters clamp to their ranges, modules snap to HP, and overlaps are refused", () => {
  let patch = monoDemo();
  patch = setRackParameter(patch, RACK_MODULES.plaits.id, "engine", 99);
  patch = setRackParameter(patch, RACK_MODULES.plaits.id, "pitch", 130);
  patch = setRackParameter(patch, RACK_MODULES.master.id, "volume", 2.8);
  patch = moveRackModule(patch, RACK_MODULES.plaits.id, { row: "bottom", hp_start: -20 });
  const plaits = patch.modules.find((module) => module.type === RACK_MODULES.plaits.type);
  const master = patch.modules.find((module) => module.type === RACK_MODULES.master.type);
  assert.equal(plaits.params.engine, 23);
  assert.equal(plaits.params.pitch, 127);
  assert.equal(plaits.row, "bottom");
  assert.equal(plaits.hp_start, 0);
  assert.equal(master.params.volume, 2);
  assert.throws(() => moveRackModule(patch, RACK_MODULES.custom.id, { row: "bottom", hp_start: 0 }), /occupied/);
  assert.equal(validateRackPatch(patch).valid, true);
});

test("same module types have no artificial instance cap; rack HP remains the capacity limit", () => {
  let patch = createDefaultRackPatch();
  for (let index = 0; index < 8; index += 1) {
    patch = addRackModule(patch, RACK_MODULES.plaits.type, { row: "top", hpStart: index * 12 });
  }
  assert.equal(patch.modules.filter((module) => module.type === RACK_MODULES.plaits.type).length, 8);
  assert.equal(validateRackPatch(patch).valid, true);
  assert.throws(() => addRackModule(patch, RACK_MODULES.plaits.type, { row: "top" }), /No free HP space/);
  const plaitsId = patch.modules.find((module) => module.type === RACK_MODULES.plaits.type).id;
  patch = removeRackModule(patch, plaitsId);
  assert.equal(patch.modules.some((module) => module.id === plaitsId), false);
  assert.equal(patch.connections.some((edge) => edge.from.module_id === plaitsId || edge.to.module_id === plaitsId), false);
  assert.throws(() => removeRackModule(patch, RACK_MODULES.master.id), /fixed/);
});

test("Custom editor supports a valid editable serial route and preserving bypass on unit removal", () => {
  let custom = createDefaultCustomDefinition();
  custom = addCustomProcessor(custom, "filter.lowpass");
  const extra = custom.nodes.at(-1);
  assert.equal(validateCustomDefinition(custom).valid, false);

  const filterToGain = custom.connections.find((edge) => edge.from.node_id === "filter-1" && edge.to.node_id === "gain-1");
  custom = disconnectCustomConnection(custom, filterToGain.id);
  custom = connectCustomPorts(custom, { node_id: "filter-1", port_id: "out" }, { node_id: extra.id, port_id: "in" });
  custom = connectCustomPorts(custom, { node_id: extra.id, port_id: "out" }, { node_id: "gain-1", port_id: "in" });
  custom = setCustomParameter(custom, extra.id, "cutoff_hz", 900);
  assert.equal(validateCustomDefinition(custom).valid, true);

  custom = removeCustomProcessor(custom, extra.id);
  assert.equal(validateCustomDefinition(custom).valid, true);
  assert.ok(custom.connections.some((edge) => edge.from.node_id === "filter-1" && edge.to.node_id === "gain-1"));
});

test("Custom routing refuses feedback cycles and rejects unrouted processors on save", () => {
  let custom = createDefaultCustomDefinition();
  custom = disconnectCustomConnection(custom, custom.connections.find((edge) => edge.from.node_id === "audio-in").id);
  assert.throws(() => connectCustomPorts(custom, { node_id: "gain-1", port_id: "out" }, { node_id: "filter-1", port_id: "in" }), /feedback loops/);
  const incomplete = addCustomProcessor(custom, "gain.volume");
  assert.equal(validateCustomDefinition(incomplete).valid, false);
});

test("Stereo Demo is an explicit loadable patch and serializes the verified RACK-008 topology", () => {
  const demo = createStereoDemoPatch(createDefaultRackPatch());
  assert.equal(validateRackPatch(demo).valid, true);
  assert.equal(demo.connections.length, 3);
  assert.ok(demo.connections.some((edge) => edge.from.port_id === "aux" && edge.to.port_id === "right"));
  assert.equal(resolveMasterRouting(demo).state, "stereo");
  const bundle = compileRackRuntimeBundle(demo);
  assert.deepEqual(new Set(bundle.patch.modules.map((module) => module.type)), new Set([
    "mutable.plaits.original.v1", "goho.custom.v1", "system.master.stereo.v1",
  ]));
  assert.equal(bundle.patch.modules.find((module) => module.type === "mutable.plaits.original.v1").parameters.engine, 2);
  assert.equal(bundle.patch.modules.find((module) => module.type === "mutable.plaits.original.v1").parameters.pitchSemitones, 57);
  assert.equal(bundle.customDefinition.schema, "goho.custom-definition.v1");
  assert.deepEqual(bundle.customDefinition.nodes.map((node) => node.type), ["audio.input", "filter.lowpass", "gain", "audio.output"]);
});

test("empty System compiles as a silent fixed Master without auto-installing the demo", () => {
  const bundle = compileRackRuntimeBundle(createDefaultRackPatch());
  assert.deepEqual(bundle.patch.modules.map((module) => module.type), ["system.master.stereo.v1"]);
  assert.equal(bundle.patch.connections.length, 0);
  assert.equal(resolveMasterRouting(createDefaultRackPatch()).state, "silent");
});
