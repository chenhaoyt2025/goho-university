if (typeof globalThis.AudioWorkletProcessor !== "function" || typeof globalThis.registerProcessor !== "function") {
  throw new Error("GOHO audio runtime was loaded outside an AudioWorkletGlobalScope.");
}

// Emscripten needs a truthy environment marker. Some engines expose the
// processor but omit the AudioWorkletGlobalScope interface constructor.
if (!globalThis.AudioWorkletGlobalScope) {
  try {
    Object.defineProperty(globalThis, "AudioWorkletGlobalScope", {
      configurable: true,
      value: true
    });
  } catch {
    globalThis.AudioWorkletGlobalScope = true;
  }
}
