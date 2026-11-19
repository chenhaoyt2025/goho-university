import { CUSTOM_UNIT_DEFINITIONS, createDefaultCustomDefinition } from "./rack-model.mjs";
import { NODE_DEFINITIONS, migrateDraft } from "./graph-model.mjs";

const clone = (value) => structuredClone(value);

function readParameter(node, type, key, fallback) {
  const params = node?.params || {};
  for (const [id, spec] of Object.entries(NODE_DEFINITIONS[type]?.parameters || {})) {
    if ((spec.protocolParameterKey === key || id.endsWith(`.${key}`)) && Object.hasOwn(params, id)) return params[id];
  }
  return Object.hasOwn(params, key) ? params[key] : fallback;
}

function safeId(value, fallback) {
  const id = String(value || fallback).replace(/[^A-Za-z0-9._-]/g, "-").slice(0, 42);
  return id || fallback;
}

function makeNode(type, id, position, legacyNode = null) {
  const params = Object.fromEntries(Object.entries(CUSTOM_UNIT_DEFINITIONS[type].params)
    .map(([key, spec]) => [key, Array.isArray(spec) ? spec.at(-1) : spec[2]]));
  if (legacyNode) {
    const legacyType = legacyNode.type;
    const mapping = legacyType === "oscillator" ? ["frequency_hz", "waveform"]
      : legacyType === "filter" ? ["cutoff_hz", "resonance"]
        : legacyType === "reverb" ? ["mix", "decay"]
          : legacyType === "master" ? ["gain"] : [];
    for (const key of mapping) {
      const value = readParameter(legacyNode, legacyType, key, undefined);
      if (value !== undefined && Object.hasOwn(params, key)) params[key] = value;
    }
  }
  return {
    id,
    type,
    label: ({ "audio.input": "Audio IN", "audio.output": "Audio OUT", "oscillator.basic": "OSC", "filter.lowpass": "Filter", "reverb.goho": "Reverb", "gain.volume": "Gain", "mixer.average": "Mixer" })[type],
    position,
    params,
    ...(legacyNode ? { legacy_origin: { id: legacyNode.id, type: legacyNode.type, params: clone(legacyNode.params || {}), legacy_parameters: clone(legacyNode.legacy_parameters || {}) } } : {}),
  };
}

function edge(id, from, to) {
  return { id: `legacy-edge-${id}`, type: "audio.mono", from: { node_id: from.node_id, port_id: from.port_id }, to: { node_id: to.node_id, port_id: to.port_id } };
}

/** Convert an old fixed A/B Designer draft to one editable, general-purpose Custom Graph. */
export function customDefinitionFromLegacyDesigner(value, { sourceStorageKey = "legacy-designer" } = {}) {
  const draft = migrateDraft(value);
  const legacyNodes = [draft.source, ...draft.chain_a, ...draft.chain_b, ...draft.post_merge];
  const unsupported = legacyNodes.filter((node) => !["oscillator", "filter", "reverb", "master"].includes(node.type));
  if (unsupported.length) throw new Error(`Legacy Designer node type '${unsupported[0].type}' cannot be migrated without losing its DSP meaning.`);

  const base = createDefaultCustomDefinition();
  const libraryId = `goho.custom.legacy.${safeId(sourceStorageKey, "designer")}`;
  const positions = new Map();
  const nodes = [makeNode("audio.input", "audio-in", { x: 0, y: 40 })];
  const sourceId = safeId(`legacy-${draft.source.id}`, "legacy-osc");
  positions.set(draft.source.id, sourceId);
  nodes.push(makeNode("oscillator.basic", sourceId, { x: 12, y: 42 }, draft.source));

  const mapChain = (chain, lane, row) => chain.map((legacyNode, index) => {
    const type = legacyNode.type === "filter" ? "filter.lowpass" : legacyNode.type === "reverb" ? "reverb.goho" : "gain.volume";
    const id = safeId(`legacy-${lane}-${legacyNode.id}`, `legacy-${lane}-${index + 1}`);
    positions.set(legacyNode.id, id);
    const node = makeNode(type, id, { x: 38 + index * 16, y: row }, legacyNode);
    nodes.push(node);
    return node;
  });

  const chainA = mapChain(draft.chain_a || [], "a", 24);
  const chainB = mapChain(draft.chain_b || [], "b", 66);
  const postMerge = mapChain(draft.post_merge || [], "post", 45);
  const mixerId = "legacy-mixer";
  nodes.push(makeNode("mixer.average", mixerId, { x: 58, y: 45 }));
  const outputId = "audio-out";
  nodes.push(makeNode("audio.output", outputId, { x: 100, y: 45 }));

  const connections = [];
  let sequence = 1;
  const routeBranch = (chain, inputPort) => {
    let from = { node_id: sourceId, port_id: "out" };
    for (const node of chain) {
      connections.push(edge(sequence++, from, { node_id: node.id, port_id: "in" }));
      from = { node_id: node.id, port_id: "out" };
    }
    connections.push(edge(sequence++, from, { node_id: mixerId, port_id: inputPort }));
  };
  routeBranch(chainA, "in1");
  routeBranch(chainB, "in2");
  let from = { node_id: mixerId, port_id: "out" };
  for (const node of postMerge) {
    connections.push(edge(sequence++, from, { node_id: node.id, port_id: "in" }));
    from = { node_id: node.id, port_id: "out" };
  }
  connections.push(edge(sequence, from, { node_id: outputId, port_id: "in" }));

  return {
    ...base,
    module_id: libraryId,
    label: "Imported Online Designer",
    nodes,
    connections,
    legacy_origin: {
      source_format: draft.local_draft_version ? `local-draft-v${draft.local_draft_version}` : "legacy-draft",
      source_storage_key: sourceStorageKey,
      topology: { chain_a: (draft.chain_a || []).map((node) => node.id), chain_b: (draft.chain_b || []).map((node) => node.id), post_merge: (draft.post_merge || []).map((node) => node.id) },
      mappings: clone(draft.mappings || []),
      migration_warnings: clone(draft.migrationWarnings || []),
      original_draft: clone(draft),
    },
  };
}
