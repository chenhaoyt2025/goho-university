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

export async function applyHardwareConfigAndReadback(client, config, {
  attempts = 6,
  intervalMs = 100,
  wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
} = {}) {
  if (!Number.isInteger(attempts) || attempts < 1 || attempts > 10) throw new RangeError("Readback attempts must be between 1 and 10.");
  if (!Number.isFinite(intervalMs) || intervalMs < 0 || intervalMs > 1000) throw new RangeError("Readback interval must be between 0 and 1000 ms.");

  const applyResult = await client.applyConfig(config);
  if (applyResult?.applied !== true) {
    return { applyResult, appliedConfirmed: false, activeConfig: null, readbackVerified: false, readbackAttempts: 0 };
  }

  let activeConfig = null;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    activeConfig = await client.getConfig();
    if (hardwareConfigsMatch(activeConfig, config)) {
      return { applyResult, appliedConfirmed: true, activeConfig, readbackVerified: true, readbackAttempts: attempt };
    }
    if (attempt < attempts && intervalMs > 0) await wait(intervalMs);
  }
  return { applyResult, appliedConfirmed: true, activeConfig, readbackVerified: false, readbackAttempts: attempts };
}

export async function readHardwareConfig(client, expectedConfig) {
  const activeConfig = await client.getConfig();
  return { activeConfig, readbackVerified: hardwareConfigsMatch(activeConfig, expectedConfig) };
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
