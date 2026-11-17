/** Loads the WebAssembly bytes on the main thread and transfers them once. */
export async function createGohoWebDspNode(audioContext) {
  const wasmUrl = new URL("./goho_web_dsp.wasm", import.meta.url);
  const processorUrl = new URL("./goho_web_dsp_worklet_processor.mjs", import.meta.url);
  const response = await fetch(wasmUrl);
  if (!response.ok) throw new Error(`WASM fetch failed: ${response.status}`);
  const wasmBytes = await response.arrayBuffer();
  await audioContext.audioWorklet.addModule(processorUrl);

  const node = new AudioWorkletNode(audioContext, "goho-web-dsp", {
    numberOfInputs: 0,
    numberOfOutputs: 1,
    outputChannelCount: [2],
  });
  node.port.postMessage({ type: "initialize", wasmBytes }, [wasmBytes]);
  return node;
}
