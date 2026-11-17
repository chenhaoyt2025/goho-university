/** Loads the worklet processor; the verified WASM bytes are transferred separately. */
export async function createGohoWebDspNode(audioContext, { onMessage, onDiagnostic = () => {} } = {}) {
  const diagnostic = (eventName, details = {}) => {
    try { onDiagnostic({ eventName, at: new Date().toISOString(), result: "observed", ...details }); }
    catch { /* Diagnostic consumers must not interfere with Worklet startup. */ }
  };
  const processorUrl = new URL("./goho_web_dsp_worklet_processor.mjs", import.meta.url);
  const buildCommit = new URL(import.meta.url).searchParams.get("v");
  if (buildCommit) processorUrl.searchParams.set("v", buildCommit);
  const revision = new URL(import.meta.url).searchParams.get("rev");
  if (revision) processorUrl.searchParams.set("rev", revision);
  diagnostic("audio-worklet-module-load-started", { phase: "add-module", url: processorUrl.href });
  await audioContext.audioWorklet.addModule(processorUrl);
  diagnostic("audio-worklet-module-loaded", { phase: "add-module", result: "ok", url: processorUrl.href });

  const node = new AudioWorkletNode(audioContext, "goho-web-dsp", {
    numberOfInputs: 0,
    numberOfOutputs: 1,
    outputChannelCount: [2],
  });
  diagnostic("audio-worklet-node-created", {
    phase: "construct-node",
    result: "ok",
    numberOfInputs: 0,
    numberOfOutputs: 1,
    outputChannelCount: [2]
  });
  if (onMessage) {
    node.gohoMessageListener = (event) => onMessage(event.data);
    node.port.addEventListener("message", node.gohoMessageListener);
  }
  node.port.start();
  return node;
}
