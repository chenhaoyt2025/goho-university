const CONTROL_CHANGE_EPSILON = 0.002;

function stableJSON(value) {
  if (Array.isArray(value)) return `[${value.map(stableJSON).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stableJSON(value[key])}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

export function hardwareConfigsMatch(left, right) {
  return left != null && right != null && stableJSON(left) === stableJSON(right);
}

export function compareCachedConfigEcho(cachedConfig, expectedConfig) {
  if (cachedConfig == null) return { status: "not-read", matches: false };
  if (expectedConfig == null) return { status: "captured", matches: false };
  const matches = hardwareConfigsMatch(cachedConfig, expectedConfig);
  return { status: matches ? "match" : "mismatch", matches };
}

export async function applyHardwareConfigAndReadback(client, config, {
  attempts = 6,
  intervalMs = 100,
  wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
} = {}) {
  if (!Number.isInteger(attempts) || attempts < 1 || attempts > 10) throw new RangeError("Readback attempts must be between 1 and 10.");
  if (!Number.isFinite(intervalMs) || intervalMs < 0 || intervalMs > 1000) throw new RangeError("Readback interval must be between 0 and 1000 ms.");

  const applyResult = await client.applyConfig(config);
  if (applyResult?.applied !== true) {
    return { applyResult, appliedConfirmed: false, cachedConfig: null, configEchoStatus: "not-read", readbackVerified: false, readbackAttempts: 0 };
  }

  let cachedConfig = null;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    cachedConfig = await client.getConfig();
    const echo = compareCachedConfigEcho(cachedConfig, config);
    if (echo.matches) {
      return { applyResult, appliedConfirmed: true, cachedConfig, configEchoStatus: echo.status, readbackVerified: true, readbackAttempts: attempt };
    }
    if (attempt < attempts && intervalMs > 0) await wait(intervalMs);
  }
  const echo = compareCachedConfigEcho(cachedConfig, config);
  return { applyResult, appliedConfirmed: true, cachedConfig, configEchoStatus: echo.status, readbackVerified: false, readbackAttempts: attempts };
}

export async function readHardwareConfig(client, expectedConfig) {
  const cachedConfig = await client.getConfig();
  const echo = compareCachedConfigEcho(cachedConfig, expectedConfig);
  return { cachedConfig, configEchoStatus: echo.status, readbackVerified: echo.matches };
}

export function deviceParameterIsMapped(config, nodeId, parameterId) {
  return Boolean(config?.mappings?.some((mapping) => (mapping.target?.node_id ?? mapping.node_id) === nodeId
    && (mapping.target?.parameter_id ?? mapping.parameter_id) === parameterId));
}

export function canWriteHardwareParameter({ mode, connected, configStaged, config, nodeId, parameterId }) {
  return mode !== "software" && Boolean(connected && configStaged)
    && !deviceParameterIsMapped(config, nodeId, parameterId);
}

export function resolveMappedControlChanges(config, changedControls, mapValue) {
  if (!config || !Array.isArray(changedControls) || typeof mapValue !== "function") return [];
  const nodes = [config.source, ...(config.parallel?.chain_a || []), ...(config.parallel?.chain_b || []), ...(config.post_merge || [])];
  const updates = [];
  for (const control of changedControls) {
    const mapping = config.mappings?.find((item) => item.control_id === control.id);
    if (!mapping || !Number.isFinite(control.value)) continue;
    const nodeId = mapping.target?.node_id ?? mapping.node_id;
    const parameterId = mapping.target?.parameter_id ?? mapping.parameter_id;
    const node = nodes.find((item) => item?.id === nodeId);
    if (!node || !Object.hasOwn(node.params || {}, parameterId)) continue;
    const value = mapValue({
      ...mapping,
      input_min: mapping.input?.min ?? mapping.input_min,
      input_max: mapping.input?.max ?? mapping.input_max,
      output_min: mapping.output?.min ?? mapping.output_min,
      output_max: mapping.output?.max ?? mapping.output_max
    }, control.value);
    if (Number.isFinite(value)) updates.push({ controlId: control.id, nodeId, parameterId, value });
  }
  return updates;
}

export function collectControlState(state, previousValues, epsilon = CONTROL_CHANGE_EPSILON) {
  if (!Array.isArray(state?.controls)) return { observed: [], changed: [] };
  const observed = [];
  const changed = [];
  for (const control of state.controls) {
    if (typeof control?.id !== "string" || !Number.isFinite(control.value) || control.value < 0 || control.value > 1) continue;
    observed.push({ id: control.id, value: control.value });
    const prior = previousValues.get(control.id);
    previousValues.set(control.id, control.value);
    if (prior !== undefined && Math.abs(control.value - prior) >= epsilon) changed.push({ id: control.id, value: control.value, previous: prior });
  }
  return { observed, changed };
}

export function isParameterSetConfirmed(result) {
  return result?.set === true;
}

export const HARDWARE_CONTROL_CHANGE_EPSILON = CONTROL_CHANGE_EPSILON;
