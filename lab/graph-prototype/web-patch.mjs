import { HARDWARE_SCHEMA, NODE_DEFINITIONS } from "./module-catalog.mjs";

function serializeNode(node) {
  const definition = HARDWARE_SCHEMA.nodes[node.type];
  const module = NODE_DEFINITIONS[node.type];
  return {
    id: node.id,
    module_id: definition?.moduleId || `unresolved:${node.type}`,
    implementation_id: module?.catalog?.implementationId || definition?.implementationId || null,
    implementation_status: module?.runtimeStatus || definition?.runtimeStatus || "unresolved",
    parameters: { ...node.params },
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
  const oscillator = serializeNode(draft.source);
  nodes[0] = oscillator;
  return {
    format: "goho.web-patch",
    format_version: 1,
    title,
    schema_reference: "GOHO Web Patch v1; hardware projection is GOHO Graph Config v1",
    runtime_status: "GOHO WASM/ABI handoff required; this patch is editable but not playable yet.",
    topology: { source_id: draft.source.id, split_id: "split-main", chain_a: draft.chain_a.map((n) => n.id), chain_b: draft.chain_b.map((n) => n.id), merge_id: "merge-main", post_merge: draft.post_merge.map((n) => n.id), output_id: "output-main" },
    nodes,
    connections,
    hardware_mappings: (draft.mappings || []).map((mapping) => ({ ...mapping })),
    legacy_data: {
      mappings: structuredClone(draft.legacy_mappings || []),
      warnings: [...(draft.migrationWarnings || [])]
    },
    editor_state: { local_draft_version: 2, parallel: true, merge: "average" }
  };
}

export function parseWebPatch(value) {
  const patch = typeof value === "string" ? JSON.parse(value) : value;
  if (!patch || patch.format !== "goho.web-patch" || patch.format_version !== 1 || !Array.isArray(patch.nodes) || !Array.isArray(patch.connections)) {
    throw new Error("This file is not a supported GOHO Web Patch v1.");
  }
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

export function restoreDraftFromWebPatch(patch) {
  const parsed = parseWebPatch(patch);
  const moduleToType = new Map(Object.entries(HARDWARE_SCHEMA.nodes).map(([type, definition]) => [definition.moduleId, type]));
  const byId = new Map(parsed.nodes.map((node) => [node.id, node]));
  const restoreNode = (id) => {
    const node = byId.get(id);
    if (!node) throw new Error(`Web Patch is missing node '${id}'.`);
    const type = moduleToType.get(node.module_id);
    if (!type) throw new Error(`Web Patch node '${id}' references unknown module '${node.module_id}'.`);
    return { id: node.id, type, params: { ...node.parameters }, ...(node.legacy_parameters ? { legacy_parameters: { ...node.legacy_parameters } } : {}), ...(node.legacy_id ? { legacy_id: node.legacy_id } : {}) };
  };
  const topology = parsed.topology;
  if (!topology?.source_id || !topology?.split_id || !topology?.merge_id || !topology?.output_id || !Array.isArray(topology.chain_a) || !Array.isArray(topology.chain_b) || !Array.isArray(topology.post_merge)) {
    throw new Error("Web Patch topology is incomplete.");
  }
  const source = restoreNode(topology.source_id);
  if (source.type !== "oscillator") throw new Error("Web Patch source must be OSC.");
  return {
    local_draft_version: 2,
    source,
    parallel: true,
    chain_a: topology.chain_a.map(restoreNode),
    chain_b: topology.chain_b.map(restoreNode),
    merge: { enabled: true, mode: "average" },
    post_merge: topology.post_merge.map(restoreNode),
    mappings: Array.isArray(parsed.hardware_mappings) ? parsed.hardware_mappings.map((mapping) => ({ ...mapping })) : [],
    legacy_mappings: Array.isArray(parsed.legacy_data?.mappings) ? structuredClone(parsed.legacy_data.mappings) : [],
    migrationWarnings: Array.isArray(parsed.legacy_data?.warnings) ? [...parsed.legacy_data.warnings] : []
  };
}
