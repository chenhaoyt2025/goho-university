export const RACK_PATCH_FORMAT = "goho.rack-patch";
export const RACK_PATCH_VERSION = 3;
export const RACK_STORAGE_KEY = "goho.online-modular.rack-patch.v3";
export const LEGACY_RACK_STORAGE_KEYS = Object.freeze([
  "goho.online-modular.rack-patch.v2",
  "goho.online-modular.rack-patch.v1",
]);
export const LEGACY_RACK_STORAGE_KEY = LEGACY_RACK_STORAGE_KEYS[0];
export const CUSTOM_DEFINITION_FORMAT = "goho.custom-module";
export const CUSTOM_DEFINITION_VERSION = 2;
export const RACK_PORT_TYPES = Object.freeze(["audio.mono", "cv", "gate"]);

export const RACK_MODULES = Object.freeze({
  plaits: Object.freeze({
    id: "plaits-1", type: "mutable.plaits", label: "Mutable Instruments Plaits",
    outputs: Object.freeze({ out: "audio.mono", aux: "audio.mono" }),
  }),
  gift: Object.freeze({
    id: "gift-1", type: "mutable.beads", label: "GOHO GIFT · Beads",
    inputs: Object.freeze({ in_l: "audio.mono", in_r: "audio.mono" }),
    outputs: Object.freeze({ out_l: "audio.mono", out_r: "audio.mono" }),
  }),
  custom: Object.freeze({
    id: "custom-1", type: "goho.custom", label: "GOHO Custom",
    inputs: Object.freeze({ in: "audio.mono" }), outputs: Object.freeze({ out: "audio.mono" }),
  }),
  master: Object.freeze({
    id: "master-1", type: "stereo.master", label: "Stereo Master OUT",
    inputs: Object.freeze({ left: "audio.mono", right: "audio.mono" }),
  }),
});

export const RACK_MODULE_SPECS = Object.freeze({
  [RACK_MODULES.plaits.type]: Object.freeze({
    key: "plaits", label: "Plaits", fullName: "Mutable Instruments Plaits", hp: 12, category: "OSCILLATOR", row: "3u",
    runtime: "ready",
    inputs: Object.freeze({
      model: "cv", timbre_cv: "cv", fm: "cv", morph_cv: "cv", harmonics_cv: "cv",
      trig: "gate", level: "cv", v_oct: "cv",
    }),
    outputs: Object.freeze({ out: "audio.mono", aux: "audio.mono" }),
  }),
  [RACK_MODULES.custom.type]: Object.freeze({
    key: "custom", label: "GOHO Custom", fullName: "GOHO Custom", hp: 16, category: "GOHO DSP", row: "3u",
    runtime: "ready", inputs: Object.freeze({ in: "audio.mono" }), outputs: Object.freeze({ out: "audio.mono" }),
  }),
  "mutable.rings": Object.freeze({
    key: "rings", label: "Rings", fullName: "Mutable Instruments Rings", hp: 14, category: "RESONATOR", row: "3u",
    runtime: "ready",
    inputs: Object.freeze({
      frequency_cv: "cv", structure_cv: "cv", brightness_cv: "cv", damping_cv: "cv",
      position_cv: "cv", strum: "gate", v_oct: "cv", in: "audio.mono",
    }),
    outputs: Object.freeze({ odd: "audio.mono", even: "audio.mono" }),
  }),
  "mutable.clouds": Object.freeze({
    key: "clouds", label: "Clouds", fullName: "Mutable Instruments Clouds", hp: 18, category: "GRANULAR", row: "3u",
    runtime: "ready",
    inputs: Object.freeze({
      freeze: "gate", trigger: "gate", position_cv: "cv", size_cv: "cv", v_oct: "cv",
      blend_cv: "cv", in_l: "audio.mono", in_r: "audio.mono", density_cv: "cv", texture_cv: "cv",
    }),
    outputs: Object.freeze({ out_l: "audio.mono", out_r: "audio.mono" }),
  }),
  "mutable.warps": Object.freeze({
    key: "warps", label: "Warps", fullName: "Mutable Instruments Warps", hp: 10, category: "MODULATOR", row: "3u",
    runtime: "ready",
    inputs: Object.freeze({
      carrier_level_cv: "cv", modulator_level_cv: "cv", algorithm_cv: "cv", timbre_cv: "cv",
      carrier: "audio.mono", modulator: "audio.mono",
    }),
    outputs: Object.freeze({ out: "audio.mono", aux: "audio.mono" }),
  }),
  "mutable.beads": Object.freeze({
    key: "gift", label: "GOHO GIFT", fullName: "GOHO GIFT · Beads DSP", hp: 18, category: "GRANULAR", row: "3u",
    runtime: "ready",
    inputs: Object.freeze({
      position_cv: "cv", size_cv: "cv", v_oct: "cv", density_cv: "cv",
      shape_cv: "cv", time_cv: "cv", dry_wet_cv: "cv", reverb_cv: "cv",
      trigger: "gate", freeze: "gate", in_l: "audio.mono", in_r: "audio.mono",
    }),
    outputs: Object.freeze({ out_l: "audio.mono", out_r: "audio.mono" }),
  }),
  "mutable.marbles": Object.freeze({
    key: "marbles", label: "Marbles", fullName: "GOHO Marbles", hp: 18, category: "RANDOM / CV", row: "3u",
    runtime: "ready",
    inputs: Object.freeze({ t_clock: "gate", x_clock: "gate" }),
    outputs: Object.freeze({ t1: "gate", t2: "gate", t3: "gate", x1: "cv", x2: "cv", x3: "cv", y: "cv" }),
  }),
  [RACK_MODULES.master.type]: Object.freeze({
    key: "master", label: "Stereo Master", fullName: "Stereo Master OUT", hp: 16, category: "SYSTEM OUTPUT", row: "1u",
    runtime: "ready", inputs: Object.freeze({ left: "audio.mono", right: "audio.mono" }), outputs: Object.freeze({}),
  }),
});

export const RACK_CASE = Object.freeze({ hp: 104, hpPer3u: 25.3, hpPer1u: 7.8, gapHp: 1.5, masterHpStart: 88 });

export const PLAITS_PARAMETERS = Object.freeze({
  engine: Object.freeze({ min: 0, max: 23, step: 1, default: 2 }),
  pitch: Object.freeze({ min: 0, max: 127, step: 0.01, default: 57 }),
  harmonics: Object.freeze({ min: 0, max: 1, step: 0.001, default: 0.63 }),
  timbre: Object.freeze({ min: 0, max: 1, step: 0.001, default: 0.41 }),
  morph: Object.freeze({ min: 0, max: 1, step: 0.001, default: 0.72 }),
  harmonics_cv_amount: Object.freeze({ min: -1, max: 1, step: 0.001, default: 1 }),
  timbre_cv_amount: Object.freeze({ min: -1, max: 1, step: 0.001, default: 1 }),
  morph_cv_amount: Object.freeze({ min: -1, max: 1, step: 0.001, default: 1 }),
});

export const RACK_MODULE_PARAMETERS = Object.freeze({
  [RACK_MODULES.plaits.type]: PLAITS_PARAMETERS,
  "mutable.rings": Object.freeze({
    model: [0, 5, 0], polyphony: [1, 4, 1], pitch: [0, 127, 57], structure: [0, 1, 0.54],
    brightness: [0, 1, 0.68], damping: [0, 1, 0.35], position: [0, 1, 0.47],
    frequency_cv_amount: [-1, 1, 1], structure_cv_amount: [-1, 1, 1], brightness_cv_amount: [-1, 1, 1],
    damping_cv_amount: [-1, 1, 1], position_cv_amount: [-1, 1, 1],
  }),
  "mutable.clouds": Object.freeze({ mode: [0, 3, 0], position: [0, 1, 0.47], size: [0, 1, 0.28], pitch: [-48, 48, -5], density: [0, 1, 0.78], texture: [0, 1, 0.55], blend: [0, 1, 0.82], feedback: [0, 1, 0.12], reverb: [0, 1, 0.18], stereo_spread: [0, 1, 0.66] }),
  "mutable.warps": Object.freeze({ algorithm: [0, 1, 0.55], timbre: [0, 1, 0.61], carrier_level: [0, 1, 0.72], modulator_level: [0, 1, 0.84], carrier_shape: [0, 3, 0], note: [0, 120, 48] }),
  "mutable.marbles": Object.freeze({
    t_model: [0, 6, 0], t_range: [0, 2, 1], t_rate: [0, 1, 0.5], t_bias: [0, 1, 0.5],
    t_jitter: [0, 1, 0], deja_vu: [0, 1, 0], t_pulse_width: [0, 1, 0.5], t_pulse_width_std: [0, 1, 0],
    x_control_mode: [0, 2, 0], x_range: [0, 2, 2], x_spread: [0, 1, 0.5], x_bias: [0, 1, 0.5],
    x_steps: [0, 1, 0], y_range: [0, 2, 2], y_spread: [0, 1, 0.5],
    y_bias: [0, 1, 0.5], y_steps: [0, 1, 0], y_divider: [0, 1, 0.5], scale: [0, 5, 0],
  }),
  "mutable.beads": Object.freeze({
    freq: [-48, 48, 0], tone: [-1, 1, 0.5], env: [0, 1, 0.24],
    position: [0, 1, 0.5], size: [0, 1, 0.43], density: [0, 1, 0.82],
    t1: [-1, 1, 0.58], wet_dry: [0, 1, 0.4], width: [-1, 1, 0.55],
    t2: [-1, 1, 0.55], feedback: [0, 1, 0.18], reverb: [0, 1, 0.28],
    media: [0, 3, 3],
  }),
});

export const RACK_BOOLEAN_PARAMETERS = Object.freeze({
  "mutable.rings": Object.freeze(["internal_exciter"]),
  "mutable.clouds": Object.freeze(["freeze"]),
  "mutable.beads": Object.freeze(["freeze"]),
});
export const RACK_INTEGER_PARAMETERS = Object.freeze([
  "engine", "model", "polyphony", "mode", "carrier_shape", "media",
  "t_model", "t_range", "x_control_mode", "x_range", "y_range", "scale",
]);

export function getRackParameterSpec(moduleType, parameterId) {
  const spec = moduleType === RACK_MODULES.plaits.type
    ? PLAITS_PARAMETERS[parameterId]
    : RACK_MODULE_PARAMETERS[moduleType]?.[parameterId];
  if (Array.isArray(spec)) {
    return { min: spec[0], max: spec[1], defaultValue: spec[2], step: RACK_INTEGER_PARAMETERS.includes(parameterId) ? 1 : parameterId === "pitch" ? 0.1 : 0.001 };
  }
  if (spec && typeof spec === "object" && Number.isFinite(spec.min) && Number.isFinite(spec.max)) {
    return { min: spec.min, max: spec.max, defaultValue: spec.default, step: spec.step ?? (RACK_INTEGER_PARAMETERS.includes(parameterId) ? 1 : 0.001) };
  }
  return null;
}

const MIXER_INPUT_PORTS = Object.freeze(Object.fromEntries(Array.from({ length: 8 }, (_, index) => [`in${index + 1}`, "audio.mono"])));

export const CUSTOM_UNIT_DEFINITIONS = Object.freeze({
  "audio.input": Object.freeze({ ports: { inputs: {}, outputs: { out: "audio.mono" } }, params: {} }),
  "oscillator.basic": Object.freeze({
    ports: { inputs: {}, outputs: { out: "audio.mono" } },
    params: { frequency_hz: [20, 2000, 220], waveform: ["sine"] },
  }),
  "filter.lowpass": Object.freeze({
    ports: { inputs: { in: "audio.mono" }, outputs: { out: "audio.mono" } },
    params: { cutoff_hz: [20, 20000, 12000], resonance: [0, 1, 0.2] },
  }),
  "reverb.goho": Object.freeze({
    ports: { inputs: { in: "audio.mono" }, outputs: { out: "audio.mono" } },
    params: { mix: [0, 1, 0.3], decay: [0, 1, 0.55] },
  }),
  "gain.volume": Object.freeze({
    ports: { inputs: { in: "audio.mono" }, outputs: { out: "audio.mono" } },
    params: { gain: [0, 4, 1] },
  }),
  "mixer.average": Object.freeze({
    ports: { inputs: MIXER_INPUT_PORTS, outputs: { out: "audio.mono" } },
    params: { inputs: [2, 8, 2] },
  }),
  "audio.output": Object.freeze({ ports: { inputs: { in: "audio.mono" }, outputs: {} }, params: {} }),
});

const CUSTOM_NODE_LABELS = Object.freeze({
  "audio.input": "Audio IN",
  "oscillator.basic": "OSC",
  "filter.lowpass": "Filter",
  "reverb.goho": "Reverb",
  "gain.volume": "Gain",
  "mixer.average": "Mixer",
  "audio.output": "Audio OUT",
});

const copy = (value) => structuredClone(value);
const makeId = (prefix) => `${prefix}-${globalThis.crypto?.randomUUID?.().replaceAll("-", "").slice(0, 8) || Math.random().toString(16).slice(2, 10)}`;
const clamp = (value, min, max) => Math.min(max, Math.max(min, Number(value)));

function makeCustomNode(id, type, position) {
  const definition = CUSTOM_UNIT_DEFINITIONS[type];
  const params = {};
  for (const [key, range] of Object.entries(definition.params)) params[key] = Array.isArray(range) ? range.at(-1) : range[2];
  return { id, type, label: CUSTOM_NODE_LABELS[type], position: { ...position }, params };
}

function customEdge(id, fromNode, fromPort, toNode, toPort) {
  return { id, type: "audio.mono", from: { node_id: fromNode, port_id: fromPort }, to: { node_id: toNode, port_id: toPort } };
}

export function createDefaultCustomDefinition() {
  return {
    format: CUSTOM_DEFINITION_FORMAT,
    format_version: CUSTOM_DEFINITION_VERSION,
    graph_schema_version: 1,
    module_id: "goho.custom.user",
    label: "GOHO Custom",
    nodes: [
      makeCustomNode("audio-in", "audio.input", { x: 6, y: 42 }),
      makeCustomNode("filter-1", "filter.lowpass", { x: 32, y: 42 }),
      makeCustomNode("gain-1", "gain.volume", { x: 58, y: 42 }),
      makeCustomNode("audio-out", "audio.output", { x: 82, y: 42 }),
    ],
    connections: [
      customEdge("custom-edge-1", "audio-in", "out", "filter-1", "in"),
      customEdge("custom-edge-2", "filter-1", "out", "gain-1", "in"),
      customEdge("custom-edge-3", "gain-1", "out", "audio-out", "in"),
    ],
  };
}

export function migrateCustomDefinition(definition) {
  const next = copy(definition);
  if (!Array.isArray(next?.nodes)) return next;
  if (next.format_version === 1) {
    next.format_version = CUSTOM_DEFINITION_VERSION;
    next.graph_schema_version = 1;
  }
  for (const node of next.nodes) {
    if (node?.type === "filter.lowpass" && node.params && node.params.resonance === undefined) {
      node.params.resonance = 0.2;
    }
  }
  return next;
}

export function migrateRackPatch(patch) {
  const next = copy(patch);
  const sourceVersion = Number(next?.format_version || 0);
  if (sourceVersion === 1) {
    next.case = { hp: RACK_CASE.hp, zoom: 1 };
    next.modules = (next.modules || []).map((module) => {
      const spec = RACK_MODULE_SPECS[module.type];
      if (!spec) return module;
      if (module.id === RACK_MODULES.master.id) {
        return { ...module, row: "1u", hp_start: RACK_CASE.masterHpStart, position: undefined };
      }
      const oldX = Number(module.position?.x || 0);
      const oldY = Number(module.position?.y || 0);
      return {
        ...module,
        row: oldY >= 50 ? "bottom" : "top",
        hp_start: Math.max(0, Math.min(RACK_CASE.hp - spec.hp, Math.round(oldX * RACK_CASE.hp / 100))),
        position: undefined,
      };
    });
    next.modules = next.modules.map((module) => {
      const copyModule = { ...module };
      delete copyModule.position;
      return copyModule;
    });
  }
  next.format = RACK_PATCH_FORMAT;
  next.format_version = RACK_PATCH_VERSION;
  next.connections = (next.connections || []).map((edge) => ({ ...edge, type: edge?.type || "audio.mono" }));
  for (const module of next.modules || []) {
    if (module?.type === RACK_MODULES.custom.type && module.custom_definition) {
      module.custom_definition = migrateCustomDefinition(module.custom_definition);
    }
  }
  for (const module of next?.modules || []) {
    const ranges = RACK_MODULE_PARAMETERS[module.type];
    if (!ranges) continue;
    module.params ||= {};
    for (const key of Object.keys(ranges)) {
      const parameterSpec = getRackParameterSpec(module.type, key);
      if (!Number.isFinite(module.params[key])) module.params[key] = parameterSpec?.defaultValue;
    }
    for (const key of RACK_BOOLEAN_PARAMETERS[module.type] || []) {
      if (typeof module.params[key] !== "boolean") module.params[key] = key === "internal_exciter";
    }
  }
  next.case ||= { hp: RACK_CASE.hp, zoom: 1 };
  return next;
}

function rackEdge(id, fromModule, fromPort, toModule, toPort, type = "audio.mono") {
  return {
    id,
    type,
    from: { module_id: fromModule, port_id: fromPort },
    to: { module_id: toModule, port_id: toPort },
  };
}

export function createDefaultRackPatch() {
  return {
    format: RACK_PATCH_FORMAT,
    format_version: RACK_PATCH_VERSION,
    title: "Untitled System",
    case: { hp: RACK_CASE.hp, zoom: 1 },
    modules: [
      { id: RACK_MODULES.master.id, type: RACK_MODULES.master.type, row: "1u", hp_start: RACK_CASE.masterHpStart, params: { volume: 0.5 } },
    ],
    connections: [],
  };
}

function moduleDefaultParameters(type) {
  if (type === RACK_MODULES.plaits.type) return Object.fromEntries(Object.entries(PLAITS_PARAMETERS).map(([key, spec]) => [key, spec.default]));
  if (type === RACK_MODULES.custom.type) return {};
  if (type === RACK_MODULES.master.type) return { volume: 0.5 };
  const ranges = RACK_MODULE_PARAMETERS[type] || {};
  const params = Object.fromEntries(Object.entries(ranges).map(([key, range]) => [key, range[2]]));
  if (type === "mutable.rings") params.internal_exciter = true;
  if (type === "mutable.clouds") params.freeze = false;
  if (type === "mutable.beads") params.freeze = false;
  return params;
}

function findModuleId(patch, type) {
  return patch.modules.find((module) => module.type === type)?.id || null;
}

export function createRackModule(type, { id = null, row = "top", hpStart = null, customDefinition = null } = {}) {
  const spec = RACK_MODULE_SPECS[type];
  if (!spec || type === RACK_MODULES.master.type) throw new Error(`Module '${type}' is not available in the install library.`);
  const safeRow = spec.row === "3u" ? (row === "bottom" ? "bottom" : "top") : "1u";
  return {
    id: id || makeId(spec.key),
    type,
    row: safeRow,
    hp_start: Math.max(0, Math.min(RACK_CASE.hp - spec.hp, Math.round(Number(hpStart) || 0))),
    params: moduleDefaultParameters(type),
    ...(type === RACK_MODULES.custom.type ? { custom_definition: migrateCustomDefinition(customDefinition || createDefaultCustomDefinition()) } : {}),
  };
}

export function addRackModule(patch, type, { row = "top", hpStart = null } = {}) {
  const next = copy(patch);
  const spec = RACK_MODULE_SPECS[type];
  if (!spec || type === RACK_MODULES.master.type) throw new Error(`Module '${type}' cannot be installed from the library.`);
  const targetRow = row === "bottom" ? "bottom" : "top";
  const width = spec.hp;
  const firstCandidate = Number.isFinite(Number(hpStart)) ? Math.round(Number(hpStart)) : 0;
  const candidates = [...Array(RACK_CASE.hp - width + 1).keys()].sort((a, b) => Math.abs(a - firstCandidate) - Math.abs(b - firstCandidate));
  const start = candidates.find((candidate) => !next.modules.some((module) => module.row === targetRow
    && module.type !== RACK_MODULES.master.type
    && candidate < module.hp_start + RACK_MODULE_SPECS[module.type].hp
    && module.hp_start < candidate + width));
  if (start === undefined) throw new Error("No free HP space for this module in the selected row.");
  const suffix = next.modules.filter((module) => module.type === type).length + 1;
  const legacyId = ({ [RACK_MODULES.plaits.type]: RACK_MODULES.plaits.id, [RACK_MODULES.custom.type]: RACK_MODULES.custom.id })[type];
  const id = !legacyId || next.modules.some((module) => module.id === legacyId) ? makeId(spec.key) : legacyId;
  const instance = createRackModule(type, { id, row: targetRow, hpStart: start });
  if (suffix > 1 && instance.id === legacyId) instance.id = `${spec.key}-${suffix}`;
  next.modules.push(instance);
  next.title = "Untitled System";
  return next;
}

export function removeRackModule(patch, moduleId) {
  const next = copy(patch);
  const module = next.modules.find((entry) => entry.id === moduleId);
  if (!module) return next;
  if (module.type === RACK_MODULES.master.type) throw new Error("Stereo Master is fixed in the 1U row.");
  next.modules = next.modules.filter((entry) => entry.id !== moduleId);
  next.connections = next.connections.filter((edge) => edge.from.module_id !== moduleId && edge.to.module_id !== moduleId);
  return next;
}

export function createStereoDemoPatch(patch = createDefaultRackPatch()) {
  const next = copy(patch);
  if (!next.modules.some((module) => module.type === RACK_MODULES.plaits.type)) {
    Object.assign(next, addRackModule(next, RACK_MODULES.plaits.type, { row: "top", hpStart: 0 }));
  }
  if (!next.modules.some((module) => module.type === RACK_MODULES.custom.type)) {
    Object.assign(next, addRackModule(next, RACK_MODULES.custom.type, { row: "top", hpStart: 14 }));
  }
  const plaits = next.modules.find((module) => module.type === RACK_MODULES.plaits.type);
  const custom = next.modules.find((module) => module.type === RACK_MODULES.custom.type);
  next.title = "Plaits stereo demonstration";
  next.connections = next.connections.filter((edge) => !(edge.to.module_id === custom.id && edge.to.port_id === "in")
    && !(edge.to.module_id === RACK_MODULES.master.id && ["left", "right"].includes(edge.to.port_id)));
  next.connections.push(rackEdge(makeRackEdgeId(next), plaits.id, "out", custom.id, "in"));
  next.connections.push(rackEdge(makeRackEdgeId(next), custom.id, "out", RACK_MODULES.master.id, "left"));
  next.connections.push(rackEdge(makeRackEdgeId(next), plaits.id, "aux", RACK_MODULES.master.id, "right"));
  return next;
}

export function rackPortType(moduleType, direction, portId) {
  const module = RACK_MODULE_SPECS[moduleType];
  return module?.[direction]?.[portId] || null;
}

export function customPortType(nodeType, direction, portId, node = null) {
  if (nodeType === "mixer.average" && direction === "inputs") {
    const number = Number(String(portId).replace(/^in/, ""));
    return Number.isInteger(number) && number >= 1 && number <= Number(node?.params?.inputs || 2)
      ? "audio.mono" : null;
  }
  return CUSTOM_UNIT_DEFINITIONS[nodeType]?.ports?.[direction]?.[portId] || null;
}

export function customPorts(node, direction) {
  return Object.entries(CUSTOM_UNIT_DEFINITIONS[node?.type]?.ports?.[direction] || {})
    .filter(([id]) => node?.type !== "mixer.average" || direction !== "inputs" || Number(id.slice(2)) <= Number(node?.params?.inputs || 2))
    .map(([id, type]) => ({ id, type }));
}

export function validateCustomDefinition(definition) {
  const errors = [];
  if (definition?.format !== CUSTOM_DEFINITION_FORMAT || definition?.format_version !== CUSTOM_DEFINITION_VERSION || definition?.graph_schema_version !== 1) errors.push("Unsupported GOHO Custom Graph format.");
  if (!Array.isArray(definition?.nodes) || !Array.isArray(definition?.connections)) return { valid: false, errors: [...errors, "Custom definition needs nodes and connections."] };
  if (definition.nodes.length < 2 || definition.nodes.length > 32) errors.push("Custom Graph supports 2–32 nodes.");
  const nodeById = new Map();
  for (const node of definition.nodes) {
    if (!node || typeof node.id !== "string" || !node.id) errors.push("Every Custom DSP unit needs an ID.");
    else if (nodeById.has(node.id)) errors.push(`Duplicate Custom DSP unit ID '${node.id}'.`);
    else nodeById.set(node.id, node);
    if (!CUSTOM_UNIT_DEFINITIONS[node?.type]) { errors.push(`Unsupported Custom DSP unit '${node?.type}'.`); continue; }
    const specs = CUSTOM_UNIT_DEFINITIONS[node.type].params;
    for (const key of Object.keys(node.params || {})) if (!Object.hasOwn(specs, key)) errors.push(`${node.type} has unsupported parameter '${key}'.`);
    for (const [key, range] of Object.entries(specs)) {
      const value = node.params?.[key];
      if (typeof range[0] === "string") {
        if (!range.includes(value)) errors.push(`${node.type} ${key} is unsupported.`);
      } else if (!Number.isFinite(value) || value < range[0] || value > range[1]) errors.push(`${node.type} ${key} is outside its range.`);
    }
    if (node.type === "mixer.average" && !Number.isInteger(node.params?.inputs)) errors.push("Mixer input count must be a whole number.");
    if (!["audio.input", "audio.output"].includes(node.type)) {
      const { x, y } = node.position || {};
      if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || x > 100 || y < 0 || y > 100) errors.push(`${node.id} position must be within 0–100.`);
    }
  }
  const inputNode = [...nodeById.values()].filter((node) => node.type === "audio.input");
  const outputNode = [...nodeById.values()].filter((node) => node.type === "audio.output");
  if (inputNode.length !== 1 || inputNode[0]?.id !== "audio-in") errors.push("Custom module needs exactly one fixed Audio IN boundary.");
  if (outputNode.length !== 1 || outputNode[0]?.id !== "audio-out") errors.push("Custom module needs exactly one fixed Audio OUT boundary.");

  const incoming = new Map();
  const outgoing = new Map([...nodeById.keys()].map((id) => [id, []]));
  const incomingEdges = new Map([...nodeById.keys()].map((id) => [id, []]));
  const edgeIds = new Set();
  for (const edge of definition.connections) {
    if (!edge || typeof edge.id !== "string" || !edge.id || edgeIds.has(edge.id)) { errors.push("Custom connection IDs must be non-empty and unique."); continue; }
    edgeIds.add(edge.id);
    const from = nodeById.get(edge.from?.node_id);
    const to = nodeById.get(edge.to?.node_id);
    if (!from || !to) { errors.push(`Custom connection '${edge.id}' references a missing DSP unit.`); continue; }
    if (edge.type !== "audio.mono") errors.push(`Custom connection '${edge.id}' must be mono audio.`);
    if (!customPortType(from.type, "outputs", edge.from.port_id, from)) errors.push(`Custom connection '${edge.id}' starts at an invalid output.`);
    if (!customPortType(to.type, "inputs", edge.to.port_id, to)) errors.push(`Custom connection '${edge.id}' ends at an invalid input.`);
    if (customPortType(from.type, "outputs", edge.from.port_id, from) !== customPortType(to.type, "inputs", edge.to.port_id, to)) errors.push(`Custom connection '${edge.id}' has incompatible ports.`);
    const targetKey = `${edge.to.node_id}:${edge.to.port_id}`;
    if (incoming.has(targetKey)) errors.push(`Custom input '${targetKey}' can only have one cable.`);
    incoming.set(targetKey, edge);
    incomingEdges.get(to.id)?.push(edge);
    outgoing.get(from.id)?.push(to.id);
  }

  const visiting = new Set();
  const visited = new Set();
  const visit = (nodeId) => {
    if (visiting.has(nodeId)) return false;
    if (visited.has(nodeId)) return true;
    visiting.add(nodeId);
    for (const nextId of outgoing.get(nodeId) || []) if (!visit(nextId)) return false;
    visiting.delete(nodeId);
    visited.add(nodeId);
    return true;
  };
  for (const id of nodeById.keys()) if (!visit(id)) { errors.push("Custom audio routing cannot contain feedback loops."); break; }

  if (outputNode[0]) {
    const sourceIds = [...nodeById.values()].filter((node) => ["audio.input", "oscillator.basic"].includes(node.type)).map((node) => node.id);
    const reachable = new Set();
    const walk = (id) => { if (reachable.has(id)) return; reachable.add(id); for (const next of outgoing.get(id) || []) walk(next); };
    sourceIds.forEach(walk);
    if (!reachable.has(outputNode[0].id)) errors.push("A valid Custom route must connect Audio IN or OSC to Audio OUT.");
    const routeNodes = new Set();
    const walkBack = (id) => {
      if (routeNodes.has(id)) return;
      routeNodes.add(id);
      for (const edge of incomingEdges.get(id) || []) walkBack(edge.from.node_id);
    };
    walkBack(outputNode[0].id);
    for (const node of nodeById.values()) {
      if (!["audio.input", "audio.output"].includes(node.type) && (!routeNodes.has(node.id) || !reachable.has(node.id))) errors.push(`${node.label || node.id} is not on a valid Custom output route.`);
      if (node.type === "mixer.average" && (incomingEdges.get(node.id)?.length || 0) < 2) errors.push("Mixer needs at least two connected inputs.");
    }
  }
  return { valid: errors.length === 0, errors };
}

export function validateRackPatch(patch) {
  const errors = [];
  if (patch?.format !== RACK_PATCH_FORMAT || patch?.format_version !== RACK_PATCH_VERSION) errors.push("Unsupported Rack Patch format.");
  if (!Array.isArray(patch?.modules) || !Array.isArray(patch?.connections)) return { valid: false, errors: [...errors, "Rack Patch needs modules and connections."] };
  const modules = new Map();
  const rowOccupancy = new Map([["top", []], ["bottom", []]]);
  let masterCount = 0;
  for (const module of patch.modules) {
    if (!module || typeof module.id !== "string" || !module.id || modules.has(module.id)) { errors.push("Rack module IDs must be non-empty and unique."); continue; }
    modules.set(module.id, module);
    const spec = RACK_MODULE_SPECS[module.type];
    if (!spec) { errors.push(`Unknown Rack module type '${module.type}'.`); continue; }
    if (!Number.isInteger(module.hp_start) || module.hp_start < 0 || module.hp_start + spec.hp > RACK_CASE.hp) errors.push(`${module.id} HP position is outside the 104 HP case.`);
    if (module.type === RACK_MODULES.master.type) {
      masterCount++;
      if (module.row !== "1u" || module.hp_start !== RACK_CASE.masterHpStart) errors.push("Stereo Master must stay fixed at the far right of the 1U row.");
      if (!Number.isFinite(module.params?.volume) || module.params.volume < 0 || module.params.volume > 2) errors.push("Master Volume is outside 0–2.");
      continue;
    }
    if (module.row !== "top" && module.row !== "bottom") errors.push(`${module.id} must be installed in a 3U row.`);
    const occupants = rowOccupancy.get(module.row);
    if (occupants) {
      if (occupants.some((entry) => module.hp_start < entry.end && entry.start < module.hp_start + spec.hp)) errors.push(`${module.id} overlaps another module in the ${module.row} row.`);
      occupants.push({ start: module.hp_start, end: module.hp_start + spec.hp, id: module.id });
    }
    if (module.type === RACK_MODULES.plaits.type) {
      for (const [key, paramSpec] of Object.entries(PLAITS_PARAMETERS)) {
        const value = module.params?.[key];
        if (!Number.isFinite(value) || value < paramSpec.min || value > paramSpec.max || (paramSpec.step === 1 && !Number.isInteger(value))) errors.push(`${module.id} ${key} is outside its defined range.`);
      }
    } else if (module.type === RACK_MODULES.custom.type) {
      const customValidation = validateCustomDefinition(module.custom_definition);
      errors.push(...customValidation.errors.map((error) => `Custom: ${error}`));
    } else if (RACK_MODULE_PARAMETERS[module.type]) {
      for (const [key, [min, max]] of Object.entries(RACK_MODULE_PARAMETERS[module.type])) {
        const value = module.params?.[key];
        if (!Number.isFinite(value) || value < min || value > max
          || (RACK_INTEGER_PARAMETERS.includes(key) && !Number.isInteger(value))) {
          errors.push(`${module.id} ${key} is outside its defined range.`);
        }
      }
      for (const key of RACK_BOOLEAN_PARAMETERS[module.type] || []) {
        if (typeof module.params?.[key] !== "boolean") errors.push(`${module.id} ${key} must be true or false.`);
      }
    }
  }
  if (masterCount !== 1) errors.push("Rack must contain exactly one fixed Stereo Master OUT.");
  if (patch.case?.hp !== RACK_CASE.hp || !Number.isFinite(patch.case?.zoom) || patch.case.zoom < 0.55 || patch.case.zoom > 1.5) errors.push("Rack case dimensions or zoom are invalid.");

  const edgeIds = new Set();
  const connectedInputs = new Set();
  const adjacency = new Map([...modules.keys()].map((id) => [id, []]));
  for (const edge of patch.connections) {
    if (!edge || typeof edge.id !== "string" || !edge.id || edgeIds.has(edge.id)) { errors.push("Rack connection IDs must be non-empty and unique."); continue; }
    edgeIds.add(edge.id);
    const fromModule = modules.get(edge.from?.module_id);
    const toModule = modules.get(edge.to?.module_id);
    if (!fromModule || !toModule) { errors.push(`Rack connection '${edge.id}' references a missing module.`); continue; }
    const fromType = rackPortType(fromModule.type, "outputs", edge.from.port_id);
    const toType = rackPortType(toModule.type, "inputs", edge.to.port_id);
    if (!fromType || !toType) errors.push(`Rack connection '${edge.id}' uses an invalid port.`);
    if (RACK_MODULE_SPECS[fromModule.type]?.runtime !== "ready" || RACK_MODULE_SPECS[toModule.type]?.runtime !== "ready") errors.push(`Rack connection '${edge.id}' uses a module whose DSP handoff is pending.`);
    if (!RACK_PORT_TYPES.includes(edge.type) || edge.type !== fromType || edge.type !== toType) {
      errors.push(`Rack connection '${edge.id}' has incompatible ${edge.type || "unknown"} ports.`);
    }
    if (toModule.type === RACK_MODULES.master.type && edge.type !== "audio.mono") {
      errors.push(`Rack connection '${edge.id}' cannot carry control signals into Master.`);
    }
    const inputKey = `${edge.to.module_id}:${edge.to.port_id}`;
    if (connectedInputs.has(inputKey)) errors.push(`Rack input '${inputKey}' already has a cable.`);
    connectedInputs.add(inputKey);
    if (edge.from.module_id === edge.to.module_id) errors.push("A Rack cable cannot loop inside one finished module.");
    adjacency.get(fromModule.id)?.push(toModule.id);
  }
  const visiting = new Set();
  const visited = new Set();
  const visit = (id) => {
    if (visiting.has(id)) return false;
    if (visited.has(id)) return true;
    visiting.add(id);
    for (const nextId of adjacency.get(id) || []) if (!visit(nextId)) return false;
    visiting.delete(id); visited.add(id); return true;
  };
  for (const id of modules.keys()) if (!visit(id)) { errors.push("Rack routing cannot contain feedback loops."); break; }
  return { valid: errors.length === 0, errors };
}

const PLAITs_SAFE_PARAMETERS = PLAITS_PARAMETERS;

function makeRackEdgeId(patch) {
  let index = patch.connections.length + 1;
  let id = `rack-edge-${index}`;
  while (patch.connections.some((edge) => edge.id === id)) id = `rack-edge-${++index}`;
  return id;
}

export function connectRackPorts(patch, from, to, { replaceInput = false } = {}) {
  const next = copy(patch);
  const source = next.modules.find((module) => module.id === from.module_id);
  const target = next.modules.find((module) => module.id === to.module_id);
  const sourceType = source && rackPortType(source.type, "outputs", from.port_id);
  const targetType = target && rackPortType(target.type, "inputs", to.port_id);
  if (!sourceType || !targetType || sourceType !== targetType || !RACK_PORT_TYPES.includes(sourceType)) {
    throw new Error("Connect an audio, CV, or Gate output to the same type of input.");
  }
  if (target?.type === RACK_MODULES.master.type && sourceType !== "audio.mono") throw new Error("Master accepts audio only.");
  const occupied = next.connections.some((edge) => edge.to.module_id === to.module_id && edge.to.port_id === to.port_id);
  if (occupied && !replaceInput) throw new Error("That input already has a cable. Remove it before reconnecting.");
  if (occupied) next.connections = next.connections.filter((edge) => edge.to.module_id !== to.module_id || edge.to.port_id !== to.port_id);
  next.connections.push(rackEdge(makeRackEdgeId(next), from.module_id, from.port_id, to.module_id, to.port_id, sourceType));
  const result = validateRackPatch(next);
  if (!result.valid) throw new Error(result.errors[0]);
  return next;
}

export function disconnectRackConnection(patch, connectionId) {
  const next = copy(patch);
  next.connections = next.connections.filter((edge) => edge.id !== connectionId);
  return next;
}

export function moveRackModule(patch, moduleId, position) {
  const next = copy(patch);
  const module = next.modules.find((entry) => entry.id === moduleId);
  if (!module) throw new Error(`Rack module '${moduleId}' was not found.`);
  const spec = RACK_MODULE_SPECS[module.type];
  if (!spec || module.type === RACK_MODULES.master.type) throw new Error("Stereo Master is fixed in the 1U row.");
  if (position.row !== "top" && position.row !== "bottom") throw new Error("3U modules can only be installed in the upper or lower row.");
  const row = position.row;
  const hpStart = Math.round(clamp(position.hp_start, 0, RACK_CASE.hp - spec.hp));
  const overlap = next.modules.some((other) => other.id !== moduleId && other.row === row && other.type !== RACK_MODULES.master.type
    && hpStart < other.hp_start + RACK_MODULE_SPECS[other.type].hp && other.hp_start < hpStart + spec.hp);
  if (overlap) throw new Error("That HP space is occupied.");
  module.row = row;
  module.hp_start = hpStart;
  return next;
}

export function setRackParameter(patch, moduleId, parameterId, value) {
  const next = copy(patch);
  const module = next.modules.find((entry) => entry.id === moduleId);
  if (!module) throw new Error(`Rack module '${moduleId}' was not found.`);
  if (module.type === RACK_MODULES.plaits.type) {
    const spec = PLAITS_PARAMETERS[parameterId];
    if (!spec) throw new Error(`Unknown Plaits parameter '${parameterId}'.`);
    const normalized = clamp(value, spec.min, spec.max);
    module.params[parameterId] = spec.step === 1 ? Math.round(normalized) : normalized;
  } else if (module.type === RACK_MODULES.master.type && parameterId === "volume") module.params.volume = clamp(value, 0, 2);
  else if ((RACK_BOOLEAN_PARAMETERS[module.type] || []).includes(parameterId) && typeof value === "boolean") {
    if (RACK_MODULE_SPECS[module.type].runtime !== "ready") throw new Error(`${RACK_MODULE_SPECS[module.type].label} controls are waiting for its DSP handoff.`);
    module.params[parameterId] = value;
  }
  else if (RACK_MODULE_PARAMETERS[module.type]?.[parameterId]) {
    const { min, max } = getRackParameterSpec(module.type, parameterId);
    if (RACK_MODULE_SPECS[module.type].runtime !== "ready") throw new Error(`${RACK_MODULE_SPECS[module.type].label} controls are waiting for its frozen DSP handoff.`);
    const normalized = clamp(value, min, max);
    module.params[parameterId] = RACK_INTEGER_PARAMETERS.includes(parameterId) ? Math.round(normalized) : normalized;
  }
  else throw new Error(`Parameter '${parameterId}' cannot be changed on ${module.id}.`);
  return next;
}

export function resolveMasterRouting(patch) {
  const leftEdge = patch.connections.find((edge) => edge.to.module_id === RACK_MODULES.master.id && edge.to.port_id === "left");
  const rightEdge = patch.connections.find((edge) => edge.to.module_id === RACK_MODULES.master.id && edge.to.port_id === "right");
  if (!leftEdge && !rightEdge) return { state: "silent", left: null, right: null, volume: patch.modules.find((module) => module.id === RACK_MODULES.master.id)?.params?.volume ?? 0 };
  if (leftEdge && rightEdge) return {
    state: "stereo",
    left: { ...leftEdge.from },
    right: { ...rightEdge.from },
    volume: patch.modules.find((module) => module.id === RACK_MODULES.master.id)?.params?.volume ?? 0,
  };
  const mono = leftEdge || rightEdge;
  return {
    state: "mono-copy",
    left: { ...mono.from },
    right: { ...mono.from },
    volume: patch.modules.find((module) => module.id === RACK_MODULES.master.id)?.params?.volume ?? 0,
  };
}

export function validateRackPatchFile(value) {
  const patch = typeof value === "string" ? JSON.parse(value) : copy(value);
  const result = validateRackPatch(patch);
  if (!result.valid) throw new Error(result.errors.join(" "));
  return patch;
}

/** Convert the browser editor model to the program-side Rack Runtime v1 contract. */
export function compileRackRuntimeBundle(patch) {
  const validation = validateRackPatch(patch);
  if (!validation.valid) throw new Error(validation.errors.join(" "));
  const customModule = patch.modules.find((module) => module.type === RACK_MODULES.custom.type);
  const custom = customModule?.custom_definition || createDefaultCustomDefinition();
  const supportedRuntimeTypes = new Set(["audio.input", "filter.lowpass", "gain.volume", "audio.output"]);
  if (custom.nodes.some((node) => !supportedRuntimeTypes.has(node.type))) {
    throw new Error("GOHO Rack 008 only runs a linear Audio IN → Filter/Gain → Audio OUT Custom graph. This Patch is saved in the editor and awaits the unified Rack Runtime.");
  }
  const incomingCount = new Map(custom.nodes.map((node) => [node.id, 0]));
  const outgoingCount = new Map(custom.nodes.map((node) => [node.id, 0]));
  for (const edge of custom.connections) {
    incomingCount.set(edge.to.node_id, (incomingCount.get(edge.to.node_id) || 0) + 1);
    outgoingCount.set(edge.from.node_id, (outgoingCount.get(edge.from.node_id) || 0) + 1);
    if (edge.from.port_id !== "out" || edge.to.port_id !== "in") {
      throw new Error("GOHO Rack 008 cannot run this branched Custom graph; the saved Graph is unchanged.");
    }
  }
  if (custom.connections.length !== custom.nodes.length - 1
    || custom.nodes.some((node) => (node.type === "audio.input" ? incomingCount.get(node.id) !== 0 || outgoingCount.get(node.id) !== 1
      : node.type === "audio.output" ? incomingCount.get(node.id) !== 1 || outgoingCount.get(node.id) !== 0
        : incomingCount.get(node.id) !== 1 || outgoingCount.get(node.id) !== 1))) {
    throw new Error("GOHO Rack 008 cannot run branched or partially connected Custom graphs; the saved Graph is unchanged.");
  }
  const customDefinition = {
    schema: "goho.custom-definition.v1",
    definitionId: customModule?.definitionRef || custom.module_id,
    version: 1,
    ownership: "user-editable",
    ports: [
      { id: "audio.in", direction: "input", kind: "audio", channels: 1 },
      { id: "audio.out", direction: "output", kind: "audio", channels: 1 },
    ],
    nodes: custom.nodes.map((node) => ({
      id: node.id === "audio-in" ? "audio-input" : node.id === "audio-out" ? "audio-output" : node.id,
      type: node.type === "gain.volume" ? "gain" : node.type,
      ...(node.type === "filter.lowpass" ? { parameters: { cutoffHz: node.params.cutoff_hz, resonance: node.params.resonance } } : {}),
      ...(node.type === "gain.volume" ? { parameters: { gain: node.params.gain } } : {}),
    })),
    connections: custom.connections.map((edge) => ({
      from: edge.from.node_id === "audio-in" ? "audio-input" : edge.from.node_id === "audio-out" ? "audio-output" : edge.from.node_id,
      to: edge.to.node_id === "audio-in" ? "audio-input" : edge.to.node_id === "audio-out" ? "audio-output" : edge.to.node_id,
    })),
  };
  const toRuntimeModule = (module) => {
    if (module.type === RACK_MODULES.plaits.type) return {
      id: module.id,
      type: "mutable.plaits.original.v1",
      version: 1,
      parameters: {
        engine: module.params.engine,
        pitchSemitones: module.params.pitch,
        harmonics: module.params.harmonics,
        timbre: module.params.timbre,
        morph: module.params.morph,
      },
    };
    if (module.type === RACK_MODULES.custom.type) return {
      id: module.id,
      type: "goho.custom.v1",
      version: 1,
      definitionRef: customDefinition.definitionId,
    };
    if (module.type === RACK_MODULES.master.type) return { id: module.id, type: "system.master.stereo.v1", version: 1, parameters: { gain: module.params.volume } };
    return null;
  };
  const portToRuntime = (moduleId, portId) => {
    const module = patch.modules.find((entry) => entry.id === moduleId);
    if (module?.type === RACK_MODULES.custom.type) return portId === "in" ? "audio.in" : "audio.out";
    if (module?.type === RACK_MODULES.master.type) return portId === "left" ? "L" : "R";
    return portId;
  };
  return {
    patch: {
      schema: "goho.rack-patch.v1",
      patchId: patch.patch_id || "goho.rack.user.v1",
      sampleRate: 48000,
      modules: patch.modules.map(toRuntimeModule).filter(Boolean),
      connections: patch.connections.map((edge) => ({
        from: { module: edge.from.module_id, port: portToRuntime(edge.from.module_id, edge.from.port_id) },
        to: { module: edge.to.module_id, port: portToRuntime(edge.to.module_id, edge.to.port_id) },
      })),
    },
    customDefinition,
  };
}

export function updateCustomDefinition(patch, definition, moduleId = null) {
  const next = copy(patch);
  const validation = validateCustomDefinition(definition);
  if (!validation.valid) throw new Error(validation.errors.join(" "));
  const module = moduleId
    ? next.modules.find((entry) => entry.id === moduleId && entry.type === RACK_MODULES.custom.type)
    : next.modules.find((entry) => entry.type === RACK_MODULES.custom.type);
  if (!module) throw new Error("GOHO Custom is missing from this Rack Patch.");
  module.custom_definition = copy(definition);
  module.definitionRef = definition.module_id;
  return next;
}

export function setCustomParameter(definition, nodeId, parameterId, value) {
  const next = copy(definition);
  const node = next.nodes.find((entry) => entry.id === nodeId);
  const ranges = node && CUSTOM_UNIT_DEFINITIONS[node.type]?.params;
  const spec = ranges?.[parameterId];
  if (!node || !spec || !Array.isArray(spec)) throw new Error(`Unknown Custom parameter '${nodeId}:${parameterId}'.`);
  if (typeof spec[0] === "string") {
    if (!spec.includes(value)) throw new Error(`Unsupported Custom parameter value for '${parameterId}'.`);
    node.params[parameterId] = value;
  } else {
    const normalized = clamp(value, spec[0], spec[1]);
    if (node.type === "mixer.average" && parameterId === "inputs" && normalized < Number(node.params.inputs)) {
      const dropped = next.connections.some((edge) => edge.to.node_id === nodeId && Number(edge.to.port_id.slice(2)) > normalized);
      if (dropped) throw new Error("Unplug Mixer inputs above the new input count first.");
    }
    node.params[parameterId] = node.type === "mixer.average" && parameterId === "inputs" ? Math.round(normalized) : normalized;
  }
  return next;
}

export function moveCustomNode(definition, nodeId, position) {
  const next = copy(definition);
  const node = next.nodes.find((entry) => entry.id === nodeId);
  if (!node || ["audio.input", "audio.output"].includes(node.type)) throw new Error("Only internal DSP units can be moved.");
  node.position = { x: clamp(position.x, 0, 100), y: clamp(position.y, 0, 100) };
  return next;
}

export function addCustomProcessor(definition, type) {
  if (!CUSTOM_UNIT_DEFINITIONS[type] || ["audio.input", "audio.output"].includes(type)) throw new Error(`Custom processor '${type}' is unavailable.`);
  const next = copy(definition);
  if (next.nodes.length >= 32) throw new Error("Custom supports up to 32 DSP units.");
  const prefix = ({ "filter.lowpass": "filter", "gain.volume": "gain", "reverb.goho": "reverb", "oscillator.basic": "osc", "mixer.average": "mixer" })[type];
  const index = next.nodes.filter((node) => node.type === type).length + 1;
  let id = `${prefix}-${index}`;
  while (next.nodes.some((node) => node.id === id)) id = makeId(prefix);
  next.nodes.push(makeCustomNode(id, type, { x: 48, y: Math.min(88, 22 + (next.nodes.length - 2) * 8) }));
  return next;
}

export function connectCustomPorts(definition, from, to, { replaceInput = false } = {}) {
  const next = copy(definition);
  const source = next.nodes.find((node) => node.id === from.node_id);
  const target = next.nodes.find((node) => node.id === to.node_id);
  const sourceType = source && customPortType(source.type, "outputs", from.port_id, source);
  const targetType = target && customPortType(target.type, "inputs", to.port_id, target);
  if (!sourceType || !targetType || sourceType !== targetType) throw new Error("Connect a mono audio output to a matching mono audio input.");
  const occupied = next.connections.some((edge) => edge.to.node_id === to.node_id && edge.to.port_id === to.port_id);
  if (occupied && !replaceInput) throw new Error("That Custom input already has a cable. Remove it before reconnecting.");
  if (occupied) next.connections = next.connections.filter((edge) => edge.to.node_id !== to.node_id || edge.to.port_id !== to.port_id);
  if (from.node_id === to.node_id) throw new Error("A DSP unit cannot connect to itself.");
  const reaches = (startId, targetId, seen = new Set()) => {
    if (startId === targetId) return true;
    if (seen.has(startId)) return false;
    seen.add(startId);
    return next.connections.some((edge) => edge.from.node_id === startId && reaches(edge.to.node_id, targetId, seen));
  };
  if (reaches(to.node_id, from.node_id)) throw new Error("Custom audio routing cannot contain feedback loops.");
  next.connections.push(customEdge(makeId("custom-edge"), from.node_id, from.port_id, to.node_id, to.port_id));
  return next;
}

export function disconnectCustomConnection(definition, connectionId) {
  const next = copy(definition);
  next.connections = next.connections.filter((edge) => edge.id !== connectionId);
  return next;
}

export function removeCustomProcessor(definition, nodeId) {
  const next = copy(definition);
  const node = next.nodes.find((entry) => entry.id === nodeId);
  if (!node || ["audio.input", "audio.output"].includes(node.type)) throw new Error("Only an internal DSP unit can be removed.");
  const incoming = next.connections.filter((edge) => edge.to.node_id === nodeId);
  const outgoing = next.connections.filter((edge) => edge.from.node_id === nodeId);
  next.connections = next.connections.filter((edge) => edge.from.node_id !== nodeId && edge.to.node_id !== nodeId);
  if (incoming.length === 1 && outgoing.length === 1) {
    try {
      return connectCustomPorts({ ...next, nodes: next.nodes.filter((entry) => entry.id !== nodeId) },
        incoming[0].from, outgoing[0].to, { replaceInput: true });
    } catch { /* Keep a removed node disconnected if a bypass would be invalid. */ }
  }
  next.nodes = next.nodes.filter((entry) => entry.id !== nodeId);
  return next;
}
