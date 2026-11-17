import { HARDWARE_SCHEMA, NODE_DEFINITIONS, getParameterDefinition, resolveParameterId } from "./module-catalog.mjs";

function serializeNode(node) {
  const definition = HARDWARE_SCHEMA.nodes[node.type];
  const module = NODE_DEFINITIONS[node.type];
  const protocolKeys = Object.fromEntries(Object.entries(module?.parameters || {}).map(([id, parameter]) => [id, parameter.protocolParameterKey]));
  return {
    id: node.id,
    module_id: definition?.moduleId || `unresolved:${node.type}`,
    implementation_id: module?.catalog?.implementationId || definition?.implementationId || null,
    implementation_status: module?.runtimeStatus || definition?.runtimeStatus || "unresolved",
    parameters: { ...node.params },
    protocol_parameter_keys: protocolKeys,
    ports: structuredClone(module?.ports || definition?.ports || { inputs: [], outputs: [] }),
    ...(module?.catalog ? { catalog: structuredClone(module.catalog) } : {}),
    ...(node.legacy_parameters ? { legacy_parameters: { ...node.legacy_parameters } } : {}),
    ...(node.legacy_id ? { legacy_id: node.legacy_id } : {})
  };
}

function makePathConnections(sourceId, splitId, mergeId, nodes, branch) {
  const sourcePort = branch === "post_merge" ? "mono" : branch;
  const fromStart = branch === "chain_a" ? { node_id: splitId, port_id: "a" } : branch === "chain_b" ? { node_id: splitId, port_id: "b" } : { node_id: mergeId, port_id: "out" };
  const toEnd = branch === "chain_a" ? { node_id: mergeId, port_id: "a" } : branch === "chain_b" ? { node_id: mergeId, port_id: "b" } : { node_id: "output-main", port_id: "in" };
  const connections = [];
  let previous = fromStart;
  for (const node of nodes) {
    connections.push({ type: "audio.mono", from: previous, to: { node_id: node.id, port_id: "in" } });
    previous = { node_id: node.id, port_id: "out" };
  }
  connections.push({ type: "audio.mono", from: previous, to: toEnd });
  if (branch === "pre_split") connections.splice(0, connections.length, { type: "audio.mono", from: { node_id: sourceId, port_id: "out" }, to: { node_id: splitId, port_id: "in" } });
  return connections.map((edge) => ({ ...edge, path: sourcePort }));
}

function serializeMapping(mapping, draft) {
  const node = [draft.source, ...draft.chain_a, ...draft.chain_b, ...draft.post_merge].find((item) => item.id === mapping.node_id);
  const spec = node && getParameterDefinition(node.type, mapping.parameter_id);
  if (!node || !spec) return null;
  return {
    mapping_version: 2,
    mapping_id: `control.${mapping.control_id}-to-${mapping.node_id}.${spec.protocolParameterKey}.v2`,
    control_id: mapping.control_id,
    target: {
      module_id: NODE_DEFINITIONS[node.type].moduleId,
      implementation_id: NODE_DEFINITIONS[node.type].catalog?.implementationId || NODE_DEFINITIONS[node.type].implementationId,
      module_version: NODE_DEFINITIONS[node.type].catalog?.moduleVersion || NODE_DEFINITIONS[node.type].moduleVersion,
      node_id: node.id,
      parameter_id: spec.parameterId,
      protocol_parameter_key: spec.protocolParameterKey
    },
    input: { min: mapping.input_min, max: mapping.input_max },
    output: { min: mapping.output_min, max: mapping.output_max },
    curve: mapping.curve,
    invert: mapping.invert,
    clockwise_direction: "UNVERIFIED",
    hardware_graph_v1_target: { node_id: node.id, parameter_id: spec.protocolParameterKey },
    notes: "Stable Catalog parameter identity is retained here; the Graph v1 projection uses the short protocol key."
  };
}

export function createWebPatch(draft, { title = "Untitled Patch" } = {}) {
  const nodes = [
    { id: "osc-main", module_id: "structural.source", implementation_id: null, implementation_status: "schema-defined", parameters: {}, ports: { inputs: [], outputs: [{ id: "out", type: "audio.mono" }] } },
    { id: "split-main", module_id: "structural.parallel-split", implementation_id: null, implementation_status: "schema-defined", parameters: {}, ports: { inputs: [{ id: "in", type: "audio.mono" }], outputs: [{ id: "a", type: "audio.mono" }, { id: "b", type: "audio.mono" }] } },
    ...[...draft.chain_a, ...draft.chain_b, ...draft.post_merge].map(serializeNode),
    { id: "merge-main", module_id: "structural.merge-average", implementation_id: null, implementation_status: "schema-defined", parameters: {}, ports: { inputs: [{ id: "a", type: "audio.mono" }, { id: "b", type: "audio.mono" }], outputs: [{ id: "out", type: "audio.mono" }] } },
    { id: "output-main", module_id: "structural.output-stereo-copy", implementation_id: null, implementation_status: "schema-defined", parameters: {}, ports: { inputs: [{ id: "in", type: "audio.mono" }], outputs: [{ id: "left", type: "audio" }, { id: "right", type: "audio" }] } }
  ];
  const connections = [
    ...makePathConnections(draft.source.id, "split-main", "merge-main", [], "pre_split"),
    ...makePathConnections(draft.source.id, "split-main", "merge-main", draft.chain_a, "chain_a"),
    ...makePathConnections(draft.source.id, "split-main", "merge-main", draft.chain_b, "chain_b"),
    ...makePathConnections(draft.source.id, "split-main", "merge-main", draft.post_merge, "post_merge")
  ];
  nodes[0] = serializeNode(draft.source);
  const serializedMappings = (draft.mappings || []).map((mapping) => serializeMapping(mapping, draft));
  const supportedMappings = serializedMappings.filter(Boolean);
  const unsupportedMappings = (draft.mappings || []).filter((_mapping, index) => !serializedMappings[index]);
  return {
    format: "goho.web-patch",
    format_version: 2,
    catalog_version: 2,
    graph_schema_version: 1,
    title,
    schema_reference: "GOHO Web Patch v2 with stable Catalog v2 parameter IDs; hardware projection remains GOHO Graph Config v1",
    runtime_status: "Local graph editor with official GOHO WASM/ABI runtime; hardware projection uses Graph Schema v1.",
    topology: { source_id: draft.source.id, split_id: "split-main", chain_a: draft.chain_a.map((n) => n.id), chain_b: draft.chain_b.map((n) => n.id), merge_id: "merge-main", post_merge: draft.post_merge.map((n) => n.id), output_id: "output-main" },
    nodes,
    connections,
    hardware_mappings: supportedMappings,
    legacy_data: {
      mappings: [...structuredClone(draft.legacy_mappings || []), ...structuredClone(unsupportedMappings)],
      warnings: [
        ...(draft.migrationWarnings || []),
        ...(unsupportedMappings.length ? ["Unsupported mappings were preserved as legacy data during export."] : [])
      ]
    },
    editor_state: { local_draft_version: 3, parallel: true, merge: "average" }
  };
}

export function parseWebPatch(value) {
  const patch = typeof value === "string" ? JSON.parse(value) : value;
  if (!patch || patch.format !== "goho.web-patch" || ![1, 2].includes(patch.format_version) || !Array.isArray(patch.nodes) || !Array.isArray(patch.connections)) {
    throw new Error("This file is not a supported GOHO Web Patch v1 or v2.");
  }
  if (patch.format_version === 2 && (patch.catalog_version !== 2 || patch.graph_schema_version !== 1)) throw new Error("Web Patch v2 must declare Catalog v2 and Graph Schema v1.");
  const nodeById = new Map(patch.nodes.map((node) => [node.id, node]));
  if (nodeById.size !== patch.nodes.length || patch.nodes.some((node) => typeof node.id !== "string" || !node.id)) throw new Error("Web Patch node IDs must be non-empty and unique.");
  for (const edge of patch.connections) {
    if (!edge.type || !edge.from?.node_id || !edge.from?.port_id || !edge.to?.node_id || !edge.to?.port_id) throw new Error("Web Patch contains an invalid typed connection.");
    const from = nodeById.get(edge.from.node_id)?.ports?.outputs?.find((port) => port.id === edge.from.port_id);
    const to = nodeById.get(edge.to.node_id)?.ports?.inputs?.find((port) => port.id === edge.to.port_id);
    if (!from || !to || from.type !== edge.type || to.type !== edge.type) throw new Error("Web Patch connection port types do not match.");
  }
  return patch;
}

function restoreNode(node, moduleToType, warnings) {
  const type = moduleToType.get(node.module_id);
  if (!type) throw new Error(`Web Patch node '${node.id}' references unknown module '${node.module_id}'.`);
  const params = {};
  const legacy = { ...(node.legacy_parameters || {}) };
  for (const [incomingId, value] of Object.entries(node.parameters || {})) {
    const stableId = resolveParameterId(type, incomingId);
    if (!stableId) {
      legacy[incomingId] = value;
      warnings.push(`Unsupported parameter '${incomingId}' on node '${node.id}' was preserved as legacy data.`);
      continue;
    }
    const expectedProtocolKey = getParameterDefinition(type, stableId).protocolParameterKey;
    const declaredProtocolKey = node.protocol_parameter_keys?.[incomingId];
    if (declaredProtocolKey && declaredProtocolKey !== expectedProtocolKey) {
      legacy[incomingId] = value;
      warnings.push(`Parameter key mismatch for '${incomingId}' on node '${node.id}'; its value was preserved as legacy data.`);
      continue;
    }
    params[stableId] = value;
  }
  return { id: node.id, type, params, ...(Object.keys(legacy).length ? { legacy_parameters: legacy } : {}), ...(node.legacy_id ? { legacy_id: node.legacy_id } : {}) };
}

function restoreMapping(mapping, nodeById) {
  if (mapping?.mapping_version === 2 && mapping.target && mapping.input && mapping.output) {
    const node = nodeById.get(mapping.target.node_id);
    const spec = node && getParameterDefinition(node.type, mapping.target.parameter_id);
    if (!spec || spec.protocolParameterKey !== mapping.target.protocol_parameter_key
      || mapping.hardware_graph_v1_target?.parameter_id !== spec.protocolParameterKey
      || mapping.hardware_graph_v1_target?.node_id !== mapping.target.node_id) return null;
    return {
      control_id: mapping.control_id,
      node_id: mapping.target.node_id,
      parameter_id: spec.parameterId,
      input_min: mapping.input.min,
      input_max: mapping.input.max,
      output_min: mapping.output.min,
      output_max: mapping.output.max,
      curve: mapping.curve,
      invert: mapping.invert
    };
  }
  // v1 Web Patches stored protocol short keys in the flattened mapping object.
  return mapping && typeof mapping === "object" ? { ...mapping } : null;
}

export function restoreDraftFromWebPatch(patch) {
  const parsed = parseWebPatch(patch);
  const moduleToType = new Map(Object.entries(HARDWARE_SCHEMA.nodes).map(([type, definition]) => [definition.moduleId, type]));
  const warnings = Array.isArray(parsed.legacy_data?.warnings) ? [...parsed.legacy_data.warnings] : [];
  const byId = new Map(parsed.nodes.map((node) => [node.id, node]));
  const restored = new Map();
  const restoreById = (id) => {
    if (restored.has(id)) return restored.get(id);
    const raw = byId.get(id);
    if (!raw) throw new Error(`Web Patch is missing node '${id}'.`);
    const node = restoreNode(raw, moduleToType, warnings);
    restored.set(id, node);
    return node;
  };
  const topology = parsed.topology;
  if (!topology?.source_id || !topology?.split_id || !topology?.merge_id || !topology?.output_id || !Array.isArray(topology.chain_a) || !Array.isArray(topology.chain_b) || !Array.isArray(topology.post_merge)) {
    throw new Error("Web Patch topology is incomplete.");
  }
  const source = restoreById(topology.source_id);
  if (source.type !== "oscillator") throw new Error("Web Patch source must be OSC.");
  const nodesById = new Map();
  for (const nodeId of [topology.source_id, ...topology.chain_a, ...topology.chain_b, ...topology.post_merge]) nodesById.set(nodeId, restoreById(nodeId));
  const activeMappings = [];
  const legacyMappings = Array.isArray(parsed.legacy_data?.mappings) ? structuredClone(parsed.legacy_data.mappings) : [];
  for (const rawMapping of parsed.hardware_mappings || []) {
    const mapping = restoreMapping(rawMapping, nodesById);
    if (mapping) activeMappings.push(mapping);
    else {
      legacyMappings.push(structuredClone(rawMapping));
      warnings.push("A mapping with an unknown parameter identity or invalid Graph v1 projection was preserved as legacy data.");
    }
  }
  return {
    local_draft_version: parsed.format_version === 2 ? 3 : 2,
    source,
    parallel: true,
    chain_a: topology.chain_a.map((id) => nodesById.get(id)),
    chain_b: topology.chain_b.map((id) => nodesById.get(id)),
    merge: { enabled: true, mode: "average" },
    post_merge: topology.post_merge.map((id) => nodesById.get(id)),
    mappings: activeMappings,
    legacy_mappings: legacyMappings,
    migrationWarnings: warnings
  };
}
