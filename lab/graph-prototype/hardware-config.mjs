import { HARDWARE_SCHEMA, getParameterDefinition, PARAMETER_IDS } from "./module-catalog.mjs";
import { validateLocalDraft } from "./graph-model.mjs";

const NODE_IDS = Object.freeze({ oscillator: "oscillator.basic", filter: "filter.lowpass", reverb: "reverb.goho", master: "gain.volume" });
const SAFE_ID = /^[A-Za-z0-9._-]{1,23}$/;

const nodeConfig = (node) => {
  const params = {};
  for (const [parameterId, value] of Object.entries(node.params || {})) {
    const definition = getParameterDefinition(node.type, parameterId);
    if (definition) params[definition.protocolParameterKey] = value;
  }
  if (node.type === "oscillator" && !Object.hasOwn(params, "waveform")) params.waveform = "sine";
  return { id: node.id, type: NODE_IDS[node.type], params };
};

function getAllNodes(draft) {
  return [draft.source, ...draft.chain_a, ...draft.chain_b, ...draft.post_merge];
}

export function validateHardwareDraft(draft, registry, capabilities) {
  const errors = [...validateLocalDraft(draft).errors];
  const schema = HARDWARE_SCHEMA;
  if (!registry || registry.board_id !== schema.boardId) errors.push("GOHO hardware control registry is missing or has the wrong board_id.");
  if (!capabilities || !Array.isArray(capabilities.nodes) || !Array.isArray(capabilities.parameters)) errors.push("Read GOHO GET_CAPABILITIES before building a hardware config.");
  const supportedNodes = new Set(capabilities?.nodes || []);
  const supportedParameters = new Set(capabilities?.parameters || []);
  const allNodes = getAllNodes(draft);
  const ids = new Set();
  for (const node of allNodes) {
    if (!SAFE_ID.test(node.id)) errors.push(`Node ID '${node.id}' must be 1–23 ASCII letters, digits, '.', '_' or '-'.`);
    if (ids.has(node.id)) errors.push(`Duplicate node ID '${node.id}'.`);
    ids.add(node.id);
    const canonicalType = NODE_IDS[node.type];
    if (!canonicalType || !supportedNodes.has(canonicalType)) errors.push(`Node '${node.id}' (${node.type}) is not supported by the connected device.`);
    const definition = HARDWARE_SCHEMA.nodes[node.type];
    if (!definition) continue;
    for (const [stableParameterId, spec] of Object.entries(definition.parameters)) {
      // The current firmware advertises waveform support through the node
      // schema (fixed to sine) but omits it from the adjustable parameter list.
      const protocolKey = spec.protocolParameterKey;
      if (protocolKey !== "waveform" && !supportedParameters.has(protocolKey)) errors.push(`Device does not advertise parameter '${protocolKey}'.`);
      const value = node.params?.[stableParameterId];
      if (spec.kind === "number" && (!Number.isFinite(value) || value < spec.min || value > spec.max)) errors.push(`${node.type}.${protocolKey} is outside ${spec.min}–${spec.max}.`);
      if (spec.kind === "choice" && !spec.options.includes(value)) errors.push(`${node.type}.${protocolKey} value '${value}' is unsupported.`);
    }
  }
  if (draft.source?.params?.[PARAMETER_IDS.waveform] !== "sine") errors.push("GOHO Graph Schema v1 supports sine only for the hardware OSC.");
  if (draft.chain_a.length > schema.maxBranchEffects || draft.chain_b.length > schema.maxBranchEffects) errors.push("Each hardware branch supports at most two effects.");
  for (const [name, nodes] of [["Chain A", draft.chain_a], ["Chain B", draft.chain_b]]) {
    const types = nodes.map((node) => node.type);
    if (new Set(types).size !== types.length) errors.push(`${name} can contain at most one Filter and one Reverb.`);
  }
  if (draft.post_merge.length > schema.maxPostMergeEffects + 1) errors.push("Post-Merge supports at most two effects plus Master Volume.");
  if (draft.post_merge.at(-1)?.type !== "master" || draft.post_merge.filter((node) => node.type === "master").length !== 1) errors.push("Exactly one Master Volume must be the final Post-Merge node.");
  if (draft.post_merge.slice(0, -1).some((node) => !["filter", "reverb"].includes(node.type))) errors.push("Only Filter and Reverb may appear before the final Master Volume.");
  if (allNodes.filter((node) => node.type === "filter").length > schema.maxFilters) errors.push("Hardware supports at most three Filters in one graph.");
  if (allNodes.filter((node) => node.type === "reverb").length > schema.maxReverbs) errors.push("Hardware supports at most three Reverbs in one graph.");
  if (draft.mappings?.length) {
    const validControls = new Set((registry?.potentiometers || []).map((control) => control.control_id));
    const deviceControls = new Set((capabilities?.controls || []).map((control) => control.id));
    const usedControl = new Set();
    const usedParameter = new Set();
    for (const mapping of draft.mappings) {
      const target = `${mapping.node_id}:${mapping.parameter_id}`;
      if (!validControls.has(mapping.control_id) || !deviceControls.has(mapping.control_id)) errors.push(`Mapping control '${mapping.control_id}' is not registered and advertised by this device.`);
      if (usedControl.has(mapping.control_id) || usedParameter.has(target)) errors.push("Hardware mappings must be one-to-one.");
      usedControl.add(mapping.control_id);
      usedParameter.add(target);
      const node = allNodes.find((item) => item.id === mapping.node_id);
      const spec = node && HARDWARE_SCHEMA.nodes[node.type]?.parameters[mapping.parameter_id];
      if (!spec || spec.kind !== "number") errors.push(`Mapping target '${target}' is not a supported continuous parameter.`);
      if (!Number.isFinite(mapping.input_min) || !Number.isFinite(mapping.input_max) || mapping.input_min < 0 || mapping.input_max > 1 || mapping.input_min >= mapping.input_max) errors.push(`Mapping '${mapping.control_id}' has an invalid input range.`);
      if (!Number.isFinite(mapping.output_min) || !Number.isFinite(mapping.output_max) || mapping.output_min >= mapping.output_max) errors.push(`Mapping '${mapping.control_id}' has an invalid output range.`);
      if (spec?.kind === "number" && (mapping.output_min < spec.min || mapping.output_max > spec.max)) errors.push(`Mapping '${mapping.control_id}' output range exceeds the target parameter range.`);
      if (!['linear', 'log'].includes(mapping.curve) || (mapping.curve === 'log' && (mapping.output_min <= 0 || mapping.output_max <= 0))) errors.push(`Mapping '${mapping.control_id}' has an invalid curve.`);
      if (typeof mapping.invert !== "boolean") errors.push(`Mapping '${mapping.control_id}' needs an explicit invert setting.`);
    }
  }
  return { valid: errors.length === 0, errors };
}

function createGraphConfig(draft, mappings) {
  return {
    schema_version: HARDWARE_SCHEMA.schemaVersion,
    sample_rate_hz: HARDWARE_SCHEMA.sampleRateHz,
    source: nodeConfig(draft.source),
    parallel: {
      merge: "average",
      chain_a: draft.chain_a.map(nodeConfig),
      chain_b: draft.chain_b.map(nodeConfig)
    },
    post_merge: draft.post_merge.map(nodeConfig),
    mappings
  };
}

export function createGohoDspGraphV1(draft) {
  const validation = validateLocalDraft(draft);
  const supported = new Set(Object.keys(NODE_IDS));
  const nodes = getAllNodes(draft);
  for (const node of nodes) {
    if (!supported.has(node.type)) validation.errors.push(`Node type '${node.type}' is not implemented by GOHO Web DSP Graph v1.`);
    if (node.type === "oscillator" && node.params[PARAMETER_IDS.waveform] && node.params[PARAMETER_IDS.waveform] !== "sine") validation.errors.push("GOHO Web DSP Graph v1 supports sine only for the oscillator.");
  }
  if (!validation.valid) throw new Error(validation.errors.join(" "));
  if (draft.chain_a.length > HARDWARE_SCHEMA.maxBranchEffects || draft.chain_b.length > HARDWARE_SCHEMA.maxBranchEffects) throw new Error("GOHO Web DSP Graph v1 supports at most two effects per branch.");
  if (draft.post_merge.length > HARDWARE_SCHEMA.maxPostMergeEffects + 1) throw new Error("GOHO Web DSP Graph v1 supports at most two post-merge effects plus Master Volume.");
  if (nodes.filter((node) => node.type === "filter").length > HARDWARE_SCHEMA.maxFilters) throw new Error("GOHO Web DSP Graph v1 supports at most three Filters.");
  if (nodes.filter((node) => node.type === "reverb").length > HARDWARE_SCHEMA.maxReverbs) throw new Error("GOHO Web DSP Graph v1 supports at most three Reverbs.");
  return createGraphConfig(draft, []);
}

export function createHardwareConfig(draft, registry, capabilities) {
  const validation = validateHardwareDraft(draft, registry, capabilities);
  if (!validation.valid) throw new Error(validation.errors.join(" "));
  return createGraphConfig(draft, (draft.mappings || []).map((mapping) => ({
      control_id: mapping.control_id,
      target: {
        node_id: mapping.node_id,
        parameter_id: getParameterDefinition(
          getAllNodes(draft).find((node) => node.id === mapping.node_id)?.type,
          mapping.parameter_id
        )?.protocolParameterKey || mapping.parameter_id
      },
      input: { min: mapping.input_min, max: mapping.input_max },
      output: { min: mapping.output_min, max: mapping.output_max },
      curve: mapping.curve,
      invert: mapping.invert
    })));
}

export function mapControlValue(mapping, normalizedValue) {
  const bounded = Math.max(mapping.input_min, Math.min(mapping.input_max, Number(normalizedValue)));
  let t = (bounded - mapping.input_min) / (mapping.input_max - mapping.input_min);
  if (mapping.invert) t = 1 - t;
  if (mapping.curve === "log") return mapping.output_min * ((mapping.output_max / mapping.output_min) ** t);
  return mapping.output_min + ((mapping.output_max - mapping.output_min) * t);
}
