import { NODE_DEFINITIONS, getParameterDefinition, resolveParameterId } from "./module-catalog.mjs";

export { NODE_DEFINITIONS };

function newNodeId(type) {
  const suffix = globalThis.crypto?.randomUUID?.().replaceAll("-", "").slice(0, 8)
    || Math.random().toString(16).slice(2, 10).padEnd(8, "0");
  return `${type}-${suffix}`;
}

function defaultParameters(type) {
  return Object.fromEntries(Object.entries(NODE_DEFINITIONS[type]?.parameters || {}).map(([id, spec]) => [id, spec.editorDefault]));
}

export function createNode(type, id) {
  const definition = NODE_DEFINITIONS[type];
  if (!definition || definition.group === "source") throw new Error(`Cannot create node type: ${type}`);
  return { id: id || newNodeId(type), type, params: defaultParameters(type) };
}

export function createDefaultDraft() {
  return {
    local_draft_version: 3,
    source: { id: "osc-main", type: "oscillator", params: defaultParameters("oscillator") },
    parallel: true,
    chain_a: [],
    chain_b: [],
    merge: { enabled: true, mode: "average" },
    post_merge: [createNode("master", "master-main")],
    mappings: [],
    migrationWarnings: []
  };
}

function copyNode(node = {}) {
  return {
    ...node,
    params: { ...(node.params || {}) },
    ...(node.legacy_parameters ? { legacy_parameters: { ...node.legacy_parameters } } : {})
  };
}

function copyDraft(draft) {
  return {
    ...draft,
    source: copyNode(draft.source),
    chain_a: (draft.chain_a || []).map(copyNode),
    chain_b: (draft.chain_b || []).map(copyNode),
    post_merge: (draft.post_merge || []).map(copyNode),
    merge: { ...(draft.merge || { enabled: true, mode: "average" }) },
    mappings: (draft.mappings || []).map((mapping) => ({ ...mapping })),
    migrationWarnings: [...(draft.migrationWarnings || [])]
  };
}

function preserveUnknownParameters(node, draft) {
  const definition = NODE_DEFINITIONS[node.type];
  if (!definition) {
    if (Object.keys(node.params).length) draft.migrationWarnings.push(`Parameters for unknown node type '${node.type}' were preserved; this node is not deployable until its module is available.`);
    node.legacy_parameters = { ...(node.legacy_parameters || {}), ...node.params };
    node.params = {};
    return;
  }
  const migrated = {};
  const legacy = { ...(node.legacy_parameters || {}) };
  for (const [oldKey, value] of Object.entries(node.params)) {
    const stableId = resolveParameterId(node.type, oldKey);
    if (!stableId) {
      legacy[oldKey] = value;
      draft.migrationWarnings.push(`Unsupported parameter '${oldKey}' on ${node.type} was preserved as legacy data; review before deployment.`);
      continue;
    }
    if (Object.hasOwn(migrated, stableId) && !Object.is(migrated[stableId], value)) {
      legacy[oldKey] = value;
      draft.migrationWarnings.push(`Conflicting values for '${stableId}' were preserved as legacy data; review before deployment.`);
      continue;
    }
    migrated[stableId] = value;
  }
  for (const [parameterId, spec] of Object.entries(definition.parameters)) {
    if (!Object.hasOwn(migrated, parameterId)) migrated[parameterId] = spec.editorDefault;
  }
  node.params = migrated;
  if (Object.keys(legacy).length) node.legacy_parameters = legacy;
}

export function migrateDraft(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return createDefaultDraft();
  if (value.local_draft_version === 3) return value;
  const draft = copyDraft({
    ...value,
    local_draft_version: 3,
    source: value.source || createDefaultDraft().source,
    chain_a: value.chain_a || [],
    chain_b: value.chain_b || [],
    post_merge: value.post_merge?.length ? value.post_merge : createDefaultDraft().post_merge,
    mappings: value.mappings || [],
    migrationWarnings: [...(value.migrationWarnings || [])]
  });
  const idMap = new Map();
  const all = [draft.source, ...draft.chain_a, ...draft.chain_b, ...draft.post_merge];
  let nextIndex = 0;
  for (const node of all) {
    const original = node.id;
    if (typeof original !== "string" || !/^[A-Za-z0-9._-]{1,23}$/.test(original)) {
      node.legacy_id = original ?? "";
      node.id = `node-${++nextIndex}`;
    }
    if (original) idMap.set(original, node.id);
    if (node.type === "reverb" && Object.hasOwn(node.params, "decay_s") && !Object.hasOwn(node.params, "decay")
      && !Object.hasOwn(node.params, "goho.enhanced.reverb.goho.decay")) {
      node.legacy_parameters = { ...(node.legacy_parameters || {}), decay_s: node.params.decay_s };
      delete node.params.decay_s;
      draft.migrationWarnings.push(`Legacy Reverb decay (${node.legacy_parameters.decay_s} s) was preserved as old data; Schema v1 uses normalized decay 0–1. Review this Reverb before hardware deployment.`);
    }
    preserveUnknownParameters(node, draft);
  }
  const activeMappings = [];
  for (const mapping of draft.mappings) {
    if (idMap.has(mapping.node_id)) mapping.node_id = idMap.get(mapping.node_id);
    if (String(mapping.control_id || "").startsWith("offline-demo-")) {
      draft.legacy_mappings = [...(draft.legacy_mappings || []), { ...mapping }];
      draft.migrationWarnings.push("Prototype DEMO control mappings were preserved as legacy data. Reassign them to a real GOHO control before deployment.");
      continue;
    }
    const node = all.find((item) => item.id === mapping.node_id);
    const stableId = node && resolveParameterId(node.type, mapping.parameter_id);
    if (!stableId) {
      draft.legacy_mappings = [...(draft.legacy_mappings || []), { ...mapping }];
      draft.migrationWarnings.push(`Unsupported mapping target '${mapping.node_id}:${mapping.parameter_id}' was preserved as legacy data.`);
      continue;
    }
    activeMappings.push({ ...mapping, parameter_id: stableId });
  }
  draft.mappings = activeMappings;
  return draft;
}

export function addNode(draft, type, destination, id) {
  const definition = NODE_DEFINITIONS[type];
  if (!definition || definition.group === "source") throw new Error(`Cannot create node type: ${type}`);
  const validDestination = definition.group === "post_merge" ? destination === "post_merge"
    : definition.group === "effect" ? ["chain_a", "chain_b", "post_merge"].includes(destination) : false;
  if (!validDestination) throw new Error(`${definition.type} cannot be placed in ${destination}`);
  if (type === "master" && draft.post_merge.some((node) => node.type === "master")) return draft;
  const next = copyDraft(draft);
  const created = createNode(type, id);
  if (destination === "post_merge" && type !== "master") {
    const masterIndex = next.post_merge.findIndex((node) => node.type === "master");
    next.post_merge.splice(masterIndex < 0 ? next.post_merge.length : masterIndex, 0, created);
  } else next[destination].push(created);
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
  const movingGroup = NODE_DEFINITIONS[moving.type].group;
  if (movingGroup === "post_merge" ? destination !== "post_merge" : movingGroup !== "effect") throw new Error(`${NODE_DEFINITIONS[moving.type].type} cannot be placed in ${destination}`);
  const insertAt = Math.max(0, Math.min(Number.isInteger(index) ? index : next[destination].length, next[destination].length));
  next[destination].splice(insertAt, 0, moving);
  return next;
}

export function removeNode(draft, nodeId) {
  const next = copyDraft(draft);
  for (const group of ["chain_a", "chain_b", "post_merge"]) next[group] = next[group].filter((node) => node.id !== nodeId);
  next.mappings = next.mappings.filter((mapping) => mapping.node_id !== nodeId);
  return next;
}

export function setParameter(draft, nodeId, parameterIdOrProtocolKey, value) {
  const next = copyDraft(draft);
  const node = [next.source, ...next.chain_a, ...next.chain_b, ...next.post_merge].find((item) => item.id === nodeId);
  if (!node) throw new Error(`Node not found: ${nodeId}`);
  const parameterId = resolveParameterId(node.type, parameterIdOrProtocolKey);
  const spec = getParameterDefinition(node.type, parameterIdOrProtocolKey);
  if (!spec || !parameterId) throw new Error(`Parameter not found: ${parameterIdOrProtocolKey}`);
  node.params[parameterId] = spec.kind === "number"
    ? Math.max(spec.min, Math.min(spec.max, Number(value)))
    : (spec.options.includes(value) ? value : spec.editorDefault);
  return next;
}

export function createHardwareMapping(draft, controlId, nodeId, parameterIdOrProtocolKey) {
  const node = [draft.source, ...draft.chain_a, ...draft.chain_b, ...draft.post_merge].find((item) => item.id === nodeId);
  if (!node) throw new Error(`Node not found: ${nodeId}`);
  const parameterId = resolveParameterId(node.type, parameterIdOrProtocolKey);
  const spec = getParameterDefinition(node.type, parameterIdOrProtocolKey);
  if (!spec || spec.kind !== "number") throw new Error("Only continuous parameters can be mapped to a hardware control.");
  const mapping = {
    control_id: controlId,
    node_id: nodeId,
    parameter_id: parameterId,
    input_min: 0,
    input_max: 1,
    output_min: spec.min,
    output_max: spec.max,
    curve: spec.curve,
    invert: false
  };
  const next = copyDraft(draft);
  next.mappings = next.mappings.filter((entry) => entry.control_id !== controlId && !(entry.node_id === nodeId && entry.parameter_id === parameterId));
  next.mappings.push(mapping);
  return next;
}

export function updateMapping(draft, controlId, updates) {
  const next = copyDraft(draft);
  const mapping = next.mappings.find((entry) => entry.control_id === controlId);
  if (!mapping) throw new Error(`Mapping not found for ${controlId}`);
  Object.assign(mapping, updates);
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
  if (ids.some((id) => typeof id !== "string" || id.length === 0)) errors.push("Every Web Patch node must have a non-empty ID.");
  if (new Set(ids).size !== ids.length) errors.push("Node IDs must be unique.");
  if (draft.source?.type !== "oscillator") errors.push("The graph needs one OSC source.");
  if (!draft.merge?.enabled || !draft.parallel) errors.push("Both parallel chains must feed the merge.");
  if (draft.merge?.mode !== "average") errors.push("GOHO Graph Schema v1 requires average merge.");
  if (draft.post_merge.filter((node) => node.type === "master").length !== 1 || draft.post_merge.at(-1)?.type !== "master") errors.push("Keep exactly one Master Volume as the final node after Merge.");
  if (draft.migrationWarnings?.length) errors.push("Review preserved legacy draft data before validating this patch.");
  for (const node of allNodes) {
    const definition = NODE_DEFINITIONS[node?.type];
    if (!definition) { errors.push(`Unknown graph node type '${node?.type}'.`); continue; }
    const supported = new Set(Object.keys(definition.parameters));
    for (const parameterId of Object.keys(node.params || {})) {
      if (!supported.has(parameterId)) errors.push(`${definition.type} has unsupported parameter '${parameterId}'.`);
    }
    for (const [parameterId, spec] of Object.entries(definition.parameters)) {
      const value = node.params?.[parameterId];
      if (spec.kind === "number" && (!Number.isFinite(value) || value < spec.min || value > spec.max)) errors.push(`${definition.type} ${spec.label} is outside its range.`);
      if (spec.kind === "choice" && !spec.options.includes(value)) errors.push(`${definition.type} ${spec.label} is unsupported.`);
    }
  }
  for (const node of [...draft.chain_a, ...draft.chain_b]) {
    if (NODE_DEFINITIONS[node.type]?.group !== "effect") errors.push(`${node.type} cannot be placed in a parallel effect chain.`);
  }
  if (draft.post_merge.slice(0, -1).some((node) => !["filter", "reverb"].includes(node.type))) errors.push("Only Filter and Reverb can appear before the final Master Volume.");
  const controlIds = new Set();
  const targets = new Set();
  for (const mapping of draft.mappings || []) {
    const control = mapping.control_id;
    const target = `${mapping.node_id}:${mapping.parameter_id}`;
    if (!/^pot\.[a-z0-9]+$/.test(control || "")) errors.push(`'${control}' is not a GOHO registered potentiometer ID.`);
    if (controlIds.has(control) || targets.has(target)) errors.push("Hardware mappings must be one-to-one.");
    controlIds.add(control); targets.add(target);
    const node = allNodes.find((item) => item.id === mapping.node_id);
    if (!node || NODE_DEFINITIONS[node.type]?.parameters[mapping.parameter_id]?.kind !== "number") errors.push(`Mapping target '${target}' is not a continuous graph parameter.`);
    if (!Number.isFinite(mapping.input_min) || !Number.isFinite(mapping.input_max) || mapping.input_min < 0 || mapping.input_max > 1 || mapping.input_min >= mapping.input_max) errors.push(`Mapping '${control}' has an invalid normalized input range.`);
    if (!Number.isFinite(mapping.output_min) || !Number.isFinite(mapping.output_max) || mapping.output_min >= mapping.output_max) errors.push(`Mapping '${control}' has an invalid output range.`);
    if (!["linear", "log"].includes(mapping.curve) || (mapping.curve === "log" && (mapping.output_min <= 0 || mapping.output_max <= 0))) errors.push(`Mapping '${control}' has an invalid curve.`);
    if (typeof mapping.invert !== "boolean") errors.push(`Mapping '${control}' has no explicit invert setting.`);
  }
  return { valid: errors.length === 0, errors };
}
