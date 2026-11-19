const groupByModuleId = Object.freeze({
  "oscillator.basic": "source",
  "filter.lowpass": "effect",
  "reverb.goho": "effect",
  "gain.volume": "post_merge"
});

const typeByModuleId = Object.freeze({
  "oscillator.basic": "oscillator",
  "filter.lowpass": "filter",
  "reverb.goho": "reverb",
  "gain.volume": "master"
});

const typeLabels = Object.freeze({
  "oscillator.basic": "OSC",
  "filter.lowpass": "Filter",
  "reverb.goho": "Reverb",
  "gain.volume": "Master Volume"
});

const parameterLabels = Object.freeze({
  frequency_hz: "Frequency",
  waveform: "Waveform",
  cutoff_hz: "Cutoff",
  resonance: "Resonance",
  mix: "Mix",
  decay: "Decay",
  gain: "Gain"
});

export const PARAMETER_IDS = Object.freeze({
  frequency: "goho.native.oscillator.basic.frequency_hz",
  waveform: "goho.native.oscillator.basic.waveform",
  cutoff: "goho.native.filter.lowpass.cutoff_hz",
  resonance: "goho.native.filter.lowpass.resonance",
  reverbMix: "goho.enhanced.reverb.goho.mix",
  reverbDecay: "goho.enhanced.reverb.goho.decay",
  gain: "goho.native.gain.volume.gain"
});

function fallbackParameter(parameterId, protocolParameterKey, fields) {
  return { parameterId, protocolParameterKey, ...fields };
}

function parameterSpec(parameter, module) {
  const key = parameter.protocol_parameter_key;
  const numeric = parameter.data_type === "float32" || parameter.data_type === "int32";
  return {
    parameterId: parameter.parameter_id,
    protocolParameterKey: key,
    moduleId: module.module_id,
    implementationId: module.implementation_id,
    moduleVersion: module.module_version,
    label: parameterLabels[key] || key,
    kind: numeric ? "number" : "choice",
    min: parameter.minimum,
    max: parameter.maximum,
    step: numeric && parameter.data_type === "float32" && parameter.maximum <= 1 ? 0.01 : 1,
    unit: parameter.unit,
    editorDefault: parameter.default,
    curve: parameter.mapping_curve === "discrete" ? "linear" : parameter.mapping_curve,
    mappingCurve: parameter.mapping_curve,
    percent: key === "mix" || key === "gain",
    options: parameter.data_type === "enum" ? [...parameter.enum_values] : [],
    runtimeMutable: parameter.runtime_mutable,
    hardwareMappable: parameter.hardware_mappable,
    targetSupport: [...parameter.target_support]
  };
}

function fallbackNode({ moduleId, implementationId, moduleVersion, type, group, description, ports, parameters }) {
  return Object.freeze({
    moduleId,
    implementationId,
    moduleVersion,
    type,
    group,
    hardwareType: moduleId,
    runtimeStatus: "catalog-contract-v2",
    description,
    ports: Object.freeze(ports),
    parameters: Object.freeze(parameters)
  });
}

export const HARDWARE_SCHEMA = Object.freeze({
  schemaVersion: 1,
  sampleRateHz: 48000,
  boardId: "GOHO-H743",
  maxMessageBytes: 2048,
  maxBranchEffects: 2,
  maxPostMergeEffects: 2,
  maxFilters: 3,
  maxReverbs: 3,
  nodes: Object.freeze({
    oscillator: fallbackNode({
      moduleId: "oscillator.basic",
      implementationId: "goho.native.sine_oscillator.v1",
      moduleVersion: "0.1.0",
      type: "OSC",
      group: "source",
      description: "Fixed mono source; Graph Schema v1 permits sine only.",
      ports: { inputs: [], outputs: [{ id: "out", type: "audio.mono" }] },
      parameters: {
        [PARAMETER_IDS.frequency]: fallbackParameter(PARAMETER_IDS.frequency, "frequency_hz", {
          label: "Frequency", kind: "number", min: 20, max: 2000, step: 1, unit: "Hz", editorDefault: 220, curve: "log", mappingCurve: "log", runtimeMutable: true, hardwareMappable: true, targetSupport: ["web_wasm", "h743_graph_v1"]
        }),
        [PARAMETER_IDS.waveform]: fallbackParameter(PARAMETER_IDS.waveform, "waveform", {
          label: "Waveform", kind: "choice", min: null, max: null, step: 1, unit: "", editorDefault: "sine", curve: "linear", mappingCurve: "discrete", percent: false, options: ["sine"], runtimeMutable: false, hardwareMappable: false, targetSupport: ["web_wasm", "h743_graph_v1"]
        })
      }
    }),
    filter: fallbackNode({
      moduleId: "filter.lowpass",
      implementationId: "goho.native.biquad_lowpass.v1",
      moduleVersion: "0.1.0",
      type: "Filter",
      group: "effect",
      description: "GOHO Graph Schema v1 low-pass filter.",
      ports: { inputs: [{ id: "in", type: "audio.mono" }], outputs: [{ id: "out", type: "audio.mono" }] },
      parameters: {
        [PARAMETER_IDS.cutoff]: fallbackParameter(PARAMETER_IDS.cutoff, "cutoff_hz", {
          label: "Cutoff", kind: "number", min: 20, max: 20000, step: 1, unit: "Hz", editorDefault: 3000, curve: "log", mappingCurve: "log", runtimeMutable: true, hardwareMappable: true, targetSupport: ["web_wasm", "h743_graph_v1"]
        }),
        [PARAMETER_IDS.resonance]: fallbackParameter(PARAMETER_IDS.resonance, "resonance", {
          label: "Resonance", kind: "number", min: 0, max: 1, step: 0.01, unit: "", editorDefault: 0.2, curve: "linear", mappingCurve: "linear", runtimeMutable: true, hardwareMappable: true, targetSupport: ["web_wasm", "h743_graph_v1"]
        })
      }
    }),
    reverb: fallbackNode({
      moduleId: "reverb.goho",
      implementationId: "goho.enhanced.shared_bennu_reverb.v1",
      moduleVersion: "0.1.0",
      type: "Reverb",
      group: "effect",
      description: "Shared GOHO Bennu reverb; decay is normalized from 0 to 1.",
      ports: { inputs: [{ id: "in", type: "audio.mono" }], outputs: [{ id: "out", type: "audio.mono" }] },
      parameters: {
        [PARAMETER_IDS.reverbMix]: fallbackParameter(PARAMETER_IDS.reverbMix, "mix", {
          label: "Mix", kind: "number", min: 0, max: 1, step: 0.01, unit: "%", editorDefault: 0.3, curve: "linear", mappingCurve: "linear", percent: true, runtimeMutable: true, hardwareMappable: true, targetSupport: ["web_wasm", "h743_graph_v1"]
        }),
        [PARAMETER_IDS.reverbDecay]: fallbackParameter(PARAMETER_IDS.reverbDecay, "decay", {
          label: "Decay", kind: "number", min: 0, max: 1, step: 0.01, unit: "", editorDefault: 0.55, curve: "linear", mappingCurve: "linear", runtimeMutable: true, hardwareMappable: true, targetSupport: ["web_wasm", "h743_graph_v1"]
        })
      }
    }),
    master: fallbackNode({
      moduleId: "gain.volume",
      implementationId: "goho.native.linear_master_gain.v1",
      moduleVersion: "0.1.0",
      type: "Master Volume",
      group: "post_merge",
      description: "Final linear gain after Merge.",
      ports: { inputs: [{ id: "in", type: "audio.mono" }], outputs: [{ id: "out", type: "audio.mono" }] },
      parameters: {
        [PARAMETER_IDS.gain]: fallbackParameter(PARAMETER_IDS.gain, "gain", {
          label: "Gain", kind: "number", min: 0, max: 1, step: 0.01, unit: "%", editorDefault: 0.75, curve: "linear", mappingCurve: "linear", percent: true, runtimeMutable: true, hardwareMappable: true, targetSupport: ["web_wasm", "h743_graph_v1"]
        })
      }
    })
  })
});

export const NODE_DEFINITIONS = Object.fromEntries(Object.entries(HARDWARE_SCHEMA.nodes).map(([type, node]) => [type, {
  ...node,
  parameters: Object.fromEntries(Object.entries(node.parameters).map(([parameterId, spec]) => [parameterId, { ...spec }]))
}]));

export function getParameterDefinition(type, parameterIdOrProtocolKey) {
  const parameters = NODE_DEFINITIONS[type]?.parameters || {};
  if (parameters[parameterIdOrProtocolKey]) return parameters[parameterIdOrProtocolKey];
  return Object.values(parameters).find((parameter) => parameter.protocolParameterKey === parameterIdOrProtocolKey) || null;
}

export function resolveParameterId(type, parameterIdOrProtocolKey) {
  return getParameterDefinition(type, parameterIdOrProtocolKey)?.parameterId || null;
}

function localPort(port) {
  return {
    id: port.port_id === "audio_in" ? "in" : port.port_id === "audio_out" ? "out" : port.port_id,
    type: port.signal_type === "audio" && port.channels === 1 ? "audio.mono" : `${port.signal_type}${port.channels > 1 ? `.${port.channels}` : ""}`
  };
}

export function installModuleCatalog(catalog, { runtimeVerified = false } = {}) {
  const modules = new Map(catalog.modules.map((module) => [module.module_id, module]));
  for (const [moduleId, type] of Object.entries(typeByModuleId)) {
    const source = modules.get(moduleId);
    if (!source || source.status !== "implemented") continue;
    const base = HARDWARE_SCHEMA.nodes[type];
    NODE_DEFINITIONS[type] = {
      ...base,
      type: typeLabels[moduleId],
      group: groupByModuleId[moduleId],
      moduleVersion: source.module_version,
      implementationId: source.implementation_id,
      runtimeStatus: runtimeVerified ? "manifest-verified-catalog-v2-goho-web-dsp-abi-v1" : "catalog-v2-runtime-pending",
      description: source.processing_characteristics.notes || source.processing_characteristics.block_behavior,
      ports: { inputs: source.inputs.map(localPort), outputs: source.outputs.map(localPort) },
      parameters: Object.fromEntries(source.parameters.map((parameter) => [parameter.parameter_id, parameterSpec(parameter, source)])),
      catalog: {
        moduleId: source.module_id,
        implementationId: source.implementation_id,
        moduleVersion: source.module_version,
        version: source.version,
        name: source.name,
        category: source.category,
        sourceRevision: source.source_revision,
        license: source.license,
        capabilities: [...source.capabilities],
        targetSupport: [...source.target_support],
        estimatedMemory: structuredClone(source.estimated_memory),
        processing: structuredClone(source.processing_characteristics)
      }
    };
  }
  return NODE_DEFINITIONS;
}

export const MODULE_LIBRARY_STATUS = Object.freeze({
  source: "GOHO Online module catalog v2",
  dspCatalog: "catalog-v2",
  wasmRuntime: "manifest-gated-goho-web-dsp-abi-v1",
  playable: true
});
