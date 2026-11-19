import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

const processorPath = process.env.GOHO_RACK_010_WORKLET_PROCESSOR;
const wasmPath = process.env.GOHO_RACK_010_WASM_BINARY;
const patchPath = process.env.GOHO_RACK_010_DEFAULT_PATCH;
assert.ok(processorPath && wasmPath && patchPath, "Worklet fixture paths are required");
const wasmFile = await readFile(wasmPath);
const wasmBytes = wasmFile.buffer.slice(wasmFile.byteOffset,
  wasmFile.byteOffset + wasmFile.byteLength);
const bundle = JSON.parse(await readFile(patchPath, "utf8"));
const outbound = [];

class TestPort {
  onmessage = null;
  postMessage(message) { outbound.push(message); }
}
class TestAudioWorkletProcessor {
  constructor() { this.port = new TestPort(); }
}
globalThis.AudioWorkletGlobalScope = class AudioWorkletGlobalScope {};
globalThis.AudioWorkletProcessor = TestAudioWorkletProcessor;
globalThis.registerProcessor = (name, processor) => {
  assert.equal(name, "goho-rack-010");
  globalThis.registeredProcessor = processor;
};
globalThis.self = globalThis;
globalThis.window = undefined;
globalThis.document = undefined;
globalThis.importScripts = undefined;
globalThis.WorkerGlobalScope = undefined;
globalThis.process = undefined;

await import(pathToFileURL(processorPath));
assert.equal(typeof globalThis.registeredProcessor, "function");
const processor = new globalThis.registeredProcessor({
  processorOptions: { wasmBytes },
});

async function waitFor(predicate, label) {
  for (let attempt = 0; attempt < 500; ++attempt) {
    if (predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, 2));
  }
  throw new Error(`timeout waiting for ${label}`);
}

await waitFor(() => outbound.some((message) => message.type === "ready"), "ready");
const ready = outbound.find((message) => message.type === "ready");
assert.equal(ready.abiVersion, 1);
processor.port.onmessage({ data: { type: "apply-patch", requestId: 1, bundle } });
await waitFor(() => outbound.some((message) => message.type === "patch-queued"),
  "patch queued");
let leftAudible = false;
let rightAudible = false;
for (let block = 0; block < 64; ++block) {
  const left = new Float32Array(128);
  const right = new Float32Array(128);
  assert.equal(processor.process([], [[left, right]]), true);
  leftAudible ||= left.some((sample) => sample !== 0);
  rightAudible ||= right.some((sample) => sample !== 0);
}
await waitFor(() => outbound.some((message) => message.type === "patch-active"),
  "block-edge activation acknowledgement");
assert.ok(leftAudible, "Worklet produced left PCM");
assert.ok(rightAudible, "Worklet produced right PCM");

processor.port.onmessage({ data: { type: "set-parameter", requestId: 2,
  moduleId: "warps-main", parameterId: "algorithm", value: 0.71 } });
await waitFor(() => outbound.some((message) => message.type === "patch-queued" &&
  message.requestId === 2), "parameter graph queued");
const longLeft = new Float32Array(700);
const longRight = new Float32Array(700);
assert.equal(processor.process([], [[longLeft, longRight]]), true);
await waitFor(() => outbound.some((message) => message.type === "patch-active" &&
  message.revision === 3), "parameter graph activation");

processor.port.onmessage({ data: { type: "trigger-module", requestId: 3,
  moduleId: "rings-main" } });
await waitFor(() => outbound.some((message) => message.type === "trigger-accepted" &&
  message.requestId === 3), "Rings trigger");
assert.equal(outbound.some((message) => message.type === "error" ||
  message.type === "command-error"), false);
console.log("PASS: AudioWorkletGlobalScope-shaped shim initializes wasm without DOM, " +
  "shell or Node FS; Patch activation, live parameter patch, variable blocks, " +
  `stereo PCM and Rings trigger; context=${ready.contextBytes} bytes, ` +
  `linear_memory=${ready.wasmMemoryBytes} bytes`);
