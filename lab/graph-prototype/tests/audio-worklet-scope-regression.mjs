import assert from "node:assert/strict";
import vm from "node:vm";
import { readFile } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = new URL("../../../", import.meta.url);
const processorPath = new URL("lab/graph-prototype/audio/goho_web_dsp_worklet_processor.mjs", root);
const wasmPath = new URL("docs/goho/interop/artifacts/goho_web_dsp.wasm", root);
const buildCommit = "3f6bff1eeb498cafb8ec0ac80f42b38bf512512a";
let Processor;

// Model a Worklet realm without AudioWorkletGlobalScope's interface constructor.
const worklet = vm.createContext({
  AudioWorkletProcessor: class {
    constructor() {
      this.port = { onmessage: null, messages: [], postMessage(message) { this.messages.push(message); }, start() {} };
    }
  },
  registerProcessor(_name, constructor) { Processor = constructor; },
  sampleRate: 48000,
  console: { log() {}, warn() {}, error() {} }
});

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

const entry = await loadModule(`${pathToFileURL(fileURLToPath(processorPath)).href}?v=${buildCommit}`);
await entry.link((specifier, referencingModule) => loadModule(new URL(specifier, referencingModule.identifier).href));
await entry.evaluate();
assert.equal(vm.runInContext("!!globalThis.AudioWorkletGlobalScope", worklet), true,
  "environment shim must run before Emscripten glue evaluation");
assert.equal(typeof Processor, "function", "processor module must register");

worklet.__wasmBytes = Array.from(await readFile(wasmPath));
vm.runInContext("globalThis.__gohoWasmBytes = Uint8Array.from(__wasmBytes).buffer", worklet);
const processor = new Processor();
await processor.port.onmessage({ data: {
  type: "initialize",
  wasmBytes: worklet.__gohoWasmBytes,
  buildCommit
} });
const result = processor.port.messages.find((message) => message.type === "ready" || message.type === "error");
assert.equal(result?.type, "ready", result?.message || "Emscripten glue did not initialize");
assert.equal(result.abiVersion, 1);
assert.equal(result.buildCommit, buildCommit);
console.log("PASS: actual handoff WASM initialized in the app processor under an AudioWorklet-shaped realm without the scope constructor.");
