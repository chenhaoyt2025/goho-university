import {
  compileRackPatch,
  migrateCustomDefinitionV1ToV2,
  validateCustomDefinition,
} from "../../rack_008/web/patch_adapter.mjs";

export const RACK_PATCH_V2_SCHEMA = "goho.rack-patch.v2";
export const RACK_MODULE_TYPES = Object.freeze({
  PLAITS: "mutable.plaits.original.v1",
  RINGS: "mutable.rings.original.v1",
  CLOUDS: "mutable.clouds.original.v1",
  WARPS: "mutable.warps.original.v1",
  BEADS: "mutable.beads.original.v1",
  CUSTOM: "goho.custom.v1",
});
export const RACK_MODULE_LIMITS = Object.freeze({
  modules: 10,
  instancesPerMutableType: 2,
  customInstances: 1,
  connections: 64,
});

const TYPE_CODES = Object.freeze({
  [RACK_MODULE_TYPES.PLAITS]: 1,
  [RACK_MODULE_TYPES.RINGS]: 2,
  [RACK_MODULE_TYPES.CLOUDS]: 3,
  [RACK_MODULE_TYPES.WARPS]: 4,
  [RACK_MODULE_TYPES.CUSTOM]: 5,
  [RACK_MODULE_TYPES.BEADS]: 6,
});
const MASTER_TYPE = "system.master.stereo.v1";

const MODULE_PORTS = Object.freeze({
  [RACK_MODULE_TYPES.PLAITS]: {
    inputs: [], outputs: ["out", "aux"],
  },
  [RACK_MODULE_TYPES.RINGS]: {
    inputs: ["in"], outputs: ["odd", "even"],
  },
  [RACK_MODULE_TYPES.CLOUDS]: {
    inputs: ["in.l", "in.r"], outputs: ["out.l", "out.r"],
  },
  [RACK_MODULE_TYPES.WARPS]: {
    inputs: ["carrier.in", "modulator.in"], outputs: ["out", "aux"],
  },
  [RACK_MODULE_TYPES.CUSTOM]: {
    inputs: ["audio.in"], outputs: ["audio.out"],
  },
  [RACK_MODULE_TYPES.BEADS]: {
    inputs: ["in.l", "in.r"], outputs: ["out.l", "out.r"],
  },
});
const MASTER_INPUTS = Object.freeze(["L", "R"]);

function requireCondition(condition, message) {
  if (!condition) throw new Error(message);
}

function isIntegerIn(value, minimum, maximum) {
  return Number.isInteger(value) && value >= minimum && value <= maximum;
}

function isNumberIn(value, minimum, maximum) {
  return Number.isFinite(value) && value >= minimum && value <= maximum;
}

function exactKeys(object, keys, label) {
  requireCondition(object && typeof object === "object" && !Array.isArray(object),
    `${label} must be an object`);
  const actual = Object.keys(object).sort();
  const expected = [...keys].sort();
  requireCondition(actual.length === expected.length &&
    actual.every((key, index) => key === expected[index]),
  `${label} must contain exactly: ${expected.join(", ")}`);
}

function validateParameters(module) {
  const p = module.parameters;
  switch (module.type) {
    case RACK_MODULE_TYPES.PLAITS:
      exactKeys(p, ["engine", "pitchSemitones", "harmonics", "timbre", "morph"],
        `Plaits ${module.id} parameters`);
      requireCondition(isIntegerIn(p.engine, 0, 23) &&
        isNumberIn(p.pitchSemitones, 0, 127), "invalid Plaits engine or pitch");
      for (const name of ["harmonics", "timbre", "morph"])
        requireCondition(isNumberIn(p[name], 0, 1), `invalid Plaits ${name}`);
      return [p.engine, p.pitchSemitones, p.harmonics, p.timbre, p.morph];
    case RACK_MODULE_TYPES.RINGS:
      exactKeys(p, ["model", "polyphony", "note", "structure", "brightness",
        "damping", "position", "internalExciter"], `Rings ${module.id} parameters`);
      requireCondition(isIntegerIn(p.model, 0, 5) &&
        isIntegerIn(p.polyphony, 1, 4) && isNumberIn(p.note, 0, 127),
      "invalid Rings model, polyphony or note");
      for (const name of ["structure", "brightness", "damping", "position"])
        requireCondition(isNumberIn(p[name], 0, 1), `invalid Rings ${name}`);
      requireCondition(typeof p.internalExciter === "boolean",
        "Rings internalExciter must be boolean");
      return [p.model, p.polyphony, p.note, p.structure, p.brightness,
        p.damping, p.position, p.internalExciter ? 1 : 0];
    case RACK_MODULE_TYPES.CLOUDS:
      exactKeys(p, ["mode", "position", "size", "pitch", "density", "texture",
        "blend", "freeze", "feedback", "reverb", "stereoSpread"],
      `Clouds ${module.id} parameters`);
      requireCondition(isIntegerIn(p.mode, 0, 3) &&
        isNumberIn(p.pitch, -48, 48) && typeof p.freeze === "boolean",
      "invalid Clouds mode, pitch or freeze state");
      for (const name of ["position", "size", "density", "texture", "blend",
        "feedback", "reverb", "stereoSpread"])
        requireCondition(isNumberIn(p[name], 0, 1), `invalid Clouds ${name}`);
      return [p.mode, p.position, p.size, p.pitch, p.density, p.texture,
        p.blend, p.freeze ? 1 : 0, p.feedback, p.reverb, p.stereoSpread];
    case RACK_MODULE_TYPES.WARPS:
      exactKeys(p, ["algorithm", "timbre", "carrierLevel", "modulatorLevel",
        "carrierShape", "note"], `Warps ${module.id} parameters`);
      requireCondition(isNumberIn(p.algorithm, 0, 1) &&
        isNumberIn(p.timbre, 0, 1) && isNumberIn(p.carrierLevel, 0, 1) &&
        isNumberIn(p.modulatorLevel, 0, 1) &&
        isIntegerIn(p.carrierShape, 0, 3) && isNumberIn(p.note, 0, 120),
      "invalid Warps parameters");
      return [p.algorithm, p.timbre, p.carrierLevel, p.modulatorLevel,
        p.carrierShape, p.note];
    case RACK_MODULE_TYPES.BEADS:
      exactKeys(p, ["time", "size", "pitch", "density", "shape", "dryWet",
        "feedback", "reverb", "timeAmount", "sizeAmount", "pitchAmount",
        "shapeAmount", "media", "freeze"], `Beads ${module.id} parameters`);
      for (const name of ["time", "size", "density", "shape", "dryWet",
        "feedback", "reverb"])
        requireCondition(isNumberIn(p[name], 0, 1), `invalid Beads ${name}`);
      for (const name of ["timeAmount", "sizeAmount", "pitchAmount", "shapeAmount"])
        requireCondition(isNumberIn(p[name], -1, 1), `invalid Beads ${name}`);
      requireCondition(isNumberIn(p.pitch, -48, 48) &&
        isIntegerIn(p.media, 0, 3) && typeof p.freeze === "boolean",
      "invalid Beads pitch, media or freeze state");
      return [p.time, p.size, p.pitch, p.density, p.shape, p.dryWet,
        p.feedback, p.reverb, p.timeAmount, p.sizeAmount, p.pitchAmount,
        p.shapeAmount, p.media, p.freeze ? 1 : 0];
    case RACK_MODULE_TYPES.CUSTOM:
      exactKeys(p, [], `Custom ${module.id} parameters`);
      requireCondition(typeof module.definitionRef === "string" &&
        module.definitionRef.length > 0, "Custom requires definitionRef");
      return [];
    default:
      throw new Error(`unsupported Rack module type: ${module.type}`);
  }
}

function resolveDefinition(definitions, id) {
  if (definitions instanceof Map) return definitions.get(id);
  if (Array.isArray(definitions))
    return definitions.find((definition) => definition?.definition_id === id ||
      definition?.definitionId === id);
  return definitions?.[id] ?? (definitions?.definition_id === id ? definitions : undefined);
}

/** Stable, non-zero C ABI IDs; collisions are rejected by the patch compiler. */
export function rackNumericIdForInstance(instanceId) {
  requireCondition(typeof instanceId === "string" && instanceId.length > 0,
    "module instance ID must be a non-empty string");
  let hash = 2166136261;
  for (let index = 0; index < instanceId.length; ++index) {
    hash ^= instanceId.charCodeAt(index);
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  return hash === 0 ? 1 : hash;
}

function customAsLegacyRack(customModule, definition) {
  const normalizedDefinition = definition?.schema === "goho.custom-definition.v1"
    ? migrateCustomDefinitionV1ToV2(definition)
    : validateCustomDefinition(definition);
  const patch = {
    schema: "goho.rack-patch.v1",
    patchId: "online-010-custom-validation",
    sampleRate: 48000,
    modules: [
      { id: "plaits-1", type: RACK_MODULE_TYPES.PLAITS, version: 1,
        parameters: { engine: 0, pitchSemitones: 48,
          harmonics: 0.5, timbre: 0.5, morph: 0.5 } },
      { id: "custom-1", type: RACK_MODULE_TYPES.CUSTOM, version: 1,
        definitionRef: normalizedDefinition.definition_id },
      { id: "master-1", type: MASTER_TYPE, version: 1,
        parameters: { gain: 0.75 } },
    ],
    connections: [
      { from: { module: "plaits-1", port: "out" },
        to: { module: "custom-1", port: "audio.in" } },
      { from: { module: "custom-1", port: "audio.out" },
        to: { module: "master-1", port: "L" } },
    ],
  };
  return { normalizedDefinition,
    compiled: compileRackPatch(patch, normalizedDefinition) };
}

/** Validates a v2 patch and compiles its typed ports into the native C ABI. */
export function compileRackPatchV2(patchInput, customDefinitions = {}) {
  requireCondition(patchInput?.schema === RACK_PATCH_V2_SCHEMA,
    "unsupported Rack Patch v2 schema");
  requireCondition(Number.isInteger(patchInput.version) && patchInput.version === 2,
    "unsupported Rack Patch version");
  requireCondition(typeof patchInput.patchId === "string" &&
    patchInput.patchId.length > 0 && patchInput.patchId.length <= 96,
  "Rack Patch v2 requires patchId");
  requireCondition(patchInput.sampleRate === 48000,
    "Rack Patch v2 requires 48 kHz");
  requireCondition(Array.isArray(patchInput.modules) &&
    patchInput.modules.length >= 1 &&
    patchInput.modules.length <= RACK_MODULE_LIMITS.modules,
  "Rack Patch v2 module count is outside the supported limit");
  requireCondition(Array.isArray(patchInput.connections) &&
    patchInput.connections.length <= RACK_MODULE_LIMITS.connections,
  "Rack Patch v2 connection count is outside the supported limit");
  requireCondition(patchInput.master?.id === "master-1" &&
    patchInput.master.type === MASTER_TYPE &&
    patchInput.master.version === 1 &&
    typeof patchInput.master.id === "string" && patchInput.master.id.length > 0,
  "Rack Patch v2 requires the fixed Stereo Master object");
  exactKeys(patchInput.master.parameters, ["gain"], "Master parameters");
  requireCondition(isNumberIn(patchInput.master.parameters.gain, 0, 2),
    "Master gain must be in [0, 2]");

  const moduleById = new Map();
  const moduleCounts = new Map();
  const numericById = new Map();
  const idByNumeric = new Map();
  const compiledModules = [];
  for (const module of patchInput.modules) {
    requireCondition(module && typeof module.id === "string" &&
      module.id.length > 0 && module.id.length <= 96,
    "Rack module requires a bounded stable instance ID");
    requireCondition(module.version === 1 && TYPE_CODES[module.type],
      `unsupported Rack module type or version: ${module.type}`);
    requireCondition(!moduleById.has(module.id), `duplicate module ID ${module.id}`);
    const params = validateParameters(module);
    const count = (moduleCounts.get(module.type) ?? 0) + 1;
    moduleCounts.set(module.type, count);
    requireCondition(module.type === RACK_MODULE_TYPES.CUSTOM
      ? count <= RACK_MODULE_LIMITS.customInstances
      : module.type === RACK_MODULE_TYPES.BEADS
        ? count <= 1
        : count <= RACK_MODULE_LIMITS.instancesPerMutableType,
    `instance limit exceeded for ${module.type}`);
    const numericId = rackNumericIdForInstance(module.id);
    requireCondition(!idByNumeric.has(numericId),
      `numeric module ID collision: ${module.id} and ${idByNumeric.get(numericId)}`);
    idByNumeric.set(numericId, module.id);
    numericById.set(module.id, numericId);
    moduleById.set(module.id, module);
    compiledModules.push({ id: module.id, numericId,
      type: TYPE_CODES[module.type], parameters: params });
  }
  requireCondition(!moduleById.has(patchInput.master.id),
    "Stereo Master ID must not collide with a product module");

  const destinations = new Set();
  const compiledConnections = [];
  const audioDestinations = new Set();
  for (const connection of patchInput.connections) {
    requireCondition(connection?.kind === "audio" && connection.from && connection.to,
      "Rack Patch v2 cable must be a typed audio connection");
    const sourceModule = moduleById.get(connection.from.module);
    requireCondition(sourceModule, `unknown audio source module ${connection.from.module}`);
    const sourcePort = MODULE_PORTS[sourceModule.type].outputs.indexOf(connection.from.port);
    requireCondition(sourcePort >= 0,
      `invalid output port ${connection.from.module}.${connection.from.port}`);
    let destinationNumericId = 0;
    let destinationPort = -1;
    const isMaster = connection.to.module === patchInput.master.id;
    if (isMaster) {
      destinationPort = MASTER_INPUTS.indexOf(connection.to.port);
    } else {
      const destinationModule = moduleById.get(connection.to.module);
      requireCondition(destinationModule,
        `unknown audio destination module ${connection.to.module}`);
      destinationPort = MODULE_PORTS[destinationModule.type].inputs.indexOf(
        connection.to.port);
      destinationNumericId = numericById.get(connection.to.module);
      requireCondition(connection.from.module !== connection.to.module,
        "self-connections are not supported");
      audioDestinations.add(`${connection.to.module}:${connection.to.port}`);
    }
    requireCondition(destinationPort >= 0,
      `invalid audio input port ${connection.to.module}.${connection.to.port}`);
    const edgeKey = `${connection.from.module}:${connection.from.port}>` +
      `${connection.to.module}:${connection.to.port}`;
    requireCondition(!destinations.has(edgeKey), `duplicate cable ${edgeKey}`);
    destinations.add(edgeKey);
    compiledConnections.push({ sourceNumericId: numericById.get(connection.from.module),
      sourcePort, destinationNumericId, destinationPort, isMaster, edgeKey });
  }

  let customDefinition = null;
  let customNodes = [];
  let customConnections = [];
  const customModule = compiledModules.find((module) =>
    module.type === TYPE_CODES[RACK_MODULE_TYPES.CUSTOM]);
  if (customModule) {
    const customSpec = moduleById.get(customModule.id);
    const definition = resolveDefinition(customDefinitions, customSpec.definitionRef);
    requireCondition(definition,
      `Custom Definition not found: ${customSpec.definitionRef}`);
    const result = customAsLegacyRack(customSpec, definition);
    customDefinition = result.normalizedDefinition;
    customNodes = result.compiled.customNodes;
    customConnections = result.compiled.customConnections;
  }

  return {
    schema: RACK_PATCH_V2_SCHEMA,
    patchId: patchInput.patchId,
    sampleRate: 48000,
    modules: compiledModules,
    connections: compiledConnections,
    master: { id: patchInput.master.id, gain: patchInput.master.parameters.gain },
    customModuleNumericId: customModule?.numericId ?? 0,
    customDefinition,
    customNodes,
    customConnections,
    audioDestinations: [...audioDestinations],
  };
}

/** Losslessly converts the fixed three-object ONLINE-008 Rack Patch v1. */
export function migrateRackPatchV1ToV2(patch, customDefinition) {
  requireCondition(patch?.schema === "goho.rack-patch.v1",
    "unsupported Rack Patch v1 schema");
  requireCondition(Array.isArray(patch.modules), "Rack Patch v1 modules are missing");
  const master = patch.modules.find((module) => module.type === MASTER_TYPE);
  requireCondition(master && master.version === 1,
    "Rack Patch v1 Stereo Master is missing");
  const modules = patch.modules.filter((module) => module.type !== MASTER_TYPE)
    .map((module) => structuredClone(module));
  const normalizedDefinition = customDefinition?.schema === "goho.custom-definition.v1"
    ? migrateCustomDefinitionV1ToV2(customDefinition)
    : validateCustomDefinition(customDefinition);
  const legacyCustom = modules.find((module) => module.type === RACK_MODULE_TYPES.CUSTOM);
  requireCondition(legacyCustom, "Rack Patch v1 Custom module is missing");
  legacyCustom.definitionRef = normalizedDefinition.definition_id;
  const migrated = {
    schema: RACK_PATCH_V2_SCHEMA,
    version: 2,
    patchId: patch.patchId,
    sampleRate: patch.sampleRate,
    modules,
    connections: patch.connections.map((connection) => ({
      kind: "audio",
      from: structuredClone(connection.from),
      to: structuredClone(connection.to),
    })),
    master: {
      id: master.id,
      type: MASTER_TYPE,
      version: 1,
      parameters: { gain: master.parameters.gain },
    },
  };
  compileRackPatchV2(migrated,
    { [normalizedDefinition.definition_id]: normalizedDefinition });
  return {
    patch: migrated,
    customDefinitions: { [normalizedDefinition.definition_id]: normalizedDefinition },
  };
}

/** Stages a validated graph away from process(); activation occurs next block. */
export function submitRackPatchV2(module, handle, patchInput, definitions = {}) {
  let patch = patchInput;
  let customDefinitions = definitions;
  if (patchInput?.schema === "goho.rack-patch.v1") {
    const migrated = migrateRackPatchV1ToV2(patchInput, definitions);
    patch = migrated.patch;
    customDefinitions = migrated.customDefinitions;
  }
  const compiled = compileRackPatchV2(patch, customDefinitions);
  const check = (status, label) => {
    if (status !== 0) throw new Error(`${label} failed with Rack status ${status}`);
  };
  check(module._goho_rack_011_begin_patch(handle), "begin patch");
  check(module._goho_rack_011_clear_modules(handle), "clear modules");
  check(module._goho_rack_011_set_master_gain(handle, compiled.master.gain),
    "set Master gain");
  for (const item of compiled.modules) {
    const values = new Float32Array(item.parameters);
    const pointer = values.length === 0 ? 0 : module._malloc(values.byteLength);
    if (values.length > 0) module.HEAPF32.set(values, pointer >>> 2);
    let status;
    try {
      status = module._goho_rack_011_add_module(handle, item.numericId,
        item.type, pointer, values.length);
    } finally {
      if (pointer) module._free(pointer);
    }
    check(status, `add module ${item.id}`);
  }
  if (compiled.customModuleNumericId) {
    check(module._goho_rack_011_custom_clear(handle,
      compiled.customModuleNumericId), "clear Custom graph");
    for (const node of compiled.customNodes) {
      const values = new Float32Array(node.parameters);
      const pointer = values.length === 0 ? 0 : module._malloc(values.byteLength);
      if (values.length > 0) module.HEAPF32.set(values, pointer >>> 2);
      let status;
      try {
        status = module._goho_rack_011_custom_add_node_v2(handle,
          compiled.customModuleNumericId, node.numericId, node.type,
          pointer, values.length);
      } finally {
        if (pointer) module._free(pointer);
      }
      check(status, `add Custom node ${node.id}`);
    }
    for (const edge of compiled.customConnections)
      check(module._goho_rack_011_custom_connect_v2(handle,
        compiled.customModuleNumericId, edge.from, edge.fromPort,
        edge.to, edge.toPort), `connect Custom nodes ${edge.from} to ${edge.to}`);
  }
  for (const edge of compiled.connections) {
    const status = edge.isMaster
      ? module._goho_rack_011_connect_master(handle, edge.sourceNumericId,
          edge.sourcePort, edge.destinationPort)
      : module._goho_rack_011_connect_audio(handle, edge.sourceNumericId,
          edge.sourcePort, edge.destinationNumericId, edge.destinationPort);
    check(status, `connect audio cable ${edge.edgeKey}`);
  }
  check(module._goho_rack_011_commit_patch(handle), "commit Rack patch");
  return module._goho_rack_011_active_revision(handle) + 1;
}

export function triggerRackModule(module, handle, instanceId) {
  const status = module._goho_rack_011_trigger_module(handle,
    rackNumericIdForInstance(instanceId));
  if (status !== 0) throw new Error(`trigger ${instanceId} failed with Rack status ${status}`);
}

export function saveRackPatchV2(patch, customDefinitions = {}) {
  compileRackPatchV2(patch, customDefinitions);
  return JSON.stringify({ patch, customDefinitions }, null, 2);
}

export function loadRackPatchV2(serialized) {
  const bundle = JSON.parse(serialized);
  compileRackPatchV2(bundle.patch, bundle.customDefinitions ?? {});
  return { patch: bundle.patch, customDefinitions: bundle.customDefinitions ?? {} };
}

export function setRackModuleParameter(patch, instanceId, parameterId, value) {
  const updated = structuredClone(patch);
  const target = updated.modules.find((module) => module.id === instanceId);
  requireCondition(target, `Rack module not found: ${instanceId}`);
  requireCondition(Object.hasOwn(target.parameters ?? {}, parameterId),
    `unknown parameter ${instanceId}.${parameterId}`);
  target.parameters[parameterId] = value;
  return updated;
}
