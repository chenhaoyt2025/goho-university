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
  cutoff_hz: "Cutoff",
  resonance: "Resonance",
  mix: "Mix",
  decay: "Decay",
  gain: "Gain"
});

function parameterSpec(parameter) {
  const key = parameter.protocol_parameter_key;
  const percent = key === "mix" || key === "gain";
  return {
    label: parameterLabels[key] || key,
    kind: parameter.data_type === "float32" || parameter.data_type === "int32" ? "number" : "choice",
    min: parameter.range.min,
    max: parameter.range.max,
    step: parameter.data_type === "float32" && parameter.range.max <= 1 ? 0.01 : 1,
    unit: key === "frequency_hz" || key === "cutoff_hz" ? "Hz" : "",
    editorDefault: parameter.default,
    curve: key === "frequency_hz" || key === "cutoff_hz" ? "log" : "linear",
    percent,
    options: parameter.data_type === "enum" ? parameter.enum_values : []
  };
}

function localPort(port) {
  return {
    id: port.port_id === "audio_in" ? "in" : port.port_id === "audio_out" ? "out" : port.port_id,
    type: port.signal_type === "audio" && port.channels === 1 ? "audio.mono" : `${port.signal_type}${port.channels > 1 ? `.${port.channels}` : ""}`
  };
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
    oscillator: Object.freeze({
      moduleId: "oscillator.basic",
      type: "OSC",
      group: "source",
      hardwareType: "oscillator.basic",
      implementationId: "goho.native.sine_oscillator.v1",
      runtimeStatus: "implemented-in-goho-web-dsp-abi-v1",
      description: "Fixed mono source; Graph Schema v1 permits sine only.",
      ports: Object.freeze({ inputs: [], outputs: [{ id: "out", type: "audio.mono" }] }),
      parameters: Object.freeze({
        frequency_hz: Object.freeze({ label: "Frequency", kind: "number", min: 20, max: 2000, step: 1, unit: "Hz", editorDefault: 220, curve: "log" }),
        waveform: Object.freeze({ label: "Waveform", kind: "choice", options: ["sine"], editorDefault: "sine" })
      })
    }),
    filter: Object.freeze({
      moduleId: "filter.lowpass",
      type: "Filter",
      group: "effect",
      hardwareType: "filter.lowpass",
      implementationId: "goho.native.biquad_lowpass.v1",
      runtimeStatus: "implemented-in-goho-web-dsp-abi-v1",
      description: "GOHO Graph Schema v1 low-pass filter.",
      ports: Object.freeze({ inputs: [{ id: "in", type: "audio.mono" }], outputs: [{ id: "out", type: "audio.mono" }] }),
      parameters: Object.freeze({
        cutoff_hz: Object.freeze({ label: "Cutoff", kind: "number", min: 20, max: 20000, step: 1, unit: "Hz", editorDefault: 3000, curve: "log" }),
        resonance: Object.freeze({ label: "Resonance", kind: "number", min: 0, max: 1, step: 0.01, unit: "", editorDefault: 0.2, curve: "linear" })
      })
    }),
    reverb: Object.freeze({
      moduleId: "reverb.goho",
      type: "Reverb",
      group: "effect",
      hardwareType: "reverb.goho",
      implementationId: "goho.enhanced.shared_bennu_reverb.v1",
      runtimeStatus: "implemented-in-goho-web-dsp-abi-v1",
      description: "Shared GOHO Bennu reverb; decay is normalized from 0 to 1.",
      ports: Object.freeze({ inputs: [{ id: "in", type: "audio.mono" }], outputs: [{ id: "out", type: "audio.mono" }] }),
      parameters: Object.freeze({
        mix: Object.freeze({ label: "Mix", kind: "number", min: 0, max: 1, step: 0.01, unit: "%", editorDefault: 0.3, curve: "linear", percent: true }),
        decay: Object.freeze({ label: "Decay", kind: "number", min: 0, max: 1, step: 0.01, unit: "", editorDefault: 0.55, curve: "linear" })
      })
    }),
    master: Object.freeze({
      moduleId: "gain.volume",
      type: "Master Volume",
      group: "post_merge",
      hardwareType: "gain.volume",
      implementationId: "goho.native.linear_master_gain.v1",
      runtimeStatus: "implemented-in-goho-web-dsp-abi-v1",
      description: "Final linear gain after Merge.",
      ports: Object.freeze({ inputs: [{ id: "in", type: "audio.mono" }], outputs: [{ id: "out", type: "audio.mono" }] }),
      parameters: Object.freeze({
        gain: Object.freeze({ label: "Gain", kind: "number", min: 0, max: 1, step: 0.01, unit: "%", editorDefault: 0.75, curve: "linear", percent: true })
      })
    })
  })
});

export const NODE_DEFINITIONS = Object.fromEntries(Object.entries(HARDWARE_SCHEMA.nodes).map(([type, node]) => [type, { ...node, parameters: { ...node.parameters } }]));

export function installModuleCatalog(catalog) {
  const modules = new Map(catalog.modules.map((module) => [module.module_id, module]));
  for (const [moduleId, type] of Object.entries(typeByModuleId)) {
    const source = modules.get(moduleId);
    if (!source || source.status !== "implemented") continue;
    const base = HARDWARE_SCHEMA.nodes[type];
    NODE_DEFINITIONS[type] = {
      ...base,
      type: typeLabels[moduleId],
      group: groupByModuleId[moduleId],
      implementationId: source.implementation_id,
      runtimeStatus: "catalogued-wasm-artifact-pending",
      description: source.processing_characteristics.notes || source.processing_characteristics.block_behavior,
      ports: { inputs: source.inputs.map(localPort), outputs: source.outputs.map(localPort) },
      parameters: Object.fromEntries(source.parameters.map((parameter) => [parameter.protocol_parameter_key, parameterSpec(parameter)])),
      catalog: {
        moduleId: source.module_id,
        implementationId: source.implementation_id,
        name: source.name,
        version: source.version,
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
  source: "GOHO Online module catalog v1",
  dspCatalog: "loaded-from-program-handoff",
  wasmRuntime: "manifest-verified-goho-web-dsp-abi-v1",
  playable: true
});
