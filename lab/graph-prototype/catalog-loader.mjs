export const GOHO_MODULE_CATALOG_URL = new URL("../../docs/goho/interop/GOHO_ONLINE_MODULE_CATALOG.json", import.meta.url);

const CATEGORY_IDS = new Set(["mutable.original", "goho.enhanced", "goho.native"]);
const TARGETS = new Set(["web_wasm", "h743_graph_v1"]);
const REQUIRED_MODULE_FIELDS = [
  "module_id", "implementation_id", "category", "name", "version", "status",
  "source_revision", "license", "inputs", "outputs", "parameters",
  "capabilities", "target_support", "estimated_memory", "processing_characteristics"
];
const REQUIRED_PARAMETER_FIELDS = [
  "parameter_id", "protocol_parameter_key", "data_type", "range", "default",
  "unit", "curve", "enum_values", "realtime", "hardware_mappable",
  "audio_rate_modulatable"
];

function validatePort(port, where) {
  if (!port || typeof port.port_id !== "string" || !port.port_id || !["audio", "cv", "gate", "parameter"].includes(port.signal_type)
    || !Number.isInteger(port.channels) || port.channels < 1) {
    throw new Error(`${where} has an invalid typed port.`);
  }
}

function validateModule(module, index) {
  if (!module || typeof module !== "object" || Array.isArray(module)) throw new Error(`Module ${index + 1} is not an object.`);
  const missing = REQUIRED_MODULE_FIELDS.filter((field) => !(field in module));
  if (missing.length) throw new Error(`Module ${index + 1} is missing: ${missing.join(", ")}.`);
  if (!module.module_id || !module.implementation_id || !module.name || !module.version || !module.source_revision || !module.license) {
    throw new Error(`Module ${index + 1} has an empty identity or provenance field.`);
  }
  if (!CATEGORY_IDS.has(module.category)) throw new Error(`Module ${module.module_id} has an unknown category.`);
  if (!["implemented", "planned", "not_admitted"].includes(module.status)) throw new Error(`Module ${module.module_id} has an unknown status.`);
  if (![module.inputs, module.outputs, module.parameters, module.capabilities, module.target_support].every(Array.isArray)) {
    throw new Error(`Module ${module.module_id} has an invalid ports, parameters, capabilities, or targets array.`);
  }
  module.inputs.forEach((port, portIndex) => validatePort(port, `${module.module_id}.inputs[${portIndex}]`));
  module.outputs.forEach((port, portIndex) => validatePort(port, `${module.module_id}.outputs[${portIndex}]`));
  for (const [parameterIndex, parameter] of module.parameters.entries()) {
    const missingParameter = REQUIRED_PARAMETER_FIELDS.filter((field) => !(field in parameter));
    if (missingParameter.length) throw new Error(`${module.module_id} parameter ${parameterIndex + 1} is missing: ${missingParameter.join(", ")}.`);
    if (!parameter.parameter_id || !parameter.protocol_parameter_key || !["float32", "int32", "bool", "enum"].includes(parameter.data_type)
      || !Number.isFinite(parameter.range?.min) || !Number.isFinite(parameter.range?.max)
      || parameter.range.min > parameter.range.max || !Number.isFinite(parameter.default)
      || parameter.default < parameter.range.min || parameter.default > parameter.range.max
      || typeof parameter.realtime !== "boolean" || typeof parameter.hardware_mappable !== "boolean"
      || typeof parameter.audio_rate_modulatable !== "boolean" || !Array.isArray(parameter.enum_values)) {
      throw new Error(`${module.module_id} has an invalid parameter at index ${parameterIndex}.`);
    }
  }
  if (module.target_support.some((target) => !TARGETS.has(target))) throw new Error(`${module.module_id} advertises an unknown target.`);
  if (module.status === "implemented" && !module.target_support.length) throw new Error(`${module.module_id} has no declared implementation target.`);
}

export function validateGohoModuleCatalog(catalog) {
  if (!catalog || catalog.catalog_version !== 1 || !Array.isArray(catalog.categories)
    || !Array.isArray(catalog.modules) || !Array.isArray(catalog.planned_module_families)) {
    throw new Error("Catalog must use GOHO module catalog v1 fields.");
  }
  if (catalog.categories.some((category) => !CATEGORY_IDS.has(category))) throw new Error("Catalog contains an unknown category.");
  const moduleIds = new Set();
  const implementationIds = new Set();
  const parameterIds = new Set();
  for (const [index, module] of catalog.modules.entries()) {
    validateModule(module, index);
    if (moduleIds.has(module.module_id)) throw new Error(`Duplicate module_id '${module.module_id}'.`);
    if (implementationIds.has(module.implementation_id)) throw new Error(`Duplicate implementation_id '${module.implementation_id}'.`);
    moduleIds.add(module.module_id);
    implementationIds.add(module.implementation_id);
    for (const parameter of module.parameters) {
      if (parameterIds.has(parameter.parameter_id)) throw new Error(`Duplicate parameter_id '${parameter.parameter_id}'.`);
      parameterIds.add(parameter.parameter_id);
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
