import {
  RACK_MODULES,
  validateRackPatch,
} from "./rack-model.mjs";

const RACK011_MODULE_TYPES = Object.freeze({
  [RACK_MODULES.plaits.type]: "mutable.plaits.original.v1",
  "mutable.rings": "mutable.rings.original.v1",
  "mutable.clouds": "mutable.clouds.original.v1",
  "mutable.warps": "mutable.warps.original.v1",
  "mutable.beads": "mutable.beads.original.v1",
  "mutable.marbles": "mutable.marbles.original.v1",
  [RACK_MODULES.custom.type]: "goho.custom.v1",
});

const RACK_RUNTIME_PARAMETER_IDS = Object.freeze({
  [RACK_MODULES.plaits.type]: Object.freeze({
    pitch: "pitchSemitones",
    harmonics_cv_amount: "harmonicsCvAmount",
    timbre_cv_amount: "timbreCvAmount",
    morph_cv_amount: "morphCvAmount",
  }),
  "mutable.rings": Object.freeze({
    pitch: "note",
    internal_exciter: "internalExciter",
    frequency_cv_amount: "frequencyCvAmount",
    structure_cv_amount: "structureCvAmount",
    brightness_cv_amount: "brightnessCvAmount",
    damping_cv_amount: "dampingCvAmount",
    position_cv_amount: "positionCvAmount",
  }),
  "mutable.clouds": Object.freeze({ stereo_spread: "stereoSpread" }),
  "mutable.warps": Object.freeze({
    carrier_level: "carrierLevel",
    modulator_level: "modulatorLevel",
    carrier_shape: "carrierShape",
  }),
  [RACK_MODULES.gift.type]: Object.freeze({
    freq: "pitch",
    position: "time",
    env: "shape",
    wet_dry: "dryWet",
    t1: "timeAmount",
    t2: "sizeAmount",
    width: "pitchAmount",
    tone: "shapeAmount",
  }),
  "mutable.marbles": Object.freeze({
    t_model: "tModel",
    t_range: "tRange",
    t_rate: "tRate",
    t_bias: "tBias",
    t_jitter: "tJitter",
    deja_vu: "dejaVu",
    t_pulse_width: "tPulseWidth",
    t_pulse_width_std: "tPulseWidthStd",
    x_control_mode: "xControlMode",
    x_range: "xRange",
    x_spread: "xSpread",
    x_bias: "xBias",
    x_steps: "xSteps",
    y_range: "yRange",
    y_spread: "ySpread",
    y_bias: "yBias",
    y_steps: "ySteps",
    y_divider: "yDivider",
  }),
});

export function rackRuntimeParameterId(moduleType, parameterId) {
  return RACK_RUNTIME_PARAMETER_IDS[moduleType]?.[parameterId] || parameterId;
}

const CUSTOM_TYPES = Object.freeze({
  "audio.input": "audio.input",
  "audio.output": "audio.output",
  "filter.lowpass": "filter.lowpass",
  "gain.volume": "gain",
  "oscillator.basic": "oscillator.sine",
  "reverb.goho": "reverb",
  "mixer.average": "mixer",
});

const audioPort = (id, direction) => ({ id, direction, data_type: "audio", channels: 1 });
const clamp = (value, minimum, maximum) => Math.min(maximum, Math.max(minimum, Number(value)));

function customPorts(type) {
  if (type === "audio.input" || type === "oscillator.sine") {
    return { inputs: [], outputs: [audioPort("audio.out", "output")] };
  }
  if (type === "audio.output") {
    return { inputs: [audioPort("audio.in", "input")], outputs: [] };
  }
  if (type === "mixer") {
    return {
      inputs: [0, 1, 2, 3].map((index) => audioPort(`in.${index}`, "input")),
      outputs: [audioPort("audio.out", "output")],
    };
  }
  return {
    inputs: [audioPort("audio.in", "input")],
    outputs: [audioPort("audio.out", "output")],
  };
}

function customParameters(node, type, mixerInputs = []) {
  const params = node.params || {};
  switch (type) {
    case "audio.input":
    case "audio.output": return {};
    case "filter.lowpass": return { cutoff_hz: params.cutoff_hz, resonance: params.resonance };
    case "gain": return { gain: params.gain };
    case "oscillator.sine": return { frequency_hz: params.frequency_hz, amplitude: 0.5 };
    case "reverb": return {
      mix: params.mix,
      time: params.decay,
      density: 0.625,
      diffusion: 0.625,
    };
    case "mixer": {
      if (mixerInputs.length < 2 || mixerInputs.length > 4) {
        throw new Error(`RACK-011 supports 2–4 connected inputs on each Custom Mixer; this one has ${mixerInputs.length}. The saved Custom graph is unchanged.`);
      }
      const gains = [0, 0, 0, 0];
      mixerInputs.forEach((edge, index) => { gains[index] = 1 / mixerInputs.length; });
      return { input_gains: gains };
    }
    default: throw new Error(`RACK-011 cannot run Custom unit '${node.type}'.`);
  }
}

function customPortId(nodeType, direction, portId, mixerIndex = null) {
  if (nodeType === "audio.input" && direction === "output") return "audio.out";
  if (nodeType === "audio.output" && direction === "input") return "audio.in";
  if (nodeType === "mixer.average" && direction === "input") {
    if (!Number.isInteger(mixerIndex)) throw new Error("Custom Mixer cable index is invalid.");
    return `in.${mixerIndex}`;
  }
  if (direction === "input") return "audio.in";
  if (direction === "output") return "audio.out";
  throw new Error(`Unsupported Custom port '${nodeType}.${portId}'.`);
}

function buildCustomDefinition(module, overrideDefinitionId = null) {
  const source = module.custom_definition;
  if (!source || !Array.isArray(source.nodes) || !Array.isArray(source.connections)) {
    throw new Error("GOHO Custom has no saved internal graph.");
  }
  const definitionId = String(overrideDefinitionId || source.module_id || module.definitionRef || "goho.custom.user");
  const idByNode = new Map(source.nodes.map((node) => [node.id, node]));
  const mixerEdges = new Map();
  for (const node of source.nodes) {
    if (node.type !== "mixer.average") continue;
    mixerEdges.set(node.id, source.connections
      .filter((edge) => edge.to?.node_id === node.id)
      .sort((a, b) => Number(a.to.port_id.slice(2)) - Number(b.to.port_id.slice(2))));
  }

  const nodes = source.nodes.map((node) => {
    const type = CUSTOM_TYPES[node.type];
    if (!type) throw new Error(`RACK-011 does not support Custom DSP unit '${node.type}'.`);
    return {
      id: node.id,
      type,
      parameters: customParameters(node, type, mixerEdges.get(node.id) || []),
      ports: customPorts(type),
    };
  });

  const denseMixerPorts = new Map();
  for (const [nodeId, edges] of mixerEdges) {
    edges.forEach((edge, index) => denseMixerPorts.set(edge.id, index));
  }
  const connections = source.connections.map((edge) => {
    const fromNode = idByNode.get(edge.from?.node_id);
    const toNode = idByNode.get(edge.to?.node_id);
    if (!fromNode || !toNode) throw new Error("Custom cable references a missing DSP unit.");
    return {
      source_node_id: fromNode.id,
      source_port_id: customPortId(fromNode.type, "output", edge.from.port_id),
      destination_node_id: toNode.id,
      destination_port_id: customPortId(
        toNode.type,
        "input",
        edge.to.port_id,
        toNode.type === "mixer.average" ? denseMixerPorts.get(edge.id) : null,
      ),
    };
  });

  const exposedSpecs = {
    "filter.lowpass": [["cutoff_hz", "Cutoff", 20, 20000], ["resonance", "Resonance", 0, 1]],
    gain: [["gain", "Gain", 0, 4]],
    "oscillator.sine": [["frequency_hz", "Frequency", 1, 20000], ["amplitude", "Amplitude", 0, 1]],
    mixer: [0, 1, 2, 3].map((index) => [`input_gains.${index}`, `Input ${index + 1} gain`, 0, 4]),
    reverb: [["mix", "Mix", 0, 1], ["time", "Time", 0, 1], ["density", "Density", 0, 0.8], ["diffusion", "Diffusion", 0, 0.8]],
  };
  const exposedParameters = nodes.flatMap((node) => (exposedSpecs[node.type] || []).map(([parameterId, label, minimum, maximum]) => {
    const value = parameterId.split(".").reduce((current, key) => current?.[key], node.parameters);
    return {
      id: `${node.id}.${parameterId}`,
      label,
      node_id: node.id,
      parameter_id: parameterId,
      minimum,
      maximum,
      default_value: value,
    };
  }));
  const positions = source.nodes.map((node, index) => ({
    node_id: node.id,
    x: Math.max(0, Number(node.position?.x) || 40 + (index % 4) * 220),
    y: Math.max(0, Number(node.position?.y) || 40 + Math.floor(index / 4) * 150),
  }));
  const definition = {
    schema: "goho.custom-definition.v2",
    schema_version: 2,
    definition_id: definitionId,
    definition_version: 1,
    name: String(source.label || "GOHO Custom"),
    ownership: "user-editable",
    module_interface: {
      ports: [audioPort("audio.in", "input"), audioPort("audio.out", "output")],
    },
    nodes,
    connections,
    exposed_parameters: exposedParameters,
    view_layout: {
      cable: { positions },
      designer: { algorithm: "topological-layers-v1" },
    },
  };
  return definition;
}

function customModuleParameters(module) {
  const params = module.params || {};
  switch (module.type) {
    case RACK_MODULES.plaits.type:
      return { engine: params.engine, pitchSemitones: params.pitch, harmonics: params.harmonics, timbre: params.timbre, morph: params.morph, harmonicsCvAmount: params.harmonics_cv_amount ?? 1, timbreCvAmount: params.timbre_cv_amount ?? 1, morphCvAmount: params.morph_cv_amount ?? 1 };
    case "mutable.rings":
      return {
        model: params.model ?? 0,
        polyphony: params.polyphony ?? 1,
        note: params.pitch ?? 57,
        structure: params.structure ?? 0.54,
        brightness: params.brightness ?? 0.68,
        damping: params.damping ?? 0.35,
        position: params.position ?? 0.47,
        internalExciter: params.internal_exciter !== false,
        frequencyCvAmount: params.frequency_cv_amount ?? 1,
        structureCvAmount: params.structure_cv_amount ?? 1,
        brightnessCvAmount: params.brightness_cv_amount ?? 1,
        dampingCvAmount: params.damping_cv_amount ?? 1,
        positionCvAmount: params.position_cv_amount ?? 1,
      };
    case "mutable.clouds":
      return {
        mode: params.mode ?? 0,
        position: params.position ?? 0.47,
        size: params.size ?? 0.28,
        pitch: params.pitch ?? -5,
        density: params.density ?? 0.78,
        texture: params.texture ?? 0.55,
        blend: params.blend ?? 0.82,
        freeze: Boolean(params.freeze),
        feedback: params.feedback ?? 0.12,
        reverb: params.reverb ?? 0.18,
        stereoSpread: params.stereo_spread ?? 0.66,
      };
    case "mutable.warps":
      return {
        algorithm: params.algorithm ?? 0.55,
        timbre: params.timbre ?? 0.61,
        carrierLevel: params.carrier_level ?? 0.72,
        modulatorLevel: params.modulator_level ?? 0.84,
        carrierShape: params.carrier_shape ?? 0,
        note: params.note ?? 48,
      };
    case "mutable.beads":
      return {
        time: params.position,
        size: params.size,
        pitch: params.freq,
        density: params.density,
        shape: params.env,
        dryWet: params.wet_dry,
        feedback: params.feedback,
        reverb: params.reverb,
        timeAmount: params.t1,
        sizeAmount: params.t2,
        pitchAmount: params.width,
        shapeAmount: params.tone,
        media: params.media,
        freeze: Boolean(params.freeze),
      };
    case "mutable.marbles":
      return {
        tModel: params.t_model ?? 0,
        tRange: params.t_range ?? 1,
        tRate: params.t_rate ?? 0.5,
        tBias: params.t_bias ?? 0.5,
        tJitter: params.t_jitter ?? 0,
        dejaVu: params.deja_vu ?? 0,
        tPulseWidth: params.t_pulse_width ?? 0.5,
        tPulseWidthStd: params.t_pulse_width_std ?? 0,
        xControlMode: params.x_control_mode ?? 0,
        xRange: params.x_range ?? 2,
        xSpread: params.x_spread ?? 0.5,
        xBias: params.x_bias ?? 0.5,
        xSteps: params.x_steps ?? 0,
        yRange: params.y_range ?? 2,
        ySpread: params.y_spread ?? 0.5,
        yBias: params.y_bias ?? 0.5,
        ySteps: params.y_steps ?? 0,
        yDivider: params.y_divider ?? 0.5,
        scale: params.scale ?? 0,
      };
    case RACK_MODULES.custom.type: return {};
    default: throw new Error(`RACK-011 module type is not mapped: ${module.type}`);
  }
}

function runtimePort(module, portId, direction) {
  if (module.type === RACK_MODULES.custom.type) return direction === "input" ? "audio.in" : "audio.out";
  if (module.type === RACK_MODULES.master.type) return portId === "left" ? "L" : portId === "right" ? "R" : portId;
  return portId;
}

/** Translate the browser Rack model into the GOHO Rack Patch v3 typed-signal contract. */
export function compileRack011Bundle(browserPatch) {
  const validation = validateRackPatch(browserPatch);
  if (!validation.valid) throw new Error(validation.errors.join(" "));
  const customModules = browserPatch.modules.filter((module) => module.type === RACK_MODULES.custom.type);
  const customDefinitions = {};
  const customDefinitionByModule = new Map();
  for (const module of customModules) {
    const baseId = String(module.custom_definition?.module_id || module.definitionRef || "goho.custom.user");
    const definitionId = customModules.filter((item) =>
      String(item.custom_definition?.module_id || item.definitionRef || "goho.custom.user") === baseId).length > 1
      ? `${baseId}.${module.id}` : baseId;
    const definition = buildCustomDefinition(module, definitionId);
    customDefinitions[definition.definition_id] = definition;
    customDefinitionByModule.set(module.id, definition);
  }
  const runtimeModules = browserPatch.modules
    .filter((module) => module.type !== RACK_MODULES.master.type)
    .map((module) => {
      const type = RACK011_MODULE_TYPES[module.type];
      if (!type) throw new Error(`No GOHO Rack 011 mapping for ${module.type}.`);
      return {
        id: module.id,
        type,
        version: 1,
        ...(module.type === RACK_MODULES.custom.type
          ? { definitionRef: customDefinitionByModule.get(module.id).definition_id, parameters: {} }
          : { parameters: customModuleParameters(module) }),
      };
    });
  const moduleById = new Map(browserPatch.modules.map((module) => [module.id, module]));
  const master = browserPatch.modules.find((module) => module.type === RACK_MODULES.master.type);
  const rackPatch = {
    schema: "goho.rack-patch.v3",
    version: 3,
    patchId: String(browserPatch.title || "goho-rack-user").slice(0, 96),
    sampleRate: 48000,
    modules: runtimeModules,
    connections: browserPatch.connections.map((edge) => {
      const fromModule = moduleById.get(edge.from.module_id);
      const toModule = moduleById.get(edge.to.module_id);
      if (!fromModule || !toModule) throw new Error(`Rack cable '${edge.id}' references a missing module.`);
      const kind = edge.type === "audio.mono" ? "audio" : edge.type;
      return {
        kind,
        from: { module: fromModule.id, port: runtimePort(fromModule, edge.from.port_id, "output") },
        to: { module: toModule.id, port: runtimePort(toModule, edge.to.port_id, "input") },
      };
    }),
    master: {
      id: master.id,
      type: "system.master.stereo.v1",
      version: 1,
      parameters: { gain: clamp(master.params.volume, 0, 2) },
    },
  };
  for (const customModule of customModules) {
    const customSpec = runtimeModules.find((module) => module.id === customModule.id && module.type === "goho.custom.v1");
    if (!customSpec) throw new Error(`GOHO Custom runtime module '${customModule.id}' could not be created.`);
  }
  return { patch: rackPatch, customDefinitions };
}
