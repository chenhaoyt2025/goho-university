import assert from "node:assert/strict";
import vm from "node:vm";
import { readFile } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createDefaultDraft } from "../graph-model.mjs";
import { createGohoDspGraphV1 } from "../hardware-config.mjs";

const root = new URL("../../../", import.meta.url);
const processorPath = new URL("lab/graph-prototype/audio/goho_web_dsp_worklet_processor.mjs", root);
const wasmPath = new URL("docs/goho/interop/artifacts/goho_web_dsp.wasm", root);
const buildCommit = "3f6bff1eeb498cafb8ec0ac80f42b38bf512512a";
const maxGraphBytes = 64 * 1024;
let Processor;

// AudioWorklet-shaped realm with browser DOM, encoding helpers and Node globals absent.
const worklet = vm.createContext({
  AudioWorkletProcessor: class {
    constructor() {
      this.port = { onmessage: null, messages: [], postMessage(message) { this.messages.push(message); }, start() {} };
    }
  },
  registerProcessor(_name, constructor) { Processor = constructor; },
  sampleRate: 48000,
  TextEncoder: undefined,
  TextDecoder: undefined,
  window: undefined,
  document: undefined,
  Buffer: undefined,
  process: undefined,
  require: undefined,
  WorkerGlobalScope: undefined,
  console: { log() {}, warn() {}, error() {} }
});

for (const name of ["TextEncoder", "TextDecoder", "window", "document", "Buffer", "process", "require", "WorkerGlobalScope"]) {
  assert.equal(vm.runInContext(`typeof globalThis.${name}`, worklet), "undefined", `${name} must be absent in the simulated Worklet realm`);
}

const modules = new Map();
async function loadModule(moduleUrl) {
  const url = new URL(moduleUrl);
  const sourceUrl = new URL(url);
  sourceUrl.search = "";
  sourceUrl.hash = "";
  if (modules.has(url.href)) return modules.get(url.href);
  const module = new vm.SourceTextModule(await readFile(fileURLToPath(sourceUrl), "utf8"), {
    context: worklet,
    identifier: url.href,
    initializeImportMeta(meta) { meta.url = url.href; },
    importModuleDynamically() { throw new Error("Unexpected dynamic import in AudioWorklet realm."); }
  });
  modules.set(url.href, module);
  return module;
}

const entry = await loadModule(`${pathToFileURL(fileURLToPath(processorPath)).href}?v=${buildCommit}&rev=goho-web-online-005`);
await entry.link((specifier, referencingModule) => loadModule(new URL(specifier, referencingModule.identifier).href));
await entry.evaluate();
assert.equal(vm.runInContext("!!globalThis.AudioWorkletGlobalScope", worklet), true,
  "environment shim must run before Emscripten glue evaluation");
assert.equal(typeof Processor, "function", "processor module must register");

worklet.__wasmBytes = Array.from(await readFile(wasmPath));
vm.runInContext("globalThis.__gohoWasmBytes = Uint8Array.from(__wasmBytes).buffer", worklet);

function waitForMessage(port, predicate, label) {
  return new Promise((resolve, reject) => {
    const deadline = Date.now() + 5000;
    const poll = () => {
      const message = port.messages.find(predicate);
      if (message) return resolve(message);
      if (Date.now() >= deadline) return reject(new Error(`Timed out waiting for ${label}. Messages: ${JSON.stringify(port.messages)}`));
      setTimeout(poll, 1);
    };
    poll();
  });
}

async function createReadyProcessor() {
  const processor = new Processor();
  const ready = waitForMessage(processor.port, (message) => message.requestId === 0 && ["ready", "error"].includes(message.type), "WASM ready");
  processor.port.onmessage({ data: { type: "initialize", requestId: 0, wasmBytes: worklet.__gohoWasmBytes, buildCommit } });
  const message = await ready;
  assert.equal(message.type, "ready", message.message);
  assert.equal(message.abiVersion, 1);
  assert.equal(message.buildCommit, buildCommit);
  return processor;
}

function processBlock(processor) {
  const left = new Float32Array(128);
  const right = new Float32Array(128);
  assert.equal(processor.process([], [[left, right]]), true);
  return { left, right };
}

function send(processor, message, responseType = "error") {
  const response = waitForMessage(processor.port, (item) => item.requestId === message.requestId && item.type === responseType, `${message.type} response`);
  processor.port.onmessage({ data: message });
  return response;
}

const processor = await createReadyProcessor();
const validGraph = createGohoDspGraphV1(createDefaultDraft());
const graphJson = JSON.stringify(validGraph);

// Actual UTF-8 fallback path through the real app processor and GOHO WASM.
const graphAck = send(processor, { type: "apply-graph", requestId: 1, json: graphJson }, "graph-applied");
assert.equal(processor.port.messages.some((message) => message.requestId === 1 && message.type === "graph-applied"), false,
  "Graph Apply must remain pending until process() reaches the block edge");
const initialAudio = processBlock(processor);
const applied = await graphAck;
assert.equal(applied.status, 0);
assert.equal(applied.phase, "block-edge");
assert.ok(initialAudio.left.some((sample) => Math.abs(sample) > 0.001), "actual GOHO WASM should produce samples after Graph Apply");

const parameterAck = send(processor, {
  type: "set-parameter", requestId: 2, nodeId: "osc-main", protocolParameterKey: "frequency_hz", value: 440
}, "parameter-set");
processBlock(processor);
assert.equal((await parameterAck).phase, "block-edge", "parameter confirmation must follow a process block");

// A non-ASCII JSON string reaches the real ABI through the fallback encoder.
const unicodeGraph = JSON.stringify({ ...validGraph, label: "中文音色 🚀" });
const unicodeAck = send(processor, { type: "apply-graph", requestId: 3, json: unicodeGraph }, "graph-applied");
processBlock(processor);
assert.equal((await unicodeAck).status, 0);

const malformed = await send(processor, { type: "apply-graph", requestId: 4, json: "{" });
assert.equal(malformed.status, -3, "invalid JSON must return the ABI validation status");

const parameterFailure = await send(processor, {
  type: "set-parameter", requestId: 13, nodeId: "osc-main", protocolParameterKey: "not_a_parameter", value: 1
});
assert.equal(parameterFailure.status, -5, "real WASM parameter failures must be returned with their ABI status");

const typeError = await send(processor, { type: "apply-graph", requestId: 5, json: { invalid: "not a string" } });
assert.equal(typeError.phase, "encode-graph");
assert.match(typeError.message, /JSON string/);

const oversized = await send(processor, { type: "apply-graph", requestId: 6, json: `"${"x".repeat(maxGraphBytes)}"` });
assert.equal(oversized.phase, "encode-graph");
assert.match(oversized.message, /65536-byte limit/);

// A pending plan makes a second ABI request BUSY until one actual block completes.
const firstBusyGraph = send(processor, { type: "apply-graph", requestId: 7, json: graphJson }, "graph-applied");
const busy = await send(processor, { type: "apply-graph", requestId: 8, json: graphJson });
assert.equal(busy.status, -4);
assert.equal(busy.retryable, true);
processBlock(processor);
assert.equal((await firstBusyGraph).status, 0);
const retryAck = send(processor, { type: "apply-graph", requestId: 9, json: graphJson }, "graph-applied");
processBlock(processor);
assert.equal((await retryAck).status, 0);

const duplicateAck = send(processor, { type: "apply-graph", requestId: 20, json: graphJson }, "graph-applied");
processor.port.onmessage({ data: { type: "apply-graph", requestId: 20, json: graphJson } });
processBlock(processor);
assert.equal((await duplicateAck).status, 0);
assert.equal(processor.port.messages.filter((message) => message.requestId === 20 && message.type === "graph-applied").length, 1,
  "a duplicate request ID must receive no second confirmation");

// Allocation and asynchronous exceptions return request-correlated failures, not unhandled rejections.
const originalMalloc = processor.module._malloc;
processor.module._malloc = () => 0;
const allocationError = await send(processor, { type: "apply-graph", requestId: 10, json: graphJson });
assert.equal(allocationError.code, "GOHO_WASM_INPUT_ALLOCATION_FAILED");
processor.module._malloc = originalMalloc;

const originalFree = processor.module._free;
processor.module._malloc = () => processor.module.HEAPU8.byteLength - 2;
processor.module._free = () => {};
const boundsError = await send(processor, { type: "apply-graph", requestId: 14, json: graphJson });
assert.equal(boundsError.code, "GOHO_WASM_INPUT_ALLOCATION_FAILED", "WASM writes must be rejected before crossing linear-memory bounds");
processor.module._malloc = originalMalloc;
processor.module._free = originalFree;

const originalApplyGraph = processor.module._goho_web_dsp_apply_graph;
processor.module._goho_web_dsp_apply_graph = () => { throw new Error("synthetic WASM bridge exception"); };
const thrownError = await send(processor, { type: "apply-graph", requestId: 11, json: graphJson });
assert.match(thrownError.message, /synthetic WASM bridge exception/);
assert.equal(thrownError.requestId, 11);
assert.equal(thrownError.requestType, "apply-graph");
assert.equal(thrownError.phase, "apply-graph");
assert.ok(thrownError.stack);
processor.module._goho_web_dsp_apply_graph = originalApplyGraph;

const disposeResponse = send(processor, { type: "dispose", requestId: 12 }, "disposed");
assert.equal((await disposeResponse).type, "disposed");
assert.equal(processor.process([], [[new Float32Array(128), new Float32Array(128)]]), false);

// A fresh processor models Stop → Start: a new ABI instance and Graph Apply work after disposal.
const restarted = await createReadyProcessor();
const restartAck = send(restarted, { type: "apply-graph", requestId: 1, json: graphJson }, "graph-applied");
processBlock(restarted);
assert.equal((await restartAck).status, 0);
const processFailure = send(restarted, { type: "set-parameter", requestId: 2, nodeId: "osc-main", protocolParameterKey: "frequency_hz", value: 660 });
const originalProcess = restarted.module._goho_web_dsp_process;
restarted.module._goho_web_dsp_process = () => -6;
processBlock(restarted);
const failedAtBlock = await processFailure;
assert.equal(failedAtBlock.phase, "process-block");
assert.equal(failedAtBlock.status, -6);
restarted.module._goho_web_dsp_process = originalProcess;
const restartDisposed = send(restarted, { type: "dispose", requestId: 3 }, "disposed");
await restartDisposed;

console.log("PASS: actual GOHO handoff WASM initialized and completed UTF-8 Graph Apply, parameter, BUSY/retry, failure and repeated lifecycle paths in an AudioWorklet-shaped realm with browser/Node globals absent.");
console.log("NOTE: This isolated VM regression is not a real Chromium browser test.");
