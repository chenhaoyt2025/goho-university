export const NODE_DEFINITIONS = Object.freeze({
  oscillator: {
    type: "OSC",
    label: "OSCILLATOR",
    group: "source",
    description: "Shared source before the parallel split.",
    parameters: {
      frequency_hz: { label: "Frequency", kind: "number", min: 20, max: 2000, step: 1, unit: "Hz", default: 220, curve: "log" },
      waveform: { label: "Waveform", kind: "choice", options: ["sine", "triangle", "saw", "square"], default: "sine" }
    }
  },
  filter: {
    type: "Filter",
    label: "FILTER",
    group: "branch",
    description: "Prototype low-pass filter stage.",
    parameters: {
      cutoff_hz: { label: "Cutoff", kind: "number", min: 20, max: 20000, step: 1, unit: "Hz", default: 6000, curve: "log" },
      resonance: { label: "Resonance", kind: "number", min: 0, max: 1, step: 0.01, unit: "", default: 0.2, curve: "linear" }
    }
  },
  reverb: {
    type: "Reverb",
    label: "REVERB",
    group: "branch",
    description: "Prototype reverberation stage.",
    parameters: {
      mix: { label: "Mix", kind: "number", min: 0, max: 1, step: 0.01, unit: "%", default: 0.25, curve: "linear", percent: true },
      decay_s: { label: "Decay", kind: "number", min: 0.1, max: 10, step: 0.1, unit: "s", default: 1.8, curve: "linear" }
    }
  },
  master: {
    type: "Master Volume",
    label: "MASTER",
    group: "post_merge",
    description: "Output gain after the merge.",
    parameters: {
      gain: { label: "Gain", kind: "number", min: 0, max: 1, step: 0.01, unit: "%", default: 0.7, curve: "linear", percent: true }
    }
  }
});

export const DEFAULT_DEMO_CONTROLS = Object.freeze([
  { id: "offline-demo-01", label: "DEMO 01" },
  { id: "offline-demo-02", label: "DEMO 02" },
  { id: "offline-demo-03", label: "DEMO 03" },
  { id: "offline-demo-04", label: "DEMO 04" }
]);

export function createNode(type, id) {
  const definition = NODE_DEFINITIONS[type];
  if (!definition || definition.group === "source") throw new Error(`Cannot create node type: ${type}`);
  const params = Object.fromEntries(Object.entries(definition.parameters).map(([key, spec]) => [key, spec.default]));
  return { id: id || globalThis.crypto.randomUUID(), type, params };
}

export function createDefaultDraft() {
  return {
    local_draft_version: 1,
    source: { id: "osc-main", type: "oscillator", params: { frequency_hz: 220, waveform: "sine" } },
    parallel: true,
    chain_a: [],
    chain_b: [],
    merge: { enabled: true },
    post_merge: [createNode("master", "master-main")],
    mappings: []
  };
}

function copyDraft(draft) {
  return {
    ...draft,
    source: { ...draft.source, params: { ...draft.source.params } },
    chain_a: draft.chain_a.map((node) => ({ ...node, params: { ...node.params } })),
    chain_b: draft.chain_b.map((node) => ({ ...node, params: { ...node.params } })),
    post_merge: draft.post_merge.map((node) => ({ ...node, params: { ...node.params } })),
    merge: { ...draft.merge },
    mappings: draft.mappings.map((mapping) => ({ ...mapping }))
  };
}

export function addNode(draft, type, destination, id) {
  const definition = NODE_DEFINITIONS[type];
  if (!definition || definition.group === "source") throw new Error(`Cannot add node type: ${type}`);
  const expectedGroup = destination === "post_merge" ? "post_merge" : ["chain_a", "chain_b"].includes(destination) ? "branch" : null;
  if (definition.group !== expectedGroup) throw new Error(`${definition.type} cannot be placed in ${destination}`);
  if (type === "master" && draft.post_merge.some((node) => node.type === "master")) return draft;
  const next = copyDraft(draft);
  next[destination].push(createNode(type, id));
  return next;
}

export function moveNode(draft, nodeId, destination, index) {
  const allowedGroups = ["chain_a", "chain_b", "post_merge"];
  if (!allowedGroups.includes(destination)) throw new Error(`Unknown destination: ${destination}`);
  const next = copyDraft(draft);
  let moving;
  for (const group of allowedGroups) {
    const foundAt = next[group].findIndex((node) => node.id === nodeId);
    if (foundAt !== -1) moving = next[group].splice(foundAt, 1)[0];
  }
  if (!moving) throw new Error(`Node not found: ${nodeId}`);
  const definition = NODE_DEFINITIONS[moving.type];
  const expectedGroup = destination === "post_merge" ? "post_merge" : "branch";
  if (definition.group !== expectedGroup) throw new Error(`${definition.type} cannot be placed in ${destination}`);
  const insertAt = Math.max(0, Math.min(Number.isInteger(index) ? index : next[destination].length, next[destination].length));
  next[destination].splice(insertAt, 0, moving);
  return next;
}

export function removeNode(draft, nodeId) {
  const next = copyDraft(draft);
  for (const group of ["chain_a", "chain_b", "post_merge"]) {
    next[group] = next[group].filter((node) => node.id !== nodeId);
  }
  next.mappings = next.mappings.filter((mapping) => mapping.node_id !== nodeId);
  return next;
}

export function setParameter(draft, nodeId, parameterId, value) {
  const next = copyDraft(draft);
  const node = [next.source, ...next.chain_a, ...next.chain_b, ...next.post_merge].find((item) => item.id === nodeId);
  if (!node) throw new Error(`Node not found: ${nodeId}`);
  const spec = NODE_DEFINITIONS[node.type].parameters[parameterId];
  if (!spec) throw new Error(`Parameter not found: ${parameterId}`);
  node.params[parameterId] = spec.kind === "number"
    ? Math.max(spec.min, Math.min(spec.max, Number(value)))
    : (spec.options.includes(value) ? value : spec.default);
  return next;
}

export function createOfflineMapping(draft, controlId, nodeId, parameterId) {
  const node = [draft.source, ...draft.chain_a, ...draft.chain_b, ...draft.post_merge].find((item) => item.id === nodeId);
  if (!node) throw new Error(`Node not found: ${nodeId}`);
  const spec = NODE_DEFINITIONS[node.type].parameters[parameterId];
  if (!spec || spec.kind !== "number") throw new Error("Only continuous numeric parameters can be mapped.");
  const mapping = {
    control_id: controlId,
    node_id: nodeId,
    parameter_id: parameterId,
    input_min: 0,
    input_max: 1,
    output_min: spec.min,
    output_max: spec.max,
    curve: parameterId === "frequency_hz" ? "log" : "linear",
    invert: false,
    local_only: true
  };
  const next = copyDraft(draft);
  next.mappings = next.mappings.filter((entry) => entry.control_id !== controlId
    && !(entry.node_id === nodeId && entry.parameter_id === parameterId));
  next.mappings.push(mapping);
  return next;
}

export function removeMapping(draft, controlId) {
  const next = copyDraft(draft);
  next.mappings = next.mappings.filter((mapping) => mapping.control_id !== controlId);
  return next;
}

export function validateLocalDraft(draft) {
  const errors = [];
  const allNodes = [draft.source, ...draft.chain_a, ...draft.chain_b, ...draft.post_merge];
  const ids = allNodes.map((node) => node.id);
  if (new Set(ids).size !== ids.length) errors.push("Node IDs must be unique.");
  if (draft.source?.type !== "oscillator") errors.push("The graph needs one OSC source.");
  if (!draft.merge?.enabled || !draft.parallel) errors.push("Both parallel chains must feed the merge.");
  if (draft.post_merge.filter((node) => node.type === "master").length !== 1) errors.push("Keep exactly one Master Volume after Merge.");
  for (const [parameterId, spec] of Object.entries(NODE_DEFINITIONS.oscillator.parameters)) {
    const value = draft.source?.params?.[parameterId];
    if (spec.kind === "number" && (!Number.isFinite(value) || value < spec.min || value > spec.max)) errors.push(`OSC ${spec.label} is outside its local range.`);
    if (spec.kind === "choice" && !spec.options.includes(value)) errors.push(`OSC ${spec.label} is invalid.`);
  }
  for (const [group, nodes] of [["chain_a", draft.chain_a], ["chain_b", draft.chain_b], ["post_merge", draft.post_merge]]) {
    for (const node of nodes) {
      const definition = NODE_DEFINITIONS[node.type];
      if (!definition || definition.group !== group.replace("chain_a", "branch").replace("chain_b", "branch")) {
        errors.push(`${node.type} is placed in the wrong chain.`);
      }
      for (const [parameterId, spec] of Object.entries(definition?.parameters || {})) {
        const value = node.params?.[parameterId];
        if (spec.kind === "number" && (!Number.isFinite(value) || value < spec.min || value > spec.max)) {
          errors.push(`${definition.type} ${spec.label} is outside its local range.`);
        }
        if (spec.kind === "choice" && !spec.options.includes(value)) errors.push(`${definition.type} ${spec.label} is invalid.`);
      }
    }
  }
  const mappedControls = new Set();
  const mappedParams = new Set();
  for (const mapping of draft.mappings) {
    const node = allNodes.find((item) => item.id === mapping.node_id);
    const spec = node && NODE_DEFINITIONS[node.type]?.parameters[mapping.parameter_id];
    const key = `${mapping.node_id}:${mapping.parameter_id}`;
    if (mappedControls.has(mapping.control_id) || mappedParams.has(key)) errors.push("Mappings must be one control to one parameter.");
    mappedControls.add(mapping.control_id);
    mappedParams.add(key);
    if (!spec || spec.kind !== "number") errors.push("A mapping refers to a missing or non-continuous parameter.");
    if (mapping.local_only !== true) errors.push("Prototype demo mappings must remain local-only.");
    if (!Number.isFinite(mapping.input_min) || !Number.isFinite(mapping.input_max)
      || !Number.isFinite(mapping.output_min) || !Number.isFinite(mapping.output_max)
      || mapping.input_min >= mapping.input_max || mapping.output_min >= mapping.output_max
      || !["linear", "log"].includes(mapping.curve) || typeof mapping.invert !== "boolean") errors.push("A mapping has invalid local range or curve settings.");
  }
  return { valid: errors.length === 0, errors };
}

function serializeNode(node) {
  return { node_id: node.id, type: NODE_DEFINITIONS[node.type].type, params: { ...node.params } };
}

export function createLocalConfigDraft(draft) {
  return {
    schema_version: null,
    draft_status: "LOCAL_ONLY_SCHEMA_PENDING",
    sample_rate_hz: 48000,
    source: serializeNode(draft.source),
    parallel: true,
    chain_a: draft.chain_a.map(serializeNode),
    chain_b: draft.chain_b.map(serializeNode),
    merge: { enabled: true },
    post_merge: draft.post_merge.map(serializeNode),
    mappings: draft.mappings.map((mapping) => ({ ...mapping }))
  };
}
