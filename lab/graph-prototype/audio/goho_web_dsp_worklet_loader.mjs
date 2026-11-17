/** Loads the worklet processor; the verified WASM bytes are transferred separately. */
export async function createGohoWebDspNode(audioContext, { onMessage } = {}) {
  const processorUrl = new URL("./goho_web_dsp_worklet_processor.mjs", import.meta.url);
  const buildCommit = new URL(import.meta.url).searchParams.get("v");
  if (buildCommit) processorUrl.searchParams.set("v", buildCommit);
  const revision = new URL(import.meta.url).searchParams.get("rev");
  if (revision) processorUrl.searchParams.set("rev", revision);
  await audioContext.audioWorklet.addModule(processorUrl);

  const node = new AudioWorkletNode(audioContext, "goho-web-dsp", {
    numberOfInputs: 0,
    numberOfOutputs: 1,
    outputChannelCount: [2],
  });
  if (onMessage) {
    node.gohoMessageListener = (event) => onMessage(event.data);
    node.port.addEventListener("message", node.gohoMessageListener);
  }
  node.port.start();
  return node;
}
