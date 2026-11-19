export const RACK_PATCH_SCHEMA = "goho.rack-patch.v1";
export const CUSTOM_DEFINITION_SCHEMA = "goho.custom-definition.v1";

const moduleTypes = new Set([
  "mutable.plaits.original.v1",
  "goho.custom.v1",
  "system.master.stereo.v1",
]);

function requireCondition(condition, message) {
  if (!condition) throw new Error(message);
}

function validateCustomDefinition(definition, expectedId) {
  requireCondition(definition && definition.schema === CUSTOM_DEFINITION_SCHEMA,
    "unsupported Custom Definition schema");
  requireCondition(definition.definitionId === expectedId,
    "Rack references a different Custom Definition");
  requireCondition(definition.version === 1 &&
    definition.ownership === "user-editable", "invalid Custom Definition version/ownership");
  requireCondition(Array.isArray(definition.nodes) &&
    definition.nodes.length >= 2 && definition.nodes.length <= 10,
  "Custom Definition node count is outside [2, 10]");
  requireCondition(Array.isArray(definition.connections) &&
    definition.connections.length + 1 === definition.nodes.length,
  "Custom Definition must be one connected, non-branching chain");

  const byId = new Map();
  for (const node of definition.nodes) {
    requireCondition(node && typeof node.id === "string" && node.id.length > 0,
      "Custom node requires a stable ID");
    requireCondition(!byId.has(node.id), `duplicate Custom node ID: ${node.id}`);
    requireCondition(["audio.input", "filter.lowpass", "gain", "audio.output"].includes(node.type),
      `unsupported Custom node type: ${node.type}`);
    if (node.type === "filter.lowpass") {
      const value = node.parameters?.cutoffHz;
      requireCondition(Number.isFinite(value) && value >= 20 && value <= 20000,
        `invalid low-pass cutoff on ${node.id}`);
      const resonance = node.parameters?.resonance;
      requireCondition(Number.isFinite(resonance) && resonance >= 0 && resonance <= 1,
        `invalid low-pass resonance on ${node.id}`);
    }
    if (node.type === "gain") {
      const value = node.parameters?.gain;
      requireCondition(Number.isFinite(value) && value >= 0 && value <= 4,
        `invalid gain on ${node.id}`);
    }
    byId.set(node.id, node);
  }
  const inputs = [...byId.values()].filter((node) => node.type === "audio.input");
  const outputs = [...byId.values()].filter((node) => node.type === "audio.output");
  requireCondition(inputs.length === 1 && outputs.length === 1,
    "Custom Definition needs exactly one Audio Input and one Audio Output");

  const nextById = new Map();
  const inDegree = new Map([...byId.keys()].map((id) => [id, 0]));
  for (const edge of definition.connections) {
    requireCondition(edge && byId.has(edge.from) && byId.has(edge.to) && edge.from !== edge.to,
      "Custom connection references an invalid node");
    requireCondition(!nextById.has(edge.from), "Custom graph branches from an output");
    nextById.set(edge.from, edge.to);
    inDegree.set(edge.to, inDegree.get(edge.to) + 1);
    requireCondition(inDegree.get(edge.to) <= 1, "Custom graph merges multiple inputs");
  }
  requireCondition(inDegree.get(inputs[0].id) === 0 && !nextById.has(outputs[0].id),
    "Custom graph endpoints are connected in the wrong direction");
  const ordered = [];
  const visited = new Set();
  let current = inputs[0].id;
  while (current !== undefined) {
    requireCondition(!visited.has(current), "Custom graph contains a cycle");
    visited.add(current);
    ordered.push(byId.get(current));
    current = nextById.get(current);
  }
  requireCondition(ordered.at(-1).id === outputs[0].id && ordered.length === byId.size,
    "Custom graph contains disconnected nodes or has no Audio Output");
  return ordered;
}

/** Validates the fixed Rack v1 product modules and compiles their stable IDs. */
export function compileRackPatch(patch, customDefinition) {
  requireCondition(patch && patch.schema === RACK_PATCH_SCHEMA,
    "unsupported Rack Patch schema");
  requireCondition(patch.sampleRate === 48000, "Rack v1 requires 48 kHz");
  requireCondition(Array.isArray(patch.modules) && patch.modules.length === 3,
    "Rack v1 requires exactly Plaits, Custom, and fixed Master modules");
  const byId = new Map();
  const byType = new Map();
  for (const module of patch.modules) {
    requireCondition(module && typeof module.id === "string" && module.id.length > 0,
      "Rack module requires a stable instance ID");
    requireCondition(moduleTypes.has(module.type),
      `DSP sub-units cannot be placed in the Rack: ${module.type}`);
    requireCondition(module.version === 1,
      `unsupported Rack module version for ${module.type}`);
    requireCondition(!byId.has(module.id), `duplicate Rack module ID: ${module.id}`);
    requireCondition(!byType.has(module.type), `Rack v1 supports one ${module.type} instance`);
    byId.set(module.id, module);
    byType.set(module.type, module);
  }
  const plaits = byType.get("mutable.plaits.original.v1");
  const custom = byType.get("goho.custom.v1");
  const master = byType.get("system.master.stereo.v1");
  requireCondition(plaits && custom && master, "Rack v1 requires all three product modules");
  requireCondition(plaits.parameters && typeof plaits.parameters === "object",
    "Plaits parameters are required");
  requireCondition(master.parameters && typeof master.parameters === "object",
    "Master parameters are required");
  const p = plaits.parameters;
  requireCondition(Number.isInteger(p?.engine) && p.engine >= 0 && p.engine <= 23,
    "Plaits engine must be an integer in [0, 23]");
  requireCondition(Number.isFinite(p?.pitchSemitones) && p.pitchSemitones >= 0 && p.pitchSemitones <= 127,
    "Plaits pitch must be in semitones [0, 127]");
  for (const key of ["harmonics", "timbre", "morph"])
    requireCondition(Number.isFinite(p[key]) && p[key] >= 0 && p[key] <= 1,
      `Plaits ${key} must be normalized to [0, 1]`);
  const masterGain = master.parameters?.gain;
  requireCondition(Number.isFinite(masterGain) && masterGain >= 0 && masterGain <= 2,
    "Master gain must be linear in [0, 2]");
  const orderedCustomNodes = validateCustomDefinition(
    customDefinition, custom.definitionRef);

  const sources = {
    [plaits.id]: new Map([["out", 1], ["aux", 2]]),
    [custom.id]: new Map([["audio.out", 3]]),
  };
  const destinations = {
    [`${custom.id}:audio.in`]: { kind: "custom", source: 0 },
    [`${master.id}:L`]: { kind: "left", source: 0 },
    [`${master.id}:R`]: { kind: "right", source: 0 },
  };
  const seenDestinations = new Set();
  requireCondition(Array.isArray(patch.connections), "Rack connections must be an array");
  for (const edge of patch.connections) {
    const from = edge?.from;
    const to = edge?.to;
    requireCondition(from && to && typeof from.module === "string" &&
      typeof to.module === "string" && typeof from.port === "string" &&
      typeof to.port === "string", "Rack connection endpoints are malformed");
    const destinationKey = `${to.module}:${to.port}`;
    const destination = destinations[destinationKey];
    const source = sources[from.module]?.get(from.port);
    requireCondition(destination && source !== undefined,
      `invalid Rack port connection ${from.module}.${from.port} -> ${to.module}.${to.port}`);
    requireCondition(!seenDestinations.has(destinationKey),
      `Rack input ${destinationKey} has more than one connection`);
    seenDestinations.add(destinationKey);
    destination.source = source;
  }
  const customSource = destinations[`${custom.id}:audio.in`].source;
  requireCondition(customSource <= 2, "Custom cannot connect to itself or Master");
  return {
    engine: p.engine,
    pitchSemitones: p.pitchSemitones,
    harmonics: p.harmonics,
    timbre: p.timbre,
    morph: p.morph,
    customSource,
    masterLeftSource: destinations[`${master.id}:L`].source,
    masterRightSource: destinations[`${master.id}:R`].source,
    masterGain,
    customNodes: orderedCustomNodes.map((node) => ({
      id: node.id,
      type: ({
        "audio.input": 0,
        "filter.lowpass": 1,
        gain: 2,
        "audio.output": 3,
      })[node.type],
      value: node.type === "filter.lowpass" ? node.parameters.cutoffHz :
        node.type === "gain" ? node.parameters.gain : 0,
      secondaryValue: node.type === "filter.lowpass" ? node.parameters.resonance : 0,
    })),
    customConnections: customDefinition.connections.map((edge) => ({
      from: edge.from,
      to: edge.to,
    })),
  };
}

/** Sends a complete patch transaction to the Rack C ABI. */
export function submitRackPatch(module, handle, patch, customDefinition) {
  const compiled = compileRackPatch(patch, customDefinition);
  const check = (status, label) => {
    if (status !== 0) throw new Error(`${label} failed with Rack status ${status}`);
  };
  check(module._goho_rack_008_begin_patch(handle), "begin patch");
  check(module._goho_rack_008_set_plaits(
    handle, compiled.engine, compiled.pitchSemitones, compiled.harmonics,
    compiled.timbre, compiled.morph,
  ), "set Plaits controls");
  check(module._goho_rack_008_set_routes(
    handle, compiled.customSource, compiled.masterLeftSource,
    compiled.masterRightSource, compiled.masterGain,
  ), "set Rack routes");
  check(module._goho_rack_008_custom_clear(handle), "clear Custom definition");
  const nodeIds = new Map();
  compiled.customNodes.forEach((node, index) => {
    const numericId = index + 1;
    nodeIds.set(node.id, numericId);
    check(module._goho_rack_008_custom_add_node(
      handle, numericId, node.type, node.value, node.secondaryValue,
    ), `add Custom node ${node.id}`);
  });
  for (const edge of compiled.customConnections) {
    check(module._goho_rack_008_custom_connect(
      handle, nodeIds.get(edge.from), nodeIds.get(edge.to),
    ), `connect Custom nodes ${edge.from} to ${edge.to}`);
  }
  check(module._goho_rack_008_commit_patch(handle), "commit Rack patch");
  return module._goho_rack_008_active_revision(handle) + 1;
}
