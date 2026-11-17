import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

const [, , modulePath, graphPath] = process.argv;
assert.ok(modulePath && graphPath,
  "usage: node minimal_wasm_call.mjs goho_web_dsp.mjs basic_patch.json");
const createRuntime = (await import(pathToFileURL(modulePath))).default;
const runtime = await createRuntime();
const graphJson = await readFile(graphPath, "utf8");
const graphBytes = new TextEncoder().encode(graphJson);
const graphPointer = runtime._malloc(graphBytes.length);
assert.notEqual(graphPointer, 0);
runtime.HEAPU8.set(graphBytes, graphPointer);

const context = runtime._goho_web_dsp_create(48000);
assert.notEqual(context, 0);
assert.equal(runtime._goho_web_dsp_apply_graph(
  context, graphPointer, graphBytes.length), 0);
runtime._free(graphPointer);
const nodeId = runtime._malloc(5);
const parameterKey = runtime._malloc(13);
assert.ok(nodeId && parameterKey);
runtime.HEAPU8.set(new TextEncoder().encode("osc1\0"), nodeId);
runtime.HEAPU8.set(new TextEncoder().encode("frequency_hz\0"), parameterKey);
assert.equal(runtime._goho_web_dsp_set_parameter(
  context, nodeId, parameterKey, 440), 0);
const frames = 128;
const outputPointer = runtime._malloc(frames * 2 * Float32Array.BYTES_PER_ELEMENT);
assert.ok(outputPointer);
assert.equal(runtime._goho_web_dsp_process(context, outputPointer, frames), 0);
const start = outputPointer >>> 2;
const samples = Array.from(runtime.HEAPF32.subarray(start, start + frames * 2));
assert.ok(samples.every(Number.isFinite));
const peak = Math.max(...samples.map(Math.abs));
assert.ok(peak > 0);
console.log(JSON.stringify({
  abi_version: runtime._goho_web_dsp_abi_version(),
  sample_rate_hz: 48000,
  frames,
  interleaved_stereo_samples: samples.length,
  peak,
  first_8_samples: samples.slice(0, 8),
}));
runtime._free(outputPointer);
runtime._free(nodeId);
runtime._free(parameterKey);
assert.equal(runtime._goho_web_dsp_destroy(context), 0);
