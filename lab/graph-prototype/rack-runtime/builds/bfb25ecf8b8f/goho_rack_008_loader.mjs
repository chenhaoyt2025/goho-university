/** Creates a Rack Worklet node in the caller's existing AudioContext. */
export async function createGohoRack008Node(audioContext) {
  if (!audioContext || typeof audioContext.audioWorklet?.addModule !== "function")
    throw new TypeError("Pass an existing AudioContext with AudioWorklet support");
  if (audioContext.sampleRate !== 48000)
    throw new Error(`GOHO Rack v1 requires a 48 kHz AudioContext; got ${audioContext.sampleRate}`);

  const wasmUrl = new URL("./goho_rack_008.wasm", import.meta.url);
  const processorUrl = new URL("./goho_rack_008_worklet_processor.mjs", import.meta.url);
  const response = await fetch(wasmUrl);
  if (!response.ok) throw new Error(`Rack WASM fetch failed: ${response.status}`);
  const wasmBytes = await response.arrayBuffer();
  await audioContext.audioWorklet.addModule(processorUrl);

  const node = new AudioWorkletNode(audioContext, "goho-rack-008", {
    numberOfInputs: 0,
    numberOfOutputs: 1,
    outputChannelCount: [2],
    channelCount: 2,
    channelCountMode: "explicit",
    channelInterpretation: "discrete",
  });
  await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error("Rack Worklet init timed out")), 10000);
    const onMessage = (event) => {
      if (event.data?.type === "ready") {
        clearTimeout(timeout);
        node.port.removeEventListener("message", onMessage);
        resolve(event.data);
      } else if (event.data?.type === "error") {
        clearTimeout(timeout);
        node.port.removeEventListener("message", onMessage);
        reject(new Error(event.data.message));
      }
    };
    node.port.addEventListener("message", onMessage);
    node.port.start();
    node.port.postMessage({ type: "initialize", wasmBytes }, [wasmBytes]);
  });
  return node;
}
