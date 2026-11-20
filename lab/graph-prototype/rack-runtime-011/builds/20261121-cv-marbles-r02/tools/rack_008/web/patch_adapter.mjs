export const RACK_PATCH_SCHEMA = "goho.rack-patch.v1";
export const CUSTOM_DEFINITION_SCHEMA = "goho.custom-definition.v1";
export const CUSTOM_DEFINITION_V2_SCHEMA = "goho.custom-definition.v2";
export const CUSTOM_GRAPH_LIMITS = Object.freeze({ nodes: 32, connections: 64 });

const moduleTypes = new Set([
  "mutable.plaits.original.v1",
  "goho.custom.v1",
  "system.master.stereo.v1",
]);

const audioPort = (id, direction) => ({
  id, direction, data_type: "audio", channels: 1,
});

export const CUSTOM_NODE_REGISTRY = Object.freeze({
  "audio.input": {
    runtimeType: 0, inputs: [], outputs: [audioPort("audio.out", "output")],
    parameters: [],
  },
  "filter.lowpass": {
    runtimeType: 1,
    inputs: [audioPort("audio.in", "input")],
    outputs: [audioPort("audio.out", "output")],
    parameters: ["cutoff_hz", "resonance"],
  },
  gain: {
    runtimeType: 2,
    inputs: [audioPort("audio.in", "input")],
    outputs: [audioPort("audio.out", "output")],
    parameters: ["gain"],
  },
  "audio.output": {
    runtimeType: 3, inputs: [audioPort("audio.in", "input")], outputs: [],
    parameters: [],
  },
  "oscillator.sine": {
    runtimeType: 4, inputs: [], outputs: [audioPort("audio.out", "output")],
    parameters: ["frequency_hz", "amplitude"],
  },
  mixer: {
    runtimeType: 5,
    inputs: [0, 1, 2, 3].map((index) =>
      audioPort(`in.${index}`, "input")),
    outputs: [audioPort("audio.out", "output")],
    parameters: ["input_gains"],
  },
  reverb: {
    runtimeType: 6,
    inputs: [audioPort("audio.in", "input")],
    outputs: [audioPort("audio.out", "output")],
    parameters: ["mix", "time", "density", "diffusion"],
  },
});

function requireCondition(condition, message) {
  if (!condition) throw new Error(message);
}

function portsFor(type) {
  const descriptor = CUSTOM_NODE_REGISTRY[type];
  requireCondition(descriptor, `unsupported Custom node type: ${type}`);
  return { inputs: descriptor.inputs, outputs: descriptor.outputs };
}

function makeNode(id, type, parameters = {}) {
  const descriptor = CUSTOM_NODE_REGISTRY[type];
  requireCondition(descriptor, `unsupported Custom node type: ${type}`);
  return { id, type, parameters, ports: portsFor(type) };
}

/** Creates an editable mono Custom with a working input -> Gain -> output path. */
export function createCustomDefinition(definitionId, name = "Custom Module") {
  const nodes = [
    makeNode("audio-input", "audio.input"),
    makeNode("gain-1", "gain", { gain: 1 }),
    makeNode("audio-output", "audio.output"),
  ];
  return {
    schema: CUSTOM_DEFINITION_V2_SCHEMA,
    schema_version: 2,
    definition_id: definitionId,
    definition_version: 1,
    name,
    ownership: "user-editable",
    module_interface: {
      ports: [audioPort("audio.in", "input"), audioPort("audio.out", "output")],
    },
    nodes,
    connections: [
      { source_node_id: "audio-input", source_port_id: "audio.out",
        destination_node_id: "gain-1", destination_port_id: "audio.in" },
      { source_node_id: "gain-1", source_port_id: "audio.out",
        destination_node_id: "audio-output", destination_port_id: "audio.in" },
    ],
    exposed_parameters: nodes.flatMap(makeExposedParameters),
    view_layout: {
      cable: { positions: [
        { node_id: "audio-input", x: 80, y: 100 },
        { node_id: "gain-1", x: 330, y: 100 },
        { node_id: "audio-output", x: 580, y: 100 },
      ] },
      designer: { algorithm: "topological-layers-v1" },
    },
  };
}

function defaultNodeParameters(type, source = {}) {
  switch (type) {
    case "audio.input":
    case "audio.output":
      return {};
    case "filter.lowpass":
      return { cutoff_hz: source.cutoffHz, resonance: source.resonance };
    case "gain":
      return { gain: source.gain };
    case "mixer":
      return { input_gains: source.input_gains ?? [1, 1, 1, 1] };
    case "oscillator.sine":
      return {
        frequency_hz: source.frequency_hz ?? 440,
        amplitude: source.amplitude ?? 0.5,
      };
    case "reverb":
      return {
        mix: source.mix ?? 0.25,
        time: source.time ?? 0.5,
        density: source.density ?? 0.625,
        diffusion: source.diffusion ?? 0.625,
      };
    default:
      throw new Error(`unsupported Custom node type: ${type}`);
  }
}

function makeExposedParameters(node) {
  const specs = {
    "filter.lowpass": [
      ["cutoff_hz", "Cutoff", 20, 20000],
      ["resonance", "Resonance", 0, 1],
    ],
    gain: [["gain", "Gain", 0, 4]],
    "oscillator.sine": [
      ["frequency_hz", "Frequency", 1, 20000],
      ["amplitude", "Amplitude", 0, 1],
    ],
    mixer: [0, 1, 2, 3].map((index) =>
      [`input_gains.${index}`, `Input ${index + 1} gain`, 0, 4]),
    reverb: [
      ["mix", "Mix", 0, 1],
      ["time", "Time", 0, 1],
      ["density", "Density", 0, 0.8],
      ["diffusion", "Diffusion", 0, 0.8],
    ],
  }[node.type] ?? [];
  return specs.map(([parameterId, label, minimum, maximum]) => {
    const path = parameterId.split(".");
    const defaultValue = path.reduce((value, key) => value?.[key], node.parameters);
    return {
      id: `${node.id}.${parameterId}`,
      label,
      node_id: node.id,
      parameter_id: parameterId,
      minimum,
      maximum,
      default_value: defaultValue,
    };
  });
}

/** Losslessly imports an ONLINE-008 Custom Definition v1 into the shared v2 model. */
export function migrateCustomDefinitionV1ToV2(definition) {
  requireCondition(definition && definition.schema === CUSTOM_DEFINITION_SCHEMA,
    "unsupported Custom Definition v1 schema");
  requireCondition(typeof definition.definitionId === "string" &&
    definition.definitionId.length > 0 && definition.version === 1 &&
    definition.ownership === "user-editable", "invalid Custom Definition v1 header");
  const expectedModulePorts = [
    audioPort("audio.in", "input"), audioPort("audio.out", "output"),
  ];
  requireCondition(JSON.stringify(definition.ports) ===
    JSON.stringify(expectedModulePorts.map(({ id, direction, channels }) => ({
      id, direction, kind: "audio", channels,
    }))), "Custom Definition v1 has unsupported module ports");
  requireCondition(Array.isArray(definition.nodes) &&
    definition.nodes.length >= 2 && definition.nodes.length <= CUSTOM_GRAPH_LIMITS.nodes,
  "Custom Definition v1 node count is outside the supported range");
  requireCondition(Array.isArray(definition.connections) &&
    definition.connections.length <= CUSTOM_GRAPH_LIMITS.connections,
  "Custom Definition v1 connection count is outside the supported range");

  const nodes = definition.nodes.map((node, index) => {
    requireCondition(node && typeof node.id === "string" &&
      node.id.length > 0 && CUSTOM_NODE_REGISTRY[node.type],
    `Custom Definition v1 node ${index} is not convertible`);
    let parameters;
    if (node.type === "filter.lowpass") {
      requireCondition(node.parameters &&
        Number.isFinite(node.parameters.cutoffHz) &&
        Number.isFinite(node.parameters.resonance),
      `Custom Definition v1 filter ${node.id} has missing parameters`);
      parameters = defaultNodeParameters(node.type, node.parameters);
    } else if (node.type === "gain") {
      requireCondition(node.parameters && Number.isFinite(node.parameters.gain),
        `Custom Definition v1 gain ${node.id} has missing parameters`);
      parameters = { gain: node.parameters.gain };
    } else {
      requireCondition(node.parameters === undefined ||
        Object.keys(node.parameters).length === 0,
      `Custom Definition v1 node ${node.id} has unconvertible parameters`);
      parameters = {};
    }
    return { id: node.id, type: node.type, parameters, ports: portsFor(node.type) };
  });
  const nodeIds = new Set(nodes.map((node) => node.id));
  requireCondition(nodeIds.size === nodes.length, "duplicate Custom Definition v1 node ID");
  const connections = definition.connections.map((edge, index) => {
    requireCondition(edge && nodeIds.has(edge.from) && nodeIds.has(edge.to),
      `Custom Definition v1 connection ${index} references an unknown node`);
    return {
      source_node_id: edge.from,
      source_port_id: "audio.out",
      destination_node_id: edge.to,
      destination_port_id: "audio.in",
    };
  });
  const positions = nodes.map((node, index) => ({
    node_id: node.id, x: 100 + (index % 4) * 220, y: 100 + Math.floor(index / 4) * 150,
  }));
  return {
    schema: CUSTOM_DEFINITION_V2_SCHEMA,
    schema_version: 2,
    definition_id: definition.definitionId,
    definition_version: definition.version,
    name: definition.name ?? "Custom Module",
    ownership: "user-editable",
    module_interface: {
      ports: [audioPort("audio.in", "input"), audioPort("audio.out", "output")],
    },
    nodes,
    connections,
    exposed_parameters: nodes.flatMap(makeExposedParameters),
    view_layout: {
      cable: { positions },
      designer: { algorithm: "topological-layers-v1" },
    },
  };
}

/**
 * Imports the legacy fixed dual-branch Graph v1 as an editable Custom graph.
 * Hardware control mappings are retained as migration metadata; this Rack
 * importer does not reinterpret or activate board-specific control bindings.
 */
export function migrateGraphConfigV1ToCustomDefinitionV2(
  graph, definitionId = "goho.custom.imported-graph-v1.v2",
) {
  requireCondition(graph && graph.schema_version === 1 &&
    graph.sample_rate_hz === 48000, "unsupported Graph Configuration v1 header");
  requireCondition(graph.source?.type === "oscillator.basic" &&
    typeof graph.source.id === "string" && graph.source.id.length > 0 &&
    graph.source.params && typeof graph.source.params === "object" &&
    !Array.isArray(graph.source.params) &&
    Number.isFinite(graph.source.params?.frequency_hz) &&
    graph.source.params.frequency_hz >= 20 && graph.source.params.frequency_hz <= 2000 &&
    graph.source.params.waveform === "sine",
  "Graph Configuration v1 source cannot be represented by the Rack oscillator");
  requireCondition(graph.parallel?.merge === "average" &&
    Array.isArray(graph.parallel.chain_a) && Array.isArray(graph.parallel.chain_b) &&
    graph.parallel.chain_a.length <= 2 && graph.parallel.chain_b.length <= 2 &&
    Array.isArray(graph.post_merge) && graph.post_merge.length <= 3,
  "Graph Configuration v1 must use the supported dual-branch average topology");
  requireCondition(Array.isArray(graph.mappings ?? []) &&
    (graph.mappings ?? []).length <= 16,
    "Graph Configuration v1 mappings must be an array");
  requireCondition(Object.keys(graph.source.params).sort().join(",") ===
    "frequency_hz,waveform",
  "Graph Configuration v1 source contains unsupported parameters");

  const idFor = (section, nodeId) => {
    requireCondition(typeof nodeId === "string" && /^[A-Za-z0-9._-]{1,23}$/.test(nodeId),
      `invalid legacy Graph node ID: ${nodeId}`);
    return `legacy-${section}-${nodeId}`;
  };
  const definition = createCustomDefinition(definitionId, "Imported Graph v1");
  definition.nodes = [
    createCustomNode("audio.input", "audio-input"),
    createCustomNode("oscillator.sine", idFor("source", graph.source.id), {
      frequency_hz: graph.source.params.frequency_hz, amplitude: 1,
    }),
  ];
  definition.connections = [];
  const allIds = new Set(definition.nodes.map((node) => node.id));
  const addLegacyNode = (legacyNode, section) => {
    requireCondition(legacyNode && typeof legacyNode.id === "string" &&
      legacyNode.params && typeof legacyNode.params === "object" &&
      !Array.isArray(legacyNode.params),
    `invalid legacy Graph node in ${section}`);
    const expectedParameters = {
      "filter.lowpass": ["cutoff_hz", "resonance"],
      "reverb.goho": ["decay", "mix"],
      "gain.volume": ["gain"],
    }[legacyNode.type];
    requireCondition(expectedParameters &&
      Object.keys(legacyNode.params).sort().join(",") ===
        expectedParameters.join(","),
    `legacy Graph node ${legacyNode.id} has unsupported parameters`);
    const id = idFor(section, legacyNode.id);
    requireCondition(!allIds.has(id), `duplicate legacy Graph node ID: ${legacyNode.id}`);
    allIds.add(id);
    if (legacyNode.type === "filter.lowpass") {
      requireCondition(Number.isFinite(legacyNode.params.cutoff_hz) &&
        Number.isFinite(legacyNode.params.resonance),
      `legacy filter ${legacyNode.id} has missing parameters`);
      return createCustomNode("filter.lowpass", id, {
        cutoffHz: legacyNode.params.cutoff_hz,
        resonance: legacyNode.params.resonance,
      });
    }
    if (legacyNode.type === "reverb.goho") {
      requireCondition(Number.isFinite(legacyNode.params.mix) &&
        Number.isFinite(legacyNode.params.decay),
      `legacy Reverb ${legacyNode.id} has missing parameters`);
      return createCustomNode("reverb", id, {
        mix: legacyNode.params.mix,
        time: legacyNode.params.decay,
        density: 0.625,
        diffusion: 0.625,
      });
    }
    if (legacyNode.type === "gain.volume") {
      requireCondition(Number.isFinite(legacyNode.params.gain),
        `legacy gain ${legacyNode.id} has missing parameters`);
      return createCustomNode("gain", id, { gain: legacyNode.params.gain });
    }
    throw new Error(`legacy Graph node ${legacyNode.id} cannot be converted: ${legacyNode.type}`);
  };
  const branches = [graph.parallel.chain_a, graph.parallel.chain_b];
  const branchTails = [];
  const legacyNodeIds = new Set([graph.source.id]);
  let reverbCount = 0;
  for (let branchIndex = 0; branchIndex < branches.length; branchIndex++) {
    const section = branchIndex === 0 ? "a" : "b";
    let previousId = definition.nodes[1].id;
    for (const legacyNode of branches[branchIndex]) {
      requireCondition(!legacyNodeIds.has(legacyNode.id),
        `duplicate legacy Graph node ID: ${legacyNode.id}`);
      legacyNodeIds.add(legacyNode.id);
      requireCondition(legacyNode.type !== "gain.volume",
        "legacy master gain is supported only in post_merge");
      const node = addLegacyNode(legacyNode, section);
      if (node.type === "reverb") reverbCount++;
      definition.nodes.push(node);
      definition.connections.push({
        source_node_id: previousId, source_port_id: "audio.out",
        destination_node_id: node.id, destination_port_id: "audio.in",
      });
      previousId = node.id;
    }
    branchTails.push(previousId);
  }
  requireCondition(reverbCount <= 1,
    "legacy Graph contains multiple Reverbs; one-Reverb Rack limit prevents lossless conversion");

  const mixer = createCustomNode("mixer", "legacy-mixer", {
    input_gains: [0.5, 0.5, 0, 0],
  });
  requireCondition(!allIds.has(mixer.id), "legacy Graph uses a reserved migration ID");
  definition.nodes.push(mixer);
  for (let branchIndex = 0; branchIndex < branchTails.length; branchIndex++) {
    definition.connections.push({
      source_node_id: branchTails[branchIndex], source_port_id: "audio.out",
      destination_node_id: mixer.id, destination_port_id: `in.${branchIndex}`,
    });
  }

  let previousId = mixer.id;
  const gainsInPostMerge = graph.post_merge.filter((node) =>
    node?.type === "gain.volume").length;
  requireCondition(gainsInPostMerge === 1 &&
    graph.post_merge.at(-1)?.type === "gain.volume",
  "Graph Configuration v1 requires one final post-merge master gain");
  for (const legacyNode of graph.post_merge) {
    requireCondition(!legacyNodeIds.has(legacyNode.id),
      `duplicate legacy Graph node ID: ${legacyNode.id}`);
    legacyNodeIds.add(legacyNode.id);
    requireCondition(legacyNode.type !== "gain.volume" ||
      graph.post_merge.at(-1) === legacyNode,
    "legacy master gain must remain the final post-merge node");
    const node = addLegacyNode(legacyNode, "post");
    if (node.type === "reverb") reverbCount++;
    definition.nodes.push(node);
    definition.connections.push({
      source_node_id: previousId, source_port_id: "audio.out",
      destination_node_id: node.id, destination_port_id: "audio.in",
    });
    previousId = node.id;
  }
  requireCondition(reverbCount <= 1,
    "legacy Graph contains multiple Reverbs; one-Reverb Rack limit prevents lossless conversion");
  definition.nodes.push(createCustomNode("audio.output", "audio-output"));
  definition.connections.push({
    source_node_id: previousId, source_port_id: "audio.out",
    destination_node_id: "audio-output", destination_port_id: "audio.in",
  });
  requireCondition(definition.nodes.length <= CUSTOM_GRAPH_LIMITS.nodes &&
    definition.connections.length <= CUSTOM_GRAPH_LIMITS.connections,
  "legacy Graph exceeds the Custom Definition v2 resource limits");
  definition.view_layout.cable.positions = definition.nodes.map((node, index) => ({
    node_id: node.id, x: 40 + (index % 4) * 255,
    y: 40 + Math.floor(index / 4) * 220,
  }));
  definition.exposed_parameters = definition.nodes.flatMap(makeExposedParameters);
  definition.migration_metadata = {
    source_schema: "goho.graph-config.v1",
    source_graph_v1: structuredClone(graph),
    notes: [
      "Dual branches are converted to two Mixer inputs with gain 0.5 each, matching v1 average merge.",
      "Legacy Reverb density and diffusion use the old engine defaults of 0.625.",
      "Control mappings are preserved as source metadata and are not activated by the Rack runtime.",
      "This Custom module is a browser Rack definition and is not an H743 deployment graph.",
    ],
  };
  return validateCustomDefinition(definition);
}

function samePorts(actual, expected) {
  return JSON.stringify(actual) === JSON.stringify(expected);
}

function parameterValues(node) {
  const p = node.parameters;
  switch (node.type) {
    case "audio.input":
    case "audio.output":
      requireCondition(p && Object.keys(p).length === 0,
        `unexpected parameters on ${node.id}`);
      return [];
    case "filter.lowpass":
      requireCondition(Number.isFinite(p?.cutoff_hz) && p.cutoff_hz >= 20 &&
        p.cutoff_hz <= 20000 && Number.isFinite(p?.resonance) &&
        p.resonance >= 0 && p.resonance <= 1,
      `invalid low-pass parameters on ${node.id}`);
      return [p.cutoff_hz, p.resonance];
    case "gain":
      requireCondition(Number.isFinite(p?.gain) && p.gain >= 0 && p.gain <= 4,
        `invalid gain on ${node.id}`);
      return [p.gain];
    case "oscillator.sine":
      requireCondition(Number.isFinite(p?.frequency_hz) &&
        p.frequency_hz >= 1 && p.frequency_hz <= 20000 &&
        Number.isFinite(p?.amplitude) && p.amplitude >= 0 && p.amplitude <= 1,
      `invalid sine oscillator parameters on ${node.id}`);
      return [p.frequency_hz, p.amplitude];
    case "mixer":
      requireCondition(Array.isArray(p?.input_gains) && p.input_gains.length === 4 &&
        p.input_gains.every((gain) => Number.isFinite(gain) && gain >= 0 && gain <= 4),
      `Mixer ${node.id} requires four finite input gains in [0, 4]`);
      return [...p.input_gains];
    case "reverb":
      requireCondition(Number.isFinite(p?.mix) && p.mix >= 0 && p.mix <= 1 &&
        Number.isFinite(p?.time) && p.time >= 0 && p.time <= 1 &&
        Number.isFinite(p?.density) && p.density >= 0 && p.density <= 0.8 &&
        Number.isFinite(p?.diffusion) && p.diffusion >= 0 && p.diffusion <= 0.8,
      `invalid GOHO Reverb parameters on ${node.id}`);
      return [p.mix, p.time, p.density, p.diffusion];
    default:
      throw new Error(`unsupported Custom node type: ${node.type}`);
  }
}

function normalizeCustomDefinition(input, expectedId) {
  const definition = input?.schema === CUSTOM_DEFINITION_SCHEMA
    ? migrateCustomDefinitionV1ToV2(input)
    : input;
  requireCondition(definition && definition.schema === CUSTOM_DEFINITION_V2_SCHEMA &&
    definition.schema_version === 2 && definition.ownership === "user-editable",
  "unsupported Custom Definition schema or version");
  requireCondition(definition.definition_id === expectedId,
    "Rack references a different Custom Definition");
  requireCondition(Number.isInteger(definition.definition_version) &&
    definition.definition_version >= 1 && typeof definition.name === "string" &&
    definition.name.length > 0, "invalid Custom Definition identity");
  const allowedDefinitionFields = [
    "schema", "schema_version", "definition_id", "definition_version", "name",
    "ownership", "module_interface", "nodes", "connections",
    "exposed_parameters", "view_layout", "migration_metadata",
  ];
  requireCondition(Object.keys(definition).every((key) =>
    allowedDefinitionFields.includes(key)),
  "unexpected field in Custom Definition v2");
  if (definition.migration_metadata !== undefined) {
    const metadata = definition.migration_metadata;
    requireCondition(metadata && typeof metadata === "object" &&
      !Array.isArray(metadata) &&
      metadata.source_schema === "goho.graph-config.v1" &&
      metadata.source_graph_v1?.schema_version === 1 &&
      Array.isArray(metadata.notes) && metadata.notes.every((item) =>
        typeof item === "string"),
    "invalid legacy Graph migration metadata");
  }
  const modulePorts = [audioPort("audio.in", "input"), audioPort("audio.out", "output")];
  requireCondition(samePorts(definition.module_interface?.ports, modulePorts),
    "Custom module must expose one mono audio.in and one mono audio.out");
  requireCondition(Array.isArray(definition.nodes) && definition.nodes.length >= 2 &&
    definition.nodes.length <= CUSTOM_GRAPH_LIMITS.nodes,
  `Custom graph node count must be in [2, ${CUSTOM_GRAPH_LIMITS.nodes}]`);
  requireCondition(Array.isArray(definition.connections) &&
    definition.connections.length >= 1 &&
    definition.connections.length <= CUSTOM_GRAPH_LIMITS.connections,
  `Custom graph connection count must be in [1, ${CUSTOM_GRAPH_LIMITS.connections}]`);
  requireCondition(Array.isArray(definition.exposed_parameters) &&
    definition.view_layout && definition.view_layout.cable &&
    definition.view_layout.designer,
  "Custom Definition v2 requires exposed parameters and both view layouts");

  const byId = new Map();
  const normalizedNodes = definition.nodes.map((node) => {
    requireCondition(node && typeof node.id === "string" && node.id.length > 0 &&
      node.id.length <= 64 && !byId.has(node.id),
    `invalid or duplicate Custom node ID: ${node?.id}`);
    const descriptor = CUSTOM_NODE_REGISTRY[node.type];
    requireCondition(descriptor, `unsupported Custom node type: ${node.type}`);
    requireCondition(samePorts(node.ports, {
      inputs: descriptor.inputs, outputs: descriptor.outputs,
    }), `typed port list does not match registry for ${node.id}`);
    parameterValues(node);
    byId.set(node.id, node);
    return node;
  });
  requireCondition(normalizedNodes.filter((node) => node.type === "audio.input").length === 1 &&
    normalizedNodes.filter((node) => node.type === "audio.output").length === 1,
  "Custom graph requires exactly one Audio Input and one Audio Output boundary");
  requireCondition(normalizedNodes.filter((node) => node.type === "reverb").length <= 1,
    "fixed-memory runtime supports at most one GOHO Reverb per Custom graph");
  for (const node of normalizedNodes) {
    const allowed = ["id", "type", "parameters", "ports"];
    requireCondition(Object.keys(node).every((key) => allowed.includes(key)),
      `unexpected field on Custom node ${node.id}`);
    requireCondition(node.parameters && typeof node.parameters === "object" &&
      !Array.isArray(node.parameters), `parameters must be an object on ${node.id}`);
    const permittedParameters = {
      "audio.input": [], "audio.output": [],
      "filter.lowpass": ["cutoff_hz", "resonance"],
      gain: ["gain"], "oscillator.sine": ["frequency_hz", "amplitude"],
      mixer: ["input_gains"],
      reverb: ["mix", "time", "density", "diffusion"],
    }[node.type];
    requireCondition(Object.keys(node.parameters).every((key) =>
      permittedParameters.includes(key)),
    `unexpected parameter on Custom node ${node.id}`);
  }

  const edges = [];
  const occupiedInputs = new Set();
  const indegree = new Map(normalizedNodes.map((node) => [node.id, 0]));
  const outgoing = new Map(normalizedNodes.map((node) => [node.id, []]));
  const incoming = new Map(normalizedNodes.map((node) => [node.id, []]));
  for (const edge of definition.connections) {
    const source = byId.get(edge?.source_node_id);
    const destination = byId.get(edge?.destination_node_id);
    requireCondition(source && destination && source.id !== destination.id,
      "Custom connection references an invalid node or self-loop");
    requireCondition(source.ports.outputs.some((port) =>
      port.id === edge.source_port_id && port.data_type === "audio" && port.channels === 1),
    `invalid source port ${source.id}.${edge.source_port_id}`);
    requireCondition(destination.ports.inputs.some((port) =>
      port.id === edge.destination_port_id && port.data_type === "audio" && port.channels === 1),
    `invalid destination port ${destination.id}.${edge.destination_port_id}`);
    const inputKey = `${destination.id}:${edge.destination_port_id}`;
    requireCondition(!occupiedInputs.has(inputKey),
      `input port ${inputKey} has multiple drivers`);
    occupiedInputs.add(inputKey);
    const normalizedEdge = {
      source_node_id: source.id,
      source_port_id: edge.source_port_id,
      destination_node_id: destination.id,
      destination_port_id: edge.destination_port_id,
    };
    edges.push(normalizedEdge);
    outgoing.get(source.id).push(destination.id);
    incoming.get(destination.id).push(normalizedEdge);
    indegree.set(destination.id, indegree.get(destination.id) + 1);
  }
  for (const node of normalizedNodes) {
    if (node.type === "audio.input" || node.type === "oscillator.sine") {
      requireCondition(indegree.get(node.id) === 0,
        `source node ${node.id} cannot have audio inputs`);
    } else if (node.type === "mixer") {
      requireCondition(incoming.get(node.id).length >= 2 &&
        incoming.get(node.id).length <= 4,
      `Mixer ${node.id} needs two to four connected inputs`);
    } else {
      requireCondition(indegree.get(node.id) === 1,
        `node ${node.id} needs exactly one audio input`);
    }
  }
  const audioInput = normalizedNodes.find((node) => node.type === "audio.input");
  const audioOutput = normalizedNodes.find((node) => node.type === "audio.output");
  requireCondition(incoming.get(audioInput.id).length === 0 &&
    outgoing.get(audioOutput.id).length === 0,
  "Custom module boundary direction is invalid");

  const queue = normalizedNodes.filter((node) => indegree.get(node.id) === 0)
    .map((node) => node.id);
  const remaining = new Map(indegree);
  const orderedIds = [];
  while (queue.length > 0) {
    const id = queue.shift();
    orderedIds.push(id);
    for (const destinationId of outgoing.get(id)) {
      const next = remaining.get(destinationId) - 1;
      remaining.set(destinationId, next);
      if (next === 0) queue.push(destinationId);
    }
  }
  requireCondition(orderedIds.length === normalizedNodes.length,
    "Custom graph contains a feedback cycle");

  const reachesOutput = new Set([audioOutput.id]);
  for (const id of [...orderedIds].reverse()) {
    if (outgoing.get(id).some((destinationId) => reachesOutput.has(destinationId)))
      reachesOutput.add(id);
  }
  requireCondition(normalizedNodes.every((node) => node.type === "audio.input" ||
    reachesOutput.has(node.id)), "Custom graph contains a dead-end processing branch");

  const positions = definition.view_layout.cable.positions;
  requireCondition(Array.isArray(positions) && positions.length <= normalizedNodes.length,
    "Cable View layout positions are invalid");
  const positionIds = new Set();
  for (const position of positions) {
    requireCondition(byId.has(position?.node_id) && !positionIds.has(position.node_id) &&
      Number.isFinite(position.x) && position.x >= 0 &&
      Number.isFinite(position.y) && position.y >= 0,
    `invalid or duplicate Cable View position for ${position?.node_id}`);
    positionIds.add(position.node_id);
  }
  requireCondition(definition.view_layout.designer.algorithm === "topological-layers-v1",
    "unsupported Designer View layout algorithm");

  return {
    definition,
    orderedNodes: orderedIds.map((id) => byId.get(id)),
    connections: edges,
  };
}

/** Validates Rack Patch v1 and compiles its Custom Definition into a bounded DAG. */
export function compileRackPatch(patch, customInput) {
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
  const normalized = normalizeCustomDefinition(customInput, custom.definitionRef);

  const sources = {
    [plaits.id]: new Map([["out", 1], ["aux", 2]]),
    [custom.id]: new Map([["audio.out", 3]]),
  };
  const destinations = {
    [`${custom.id}:audio.in`]: { source: 0 },
    [`${master.id}:L`]: { source: 0 },
    [`${master.id}:R`]: { source: 0 },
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

  const numericIds = new Map(normalized.orderedNodes.map((node, index) =>
    [node.id, index + 1]));
  const customNodes = normalized.orderedNodes.map((node) => {
    const descriptor = CUSTOM_NODE_REGISTRY[node.type];
    const parameters = parameterValues(node);
    return {
      id: node.id,
      numericId: numericIds.get(node.id),
      type: descriptor.runtimeType,
      parameters,
      value: parameters[0] ?? 0,
      secondaryValue: parameters[1] ?? 0,
    };
  });
  const customConnections = normalized.connections.map((edge) => ({
    from: numericIds.get(edge.source_node_id),
    fromPort: 0,
    to: numericIds.get(edge.destination_node_id),
    toPort: edge.destination_port_id.startsWith("in.")
      ? Number(edge.destination_port_id.slice(3)) : 0,
  }));

  return {
    definition: normalized.definition,
    engine: p.engine,
    pitchSemitones: p.pitchSemitones,
    harmonics: p.harmonics,
    timbre: p.timbre,
    morph: p.morph,
    customSource,
    masterLeftSource: destinations[`${master.id}:L`].source,
    masterRightSource: destinations[`${master.id}:R`].source,
    masterGain,
    customNodes,
    customConnections,
  };
}

/** Sends a complete validated patch transaction outside the audio callback. */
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
  for (const node of compiled.customNodes) {
    const values = new Float32Array(node.parameters);
    const pointer = values.length === 0 ? 0 : module._malloc(values.byteLength);
    if (values.length > 0) module.HEAPF32.set(values, pointer >>> 2);
    let status;
    try {
      status = module._goho_rack_008_custom_add_node_v2(
        handle, node.numericId, node.type, pointer, values.length,
      );
    } finally {
      if (pointer) module._free(pointer);
    }
    check(status, `add Custom node ${node.id}`);
  }
  for (const edge of compiled.customConnections) {
    check(module._goho_rack_008_custom_connect_v2(
      handle, edge.from, edge.fromPort, edge.to, edge.toPort,
    ), `connect Custom nodes ${edge.from} to ${edge.to}`);
  }
  check(module._goho_rack_008_commit_patch(handle), "commit Rack patch");
  return module._goho_rack_008_active_revision(handle) + 1;
}

/** Returns a changed definition without mutating the caller's saved object. */
export function setExposedParameter(definition, exposedId, value) {
  const normalized = normalizeCustomDefinition(definition, definition.definition_id);
  const exposed = normalized.definition.exposed_parameters.find((item) => item.id === exposedId);
  requireCondition(exposed && Number.isFinite(value) &&
    value >= exposed.minimum && value <= exposed.maximum,
  `invalid exposed parameter update: ${exposedId}`);
  const updated = structuredClone(normalized.definition);
  const node = updated.nodes.find((item) => item.id === exposed.node_id);
  const path = exposed.parameter_id.split(".");
  let target = node.parameters;
  for (const key of path.slice(0, -1)) target = target[key];
  target[path.at(-1)] = value;
  updated.exposed_parameters.find((item) => item.id === exposedId).default_value = value;
  return updated;
}

/** Deep-copies an independent module definition; no Custom nesting is allowed. */
export function copyCustomDefinition(definition, newId, newName) {
  const normalized = normalizeCustomDefinition(definition, definition.definition_id);
  requireCondition(typeof newId === "string" && newId.length > 0 &&
    newId !== normalized.definition.definition_id && typeof newName === "string" &&
    newName.length > 0, "Save As requires a new ID and name");
  const copy = structuredClone(normalized.definition);
  copy.definition_id = newId;
  copy.definition_version = 1;
  copy.name = newName;
  return copy;
}

/** Validates and returns a normalized shared v2 Custom Definition. */
export function validateCustomDefinition(definition) {
  return normalizeCustomDefinition(definition, definition?.definition_id).definition;
}

/** Rebuilds exposed parameter defaults after a node parameter edit. */
export function refreshExposedParameters(definition) {
  const updated = structuredClone(definition);
  updated.exposed_parameters = updated.nodes.flatMap(makeExposedParameters);
  return updated;
}

/** Adds a registered DSP node using its stable typed port IDs. */
export function createCustomNode(type, id, parameters = {}) {
  return makeNode(id, type, defaultNodeParameters(type, parameters));
}
