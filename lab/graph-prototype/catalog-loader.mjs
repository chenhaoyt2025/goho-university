export const GOHO_MODULE_CATALOG_URL = new URL("../../docs/goho/interop/GOHO_ONLINE_MODULE_CATALOG.json", import.meta.url);

const CATEGORY_IDS = new Set(["mutable.original", "goho.enhanced", "goho.native"]);
const TARGETS = new Set(["web_wasm", "h743_graph_v1"]);
const DATA_TYPES = new Set(["float32", "int32", "bool", "enum"]);
const MAPPING_CURVES = new Set(["linear", "log", "discrete"]);
const MODULE_VERSION = /^(?:[0-9]+\.[0-9]+\.[0-9]+(?:[-+][0-9A-Za-z.-]+)?|[0-9a-f]{7,40})$/;
const REQUIRED_MODULE_FIELDS = [
  "module_id", "implementation_id", "category", "name", "module_version", "version", "status",
  "source_revision", "license", "inputs", "outputs", "parameters", "capabilities",
  "target_support", "estimated_memory", "processing_characteristics"
];
const REQUIRED_PARAMETER_FIELDS = [
  "parameter_id", "protocol_parameter_key", "value_type", "minimum", "maximum", "runtime_mutable",
  "data_type", "range", "default", "unit", "mapping_curve", "curve", "enum_values", "realtime",
  "hardware_mappable", "target_support", "audio_rate_modulatable"
];

function validatePort(port, where) {
  if (!port || typeof port.port_id !== "string" || !port.port_id || !["audio", "cv", "gate", "parameter"].includes(port.signal_type)
    || !Number.isInteger(port.channels) || port.channels < 1) {
    throw new Error(`${where} has an invalid typed port.`);
  }
}

function validateParameter(parameter, moduleId, index, parameterIds, protocolKeys) {
  const where = `${moduleId} parameter ${index + 1}`;
  if (!parameter || typeof parameter !== "object" || Array.isArray(parameter)) throw new Error(`${where} is not an object.`);
  const missing = REQUIRED_PARAMETER_FIELDS.filter((field) => !(field in parameter));
  if (missing.length) throw new Error(`${where} is missing: ${missing.join(", ")}.`);
  if (typeof parameter.parameter_id !== "string" || !/^goho\.[a-z0-9._-]+$/.test(parameter.parameter_id)
    || typeof parameter.protocol_parameter_key !== "string" || !/^[a-z][a-z0-9_]{0,63}$/.test(parameter.protocol_parameter_key)
    || !DATA_TYPES.has(parameter.value_type) || parameter.data_type !== parameter.value_type
    || !MAPPING_CURVES.has(parameter.mapping_curve) || typeof parameter.runtime_mutable !== "boolean"
    || parameter.realtime !== parameter.runtime_mutable || typeof parameter.unit !== "string" || typeof parameter.curve !== "string"
    || typeof parameter.hardware_mappable !== "boolean" || typeof parameter.audio_rate_modulatable !== "boolean"
    || !Array.isArray(parameter.enum_values) || !Array.isArray(parameter.target_support)
    || new Set(parameter.target_support).size !== parameter.target_support.length
    || parameter.target_support.some((target) => !TARGETS.has(target))) {
    throw new Error(`${where} has invalid v2 identity, type, aliases, mutability, or target fields.`);
  }
  const { min, max } = parameter.range || {};
  if (parameter.minimum !== min || parameter.maximum !== max) throw new Error(`${where} minimum/maximum aliases do not match range.`);
  if (parameter.value_type === "enum") {
    if (min !== null || max !== null || typeof parameter.default !== "string" || !parameter.enum_values.includes(parameter.default)
      || parameter.mapping_curve !== "discrete") {
      throw new Error(`${where} has an invalid enum range, default, or mapping curve.`);
    }
  } else if (parameter.value_type === "bool") {
    if (min !== null || max !== null || typeof parameter.default !== "boolean" || parameter.mapping_curve !== "discrete" || parameter.enum_values.length) {
      throw new Error(`${where} has an invalid boolean range, default, or mapping curve.`);
    }
  } else {
    if (!Number.isFinite(min) || !Number.isFinite(max) || min > max || !Number.isFinite(parameter.default)
      || parameter.default < min || parameter.default > max || parameter.enum_values.length) {
      throw new Error(`${where} has an invalid numeric range, default, or enum list.`);
    }
  }
  if (parameterIds.has(parameter.parameter_id)) throw new Error(`Duplicate parameter_id '${parameter.parameter_id}'.`);
  const keys = protocolKeys.get(moduleId) || new Set();
  if (keys.has(parameter.protocol_parameter_key)) throw new Error(`Duplicate protocol_parameter_key '${parameter.protocol_parameter_key}' in ${moduleId}.`);
  parameterIds.add(parameter.parameter_id);
  keys.add(parameter.protocol_parameter_key);
  protocolKeys.set(moduleId, keys);
}

function validateModule(module, index, parameterIds, protocolKeys) {
  if (!module || typeof module !== "object" || Array.isArray(module)) throw new Error(`Module ${index + 1} is not an object.`);
  const missing = REQUIRED_MODULE_FIELDS.filter((field) => !(field in module));
  if (missing.length) throw new Error(`Module ${index + 1} is missing: ${missing.join(", ")}.`);
  if (![module.module_id, module.implementation_id, module.name, module.module_version, module.version, module.source_revision, module.license].every((field) => typeof field === "string" && field.length)
    || module.module_version !== module.version || !MODULE_VERSION.test(module.module_version)) {
    throw new Error(`Module ${index + 1} has invalid identity aliases or provenance.`);
  }
  if (!CATEGORY_IDS.has(module.category)) throw new Error(`Module ${module.module_id} has an unknown category.`);
  if (!["implemented", "planned", "not_admitted"].includes(module.status)) throw new Error(`Module ${module.module_id} has an unknown status.`);
  if (![module.inputs, module.outputs, module.parameters, module.capabilities, module.target_support].every(Array.isArray)) {
    throw new Error(`Module ${module.module_id} has an invalid ports, parameters, capabilities, or targets array.`);
  }
  if (module.target_support.some((target) => !TARGETS.has(target))) throw new Error(`${module.module_id} advertises an unknown target.`);
  const sampleRate = module.processing_characteristics?.sample_rate_hz;
  if (module.capabilities.some((capability) => typeof capability !== "string")
    || module.estimated_memory?.bytes_per_instance !== null && (!Number.isInteger(module.estimated_memory?.bytes_per_instance) || module.estimated_memory.bytes_per_instance < 0)
    || typeof module.estimated_memory?.basis !== "string"
    || !module.processing_characteristics || !(Number.isFinite(sampleRate) && sampleRate > 0) && !(typeof sampleRate === "string" && sampleRate.length > 0)
    || !Number.isInteger(module.processing_characteristics.channels) || module.processing_characteristics.channels < 1
    || typeof module.processing_characteristics.block_behavior !== "string") {
    throw new Error(`${module.module_id} has invalid memory or processing characteristics.`);
  }
  module.inputs.forEach((port, portIndex) => validatePort(port, `${module.module_id}.inputs[${portIndex}]`));
  module.outputs.forEach((port, portIndex) => validatePort(port, `${module.module_id}.outputs[${portIndex}]`));
  module.parameters.forEach((parameter, parameterIndex) => validateParameter(parameter, module.module_id, parameterIndex, parameterIds, protocolKeys));
  if (module.status === "implemented" && !module.target_support.length) throw new Error(`${module.module_id} has no declared implementation target.`);
}

export function validateGohoModuleCatalog(catalog) {
  if (!catalog || catalog.catalog_version !== 2 || !Array.isArray(catalog.categories)
    || !Array.isArray(catalog.modules) || !Array.isArray(catalog.planned_module_families)
    || !catalog.identity_rules || !["module_id", "implementation_id", "module_version", "node_id", "instance_id", "parameter_id", "protocol_parameter_key", "source_revision"].every((key) => typeof catalog.identity_rules[key] === "string")) {
    throw new Error("Catalog must use GOHO module catalog v2 identity and fields.");
  }
  if (catalog.categories.some((category) => !CATEGORY_IDS.has(category))) throw new Error("Catalog contains an unknown category.");
  const moduleIds = new Set();
  const implementationIds = new Set();
  const parameterIds = new Set();
  const protocolKeys = new Map();
  for (const module of catalog.modules) {
    if (!module || typeof module.module_id !== "string" || typeof module.implementation_id !== "string") {
      validateModule(module, 0, parameterIds, protocolKeys);
    }
    if (moduleIds.has(module.module_id)) throw new Error(`Duplicate module_id '${module.module_id}'.`);
    if (implementationIds.has(module.implementation_id)) throw new Error(`Duplicate implementation_id '${module.implementation_id}'.`);
    moduleIds.add(module.module_id);
    implementationIds.add(module.implementation_id);
  }
  for (const [index, module] of catalog.modules.entries()) validateModule(module, index, parameterIds, protocolKeys);
  for (const [index, module] of catalog.planned_module_families.entries()) {
    if (!module || typeof module.module_id !== "string" || typeof module.implementation_id !== "string"
      || !CATEGORY_IDS.has(module.category) || typeof module.name !== "string" || !module.name
      || module.module_version !== module.version || typeof module.version !== "string" || !MODULE_VERSION.test(module.version)
      || !["planned", "not_admitted"].includes(module.status) || typeof module.source_revision !== "string" || !module.source_revision
      || !Array.isArray(module.source_evidence) || !module.source_evidence.length
      || typeof module.license_status !== "string" || module.runtime_status !== "not_implemented"
      || module.scope !== "identity_and_provenance_only") {
      throw new Error(`Planned module ${index + 1} has invalid v2 identity aliases.`);
    }
  }
  return catalog;
}

export async function loadGohoModuleCatalog({ fetchImpl = fetch, url = GOHO_MODULE_CATALOG_URL } = {}) {
  let response;
  try { response = await fetchImpl(url, { cache: "no-store" }); }
  catch { return { ready: false, reason: "Program-team module catalog is not reachable." }; }
  if (!response.ok) return { ready: false, reason: "Program-team module catalog has not been delivered." };
  let catalog;
  try { catalog = validateGohoModuleCatalog(await response.json()); }
  catch (error) { return { ready: false, reason: `Program-team module catalog is invalid: ${error.message}` }; }
  return { ready: true, catalog, modules: catalog.modules, plannedModules: catalog.planned_module_families };
}
