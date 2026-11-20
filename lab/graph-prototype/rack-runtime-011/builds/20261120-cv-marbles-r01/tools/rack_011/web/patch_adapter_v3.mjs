import {
  compileRackPatchV2,
  rackNumericIdForInstance,
  setRackModuleParameter,
  triggerRackModule,
} from "./patch_adapter_v2.mjs";

export const RACK_PATCH_V3_SCHEMA = "goho.rack-patch.v3";
export const RACK_MODULE_LIMITS = Object.freeze({ modules: 20, connections: 128 });
const MASTER_TYPE = "system.master.stereo.v1";
const LEGACY_TYPES = Object.freeze({
  "mutable.plaits.original.v1": "mutable.plaits.original.v1",
  "mutable.rings.original.v1": "mutable.rings.original.v1",
  "mutable.clouds.original.v1": "mutable.clouds.original.v1",
  "mutable.warps.original.v1": "mutable.warps.original.v1",
  "mutable.beads.original.v1": "mutable.beads.original.v1",
  "goho.custom.v1": "goho.custom.v1",
});
const MODULE_CODES = Object.freeze({
  "mutable.plaits.original.v1": 1,
  "mutable.rings.original.v1": 2,
  "mutable.clouds.original.v1": 3,
  "mutable.warps.original.v1": 4,
  "goho.custom.v1": 5,
  "mutable.beads.original.v1": 6,
  "mutable.marbles.original.v1": 7,
});
const SIGNAL_CODES = Object.freeze({ audio: 0, cv: 1, gate: 2 });
const PORTS = Object.freeze({
  "mutable.plaits.original.v1": { audio: { in: [], out: ["out", "aux"] }, cv: { in: ["model", "timbre_cv", "fm", "morph_cv", "harmonics_cv", "level", "v_oct"], out: [] }, gate: { in: ["trig"], out: [] } },
  "mutable.rings.original.v1": { audio: { in: ["in"], out: ["odd", "even"] }, cv: { in: ["frequency_cv", "structure_cv", "brightness_cv", "damping_cv", "position_cv", "v_oct"], out: [] }, gate: { in: ["strum"], out: [] } },
  "mutable.clouds.original.v1": { audio: { in: ["in_l", "in_r"], out: ["out_l", "out_r"] }, cv: { in: ["position_cv", "size_cv", "v_oct", "blend_cv", "density_cv", "texture_cv"], out: [] }, gate: { in: ["freeze", "trigger"], out: [] } },
  "mutable.warps.original.v1": { audio: { in: ["carrier", "modulator"], out: ["out", "aux"] }, cv: { in: ["carrier_level_cv", "modulator_level_cv", "algorithm_cv", "timbre_cv"], out: [] }, gate: { in: [], out: [] } },
  "goho.custom.v1": { audio: { in: ["audio.in"], out: ["audio.out"] }, cv: { in: [], out: [] }, gate: { in: [], out: [] } },
  "mutable.beads.original.v1": { audio: { in: ["in_l", "in_r"], out: ["out_l", "out_r"] }, cv: { in: ["position_cv", "size_cv", "v_oct", "density_cv", "shape_cv", "time_cv", "dry_wet_cv", "reverb_cv"], out: [] }, gate: { in: ["trigger", "freeze"], out: [] } },
  "mutable.marbles.original.v1": { audio: { in: [], out: [] }, cv: { in: [], out: ["x1", "x2", "x3", "y"] }, gate: { in: ["t_clock", "x_clock"], out: ["t1", "t2", "t3"] } },
});
const MASTER_PORTS = Object.freeze(["L", "R"]);
const MASTER_ID = "master-1";
const CUSTOM_V2_MASTER = Object.freeze({ id: MASTER_ID, type: MASTER_TYPE, version: 1, parameters: { gain: 0.5 } });

function requireCondition(condition, message) {
  if (!condition) throw new Error(message);
}
function exactKeys(object, expected, label) {
  requireCondition(object && typeof object === "object" && !Array.isArray(object), `${label} must be an object`);
  const actual = Object.keys(object).sort();
  const keys = [...expected].sort();
  requireCondition(actual.length === keys.length && actual.every((key, index) => key === keys[index]), `${label} must contain exactly: ${keys.join(", ")}`);
}
function bounded(value, min, max, label, integer = false) {
  requireCondition(Number.isFinite(value) && value >= min && value <= max && (!integer || Number.isInteger(value)), `${label} is outside [${min}, ${max}]`);
}
function definitionFor(definitions, id) {
  if (definitions instanceof Map) return definitions.get(id);
  if (Array.isArray(definitions)) return definitions.find((entry) => entry?.definition_id === id);
  return definitions?.[id] ?? Object.values(definitions || {}).find((entry) => entry?.definition_id === id);
}

function compileMarblesParameters(module) {
  const p = module.parameters;
  const keys = ["tModel", "tRange", "tRate", "tBias", "tJitter", "dejaVu", "tPulseWidth", "tPulseWidthStd", "xControlMode", "xRange", "xSpread", "xBias", "xSteps", "yRange", "ySpread", "yBias", "ySteps", "yDivider", "scale"];
  exactKeys(p, keys, `Marbles ${module.id} parameters`);
  bounded(p.tModel, 0, 6, "Marbles T model", true);
  bounded(p.tRange, 0, 2, "Marbles T range", true);
  for (const key of ["tRate", "tBias", "tJitter", "dejaVu", "tPulseWidth", "tPulseWidthStd", "xSpread", "xBias", "xSteps", "ySpread", "yBias", "ySteps", "yDivider"]) bounded(p[key], 0, 1, `Marbles ${key}`);
  bounded(p.xControlMode, 0, 2, "Marbles X control mode", true);
  bounded(p.xRange, 0, 2, "Marbles X range", true);
  bounded(p.yRange, 0, 2, "Marbles Y range", true);
  bounded(p.scale, 0, 5, "Marbles scale", true);
  return keys.map((key) => p[key]);
}

function compileThroughV2(module, definitions) {
  const type = LEGACY_TYPES[module.type];
  requireCondition(type, `unsupported Rack module type ${module.type}`);
  let parameters = module.parameters;
  if (module.type === "mutable.plaits.original.v1") {
    const { harmonicsCvAmount, timbreCvAmount, morphCvAmount, ...legacy } = parameters;
    parameters = legacy;
  } else if (module.type === "mutable.rings.original.v1") {
    const { frequencyCvAmount, structureCvAmount, brightnessCvAmount, dampingCvAmount, positionCvAmount, ...legacy } = parameters;
    parameters = legacy;
  }
  const compatModule = { ...module, type, parameters };
  const compatPatch = {
    schema: "goho.rack-patch.v2", version: 2,
    patchId: `single-${module.id}`.slice(0, 96), sampleRate: 48000,
    modules: [compatModule], connections: [], master: CUSTOM_V2_MASTER,
  };
  const compiled = compileRackPatchV2(compatPatch, definitions);
  let output = compiled.modules[0].parameters;
  if (module.type === "mutable.plaits.original.v1") {
    output = [...output,
      boundedNumber(module.parameters.frequencyModAmount ?? 1, -1, 1, "Plaits frequency CV amount"),
      boundedNumber(module.parameters.harmonicsCvAmount ?? 1, -1, 1, "Plaits harmonics CV amount"),
      boundedNumber(module.parameters.timbreCvAmount ?? 1, -1, 1, "Plaits timbre CV amount"),
      boundedNumber(module.parameters.morphCvAmount ?? 1, -1, 1, "Plaits morph CV amount")];
  } else if (module.type === "mutable.rings.original.v1") {
    output = [...output, ...["frequencyCvAmount", "structureCvAmount", "brightnessCvAmount", "dampingCvAmount", "positionCvAmount"].map((key) => boundedNumber(module.parameters[key] ?? 1, -1, 1, `Rings ${key}`))];
  }
  return { compiled: { ...compiled.modules[0], parameters: output }, custom: module.type === "goho.custom.v1" ? compiled : null };
}
function boundedNumber(value, minimum, maximum, label) {
  bounded(value, minimum, maximum, label);
  return value;
}

function portIndex(moduleType, direction, kind, port, moduleId) {
  const ports = PORTS[moduleType]?.[kind]?.[direction === "output" ? "out" : "in"] || [];
  const index = ports.indexOf(port);
  requireCondition(index >= 0, `invalid ${kind} ${direction} port ${moduleId}.${port}`);
  return index;
}

export function compileRackPatchV3(bundleInput) {
  const patch = bundleInput?.patch ?? bundleInput;
  const definitions = bundleInput?.customDefinitions ?? {};
  requireCondition(patch?.schema === RACK_PATCH_V3_SCHEMA && patch.version === 3, "unsupported Rack Patch v3 schema");
  requireCondition(typeof patch.patchId === "string" && patch.patchId.length > 0 && patch.patchId.length <= 96, "Rack Patch v3 needs a bounded patchId");
  requireCondition(patch.sampleRate === 48000, "Rack Patch v3 requires 48 kHz");
  requireCondition(Array.isArray(patch.modules) && patch.modules.length >= 1 && patch.modules.length <= RACK_MODULE_LIMITS.modules, `Rack Patch module count must be 1–${RACK_MODULE_LIMITS.modules}`);
  requireCondition(Array.isArray(patch.connections) && patch.connections.length <= RACK_MODULE_LIMITS.connections, `Rack Patch connection count exceeds ${RACK_MODULE_LIMITS.connections}`);
  requireCondition(patch.master?.id === MASTER_ID && patch.master.type === MASTER_TYPE && patch.master.version === 1, "Rack Patch v3 requires the fixed Stereo Master");
  exactKeys(patch.master.parameters, ["gain"], "Master parameters");
  bounded(patch.master.parameters.gain, 0, 2, "Master gain");

  const moduleById = new Map();
  const numericIds = new Map();
  const compiledModules = [];
  const customGraphs = [];
  for (const module of patch.modules) {
    requireCondition(module && typeof module.id === "string" && module.id.length > 0 && module.id.length <= 96, "Rack module requires a stable ID");
    requireCondition(module.version === 1 && MODULE_CODES[module.type], `unsupported Rack module type/version: ${module.type}`);
    requireCondition(!moduleById.has(module.id) && module.id !== MASTER_ID, `duplicate or reserved Rack module ID ${module.id}`);
    const numericId = rackNumericIdForInstance(module.id);
    requireCondition(!numericIds.has(numericId), `numeric module ID collision for ${module.id}`);
    numericIds.set(numericId, module.id);
    moduleById.set(module.id, module);

    let parameters;
    let custom = null;
    if (module.type === "mutable.marbles.original.v1") {
      parameters = compileMarblesParameters(module);
    } else {
      if (module.type === "goho.custom.v1") {
        requireCondition(typeof module.definitionRef === "string" && definitionFor(definitions, module.definitionRef), `Custom definition not found: ${module.definitionRef}`);
      }
      const result = compileThroughV2(module, definitions);
      parameters = result.compiled.parameters;
      custom = result.custom;
    }
    requireCondition(parameters.length <= 32, `${module.id} has too many parameters`);
    compiledModules.push({ id: module.id, numericId, type: MODULE_CODES[module.type], parameters });
    if (custom) customGraphs.push({
      numericId,
      nodes: custom.customNodes,
      connections: custom.customConnections,
    });
  }

  const destinations = new Set();
  const edges = [];
  for (const connection of patch.connections) {
    requireCondition(connection && Object.hasOwn(SIGNAL_CODES, connection.kind) && connection.from && connection.to, "Rack connection must contain Audio, CV or Gate endpoints");
    const source = moduleById.get(connection.from.module);
    requireCondition(source, `unknown source module ${connection.from.module}`);
    const kind = connection.kind;
    const sourcePort = portIndex(source.type, "output", kind, connection.from.port, source.id);
    const isMaster = connection.to.module === MASTER_ID;
    let destinationNumericId = 0;
    let destinationPort;
    if (isMaster) {
      requireCondition(kind === "audio", "Stereo Master accepts audio only");
      destinationPort = MASTER_PORTS.indexOf(connection.to.port);
      requireCondition(destinationPort >= 0, `invalid Master input ${connection.to.port}`);
    } else {
      const destination = moduleById.get(connection.to.module);
      requireCondition(destination, `unknown destination module ${connection.to.module}`);
      requireCondition(source.id !== destination.id, "Rack self-connections are not supported");
      destinationPort = portIndex(destination.type, "input", kind, connection.to.port, destination.id);
      destinationNumericId = rackNumericIdForInstance(destination.id);
    }
    const destinationKey = `${connection.to.module}:${kind}:${connection.to.port}`;
    requireCondition(!destinations.has(destinationKey), `input ${destinationKey} already has a cable`);
    destinations.add(destinationKey);
    edges.push({
      kind: SIGNAL_CODES[kind], signalName: kind,
      sourceNumericId: rackNumericIdForInstance(source.id), sourcePort,
      destinationNumericId, destinationPort, isMaster,
      edgeKey: `${source.id}:${connection.from.port}>${connection.to.module}:${connection.to.port}`,
    });
  }
  return {
    modules: compiledModules,
    customGraphs,
    connections: edges,
    masterGain: patch.master.parameters.gain,
  };
}

export function submitRackPatchV3(module, handle, bundleInput, customDefinitions = {}) {
  const bundle = bundleInput?.patch
    ? bundleInput
    : { patch: bundleInput, customDefinitions };
  const compiled = compileRackPatchV3(bundle);
  const check = (status, label) => { if (status !== 0) throw new Error(`${label} failed with Rack status ${status}`); };
  check(module._goho_rack_011_begin_patch(handle), "begin patch");
  check(module._goho_rack_011_clear_modules(handle), "clear modules");
  check(module._goho_rack_011_set_master_gain(handle, compiled.masterGain), "set Master gain");
  for (const item of compiled.modules) {
    const values = new Float32Array(item.parameters);
    const pointer = values.length ? module._malloc(values.byteLength) : 0;
    if (pointer) module.HEAPF32.set(values, pointer >>> 2);
    let status;
    try { status = module._goho_rack_011_add_module(handle, item.numericId, item.type, pointer, values.length); }
    finally { if (pointer) module._free(pointer); }
    check(status, `add module ${item.id}`);
  }
  for (const graph of compiled.customGraphs) {
    check(module._goho_rack_011_custom_clear(handle, graph.numericId), "clear Custom graph");
    for (const node of graph.nodes) {
      const values = new Float32Array(node.parameters);
      const pointer = values.length ? module._malloc(values.byteLength) : 0;
      if (pointer) module.HEAPF32.set(values, pointer >>> 2);
      let status;
      try { status = module._goho_rack_011_custom_add_node_v2(handle, graph.numericId, node.numericId, node.type, pointer, values.length); }
      finally { if (pointer) module._free(pointer); }
      check(status, `add Custom node ${node.id}`);
    }
    for (const edge of graph.connections)
      check(module._goho_rack_011_custom_connect_v2(handle, graph.numericId, edge.from, edge.fromPort, edge.to, edge.toPort), `connect Custom nodes ${edge.from} to ${edge.to}`);
  }
  for (const edge of compiled.connections) {
    const status = edge.isMaster
      ? module._goho_rack_011_connect_master(handle, edge.sourceNumericId, edge.sourcePort, edge.destinationPort)
      : module._goho_rack_011_connect_typed(handle, edge.sourceNumericId, edge.sourcePort, edge.destinationNumericId, edge.destinationPort, edge.kind);
    check(status, `connect ${edge.signalName} cable ${edge.edgeKey}`);
  }
  check(module._goho_rack_011_commit_patch(handle), "commit Rack patch");
  return module._goho_rack_011_active_revision(handle) + 1;
}

export function saveRackPatchV3(bundle) {
  compileRackPatchV3(bundle);
  return JSON.stringify(bundle, null, 2);
}
export function loadRackPatchV3(serialized) {
  const bundle = JSON.parse(serialized);
  compileRackPatchV3(bundle);
  return bundle;
}
export { setRackModuleParameter, triggerRackModule };
