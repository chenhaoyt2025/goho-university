// Rack patch messages contain plain JSON data. Some AudioWorkletGlobalScope
// implementations do not expose structuredClone, so provide the small subset
// needed to copy Rack patches without changing the pinned DSP runtime package.
function cloneRackData(value) {
  if (value === null || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map(cloneRackData);
  const copy = {};
  for (const key of Object.keys(value)) copy[key] = cloneRackData(value[key]);
  return copy;
}

if (typeof globalThis.structuredClone !== "function") {
  Object.defineProperty(globalThis, "structuredClone", {
    configurable: true,
    writable: true,
    value: cloneRackData,
  });
}
