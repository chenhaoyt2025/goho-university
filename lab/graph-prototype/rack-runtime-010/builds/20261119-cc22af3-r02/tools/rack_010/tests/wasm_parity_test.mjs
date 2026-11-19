import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { performance } from "node:perf_hooks";

const wasmModulePath = process.env.GOHO_RACK_010_WASM_MODULE;
const wasmBinaryPath = process.env.GOHO_RACK_010_WASM_BINARY;
const nativePath = process.env.GOHO_RACK_010_NATIVE_TEST;
assert.ok(wasmModulePath && wasmBinaryPath && nativePath,
  "WASM module, binary and Native test paths are required");
const { default: createGohoRack010 } = await import(pathToFileURL(wasmModulePath));
const wasmBytes = await readFile(wasmBinaryPath);
const wasmBinary = wasmBytes.buffer.slice(wasmBytes.byteOffset,
  wasmBytes.byteOffset + wasmBytes.byteLength);
let module;
let handle;
let scratch;
const pattern = [128, 73, 257, 511, 64];

function check(status, label) {
  assert.equal(status, 0, `${label}: ${status}`);
}

function add(id, type, values) {
  const params = new Float32Array(values);
  const pointer = params.length ? module._malloc(params.byteLength) : 0;
  if (pointer) module.HEAPF32.set(params, pointer >>> 2);
  try {
    check(module._goho_rack_010_add_module(handle, id, type, pointer,
      params.length), `add module ${id}`);
  } finally {
    if (pointer) module._free(pointer);
  }
}

function connect(source, sourcePort, destination, destinationPort) {
  check(module._goho_rack_010_connect_audio(handle, source, sourcePort,
    destination, destinationPort), "connect audio module ports");
}

function master(source, sourcePort, port) {
  check(module._goho_rack_010_connect_master(handle, source, sourcePort, port),
    "connect Master port");
}

function customPassThrough(id) {
  check(module._goho_rack_010_custom_clear(handle, id), "clear Custom graph");
  const addNode = (nodeId, type, params = []) => {
    const values = new Float32Array(params);
    const pointer = values.length ? module._malloc(values.byteLength) : 0;
    if (pointer) module.HEAPF32.set(values, pointer >>> 2);
    try {
      check(module._goho_rack_010_custom_add_node_v2(handle, id, nodeId, type,
        pointer, values.length), `add Custom node ${nodeId}`);
    } finally {
      if (pointer) module._free(pointer);
    }
  };
  addNode(101, 0);
  addNode(102, 2, [0.7]);
  addNode(103, 3);
  check(module._goho_rack_010_custom_connect_v2(handle, id, 101, 0, 102, 0),
    "connect Custom input and gain");
  check(module._goho_rack_010_custom_connect_v2(handle, id, 102, 0, 103, 0),
    "connect Custom gain and output");
}

function configure(scenario) {
  check(module._goho_rack_010_begin_patch(handle), "begin patch");
  check(module._goho_rack_010_clear_modules(handle), "clear patch modules");
  check(module._goho_rack_010_set_master_gain(handle, 0.75), "set master gain");
  const plaitsA = [2, 57, 0.63, 0.41, 0.72];
  const plaitsB = [10, 69, 0.39, 0.77, 0.24];
  const ringsA = [0, 1, 57, 0.54, 0.68, 0.35, 0.47, 1];
  const ringsB = [2, 1, 68, 0.33, 0.43, 0.61, 0.72, 1];
  const clouds = [0, 0.47, 0.28, -5, 0.78, 0.55, 0.82, 0, 0.12, 0.18, 0.66];
  const warps = [0.55, 0.61, 0.72, 0.84, 0, 48];

  if (scenario === "rings" || scenario === "all") {
    add(20, 2, ringsA);
    if (scenario === "rings") add(21, 2, ringsB);
  }
  if (scenario === "clouds" || scenario === "all") {
    add(10, 1, plaitsA);
    add(30, 3, clouds);
  }
  if (scenario === "warps") {
    add(10, 1, plaitsA);
    add(11, 1, plaitsB);
    add(40, 4, warps);
  }
  if (scenario === "all") {
    add(40, 4, warps);
    add(50, 5, []);
    customPassThrough(50);
    connect(10, 0, 20, 0);
    connect(10, 0, 40, 0);
    connect(20, 0, 40, 1);
    connect(40, 0, 30, 0);
    connect(40, 1, 30, 1);
    connect(10, 1, 50, 0);
    master(30, 0, 0);
    master(30, 1, 1);
    master(50, 0, 0);
  } else if (scenario === "rings") {
    master(20, 0, 0);
    master(21, 0, 1);
  } else if (scenario === "clouds") {
    connect(10, 0, 30, 0);
    connect(10, 1, 30, 1);
    master(30, 0, 0);
    master(30, 1, 1);
  } else if (scenario === "warps") {
    connect(10, 0, 40, 0);
    connect(11, 0, 40, 1);
    master(40, 0, 0);
    master(40, 1, 1);
  }

  check(module._goho_rack_010_commit_patch(handle), "commit graph");
  assert.equal(module._goho_rack_010_active_revision(handle), 1,
    "commit is queued before the process boundary");
  check(module._goho_rack_010_process(handle, scratch, 1), "activate graph");
  assert.equal(module._goho_rack_010_active_revision(handle), 2,
    "first positive process block activates the graph");
  if (scenario === "rings" || scenario === "all")
    check(module._goho_rack_010_trigger_module(handle, 20), "trigger Rings A");
  if (scenario === "rings")
    check(module._goho_rack_010_trigger_module(handle, 21), "trigger Rings B");
}

function render(frames) {
  const output = new Float32Array(frames * 2);
  let offset = 0;
  let index = 0;
  const started = performance.now();
  while (offset < frames) {
    const count = Math.min(pattern[index++ % pattern.length], frames - offset);
    check(module._goho_rack_010_process(handle, scratch, count), "process audio block");
    const heapOffset = scratch >>> 2;
    for (let frame = 0; frame < count * 2; ++frame)
      output[offset * 2 + frame] = module.HEAPF32[heapOffset + frame];
    offset += count;
  }
  return { output, milliseconds: performance.now() - started };
}

for (const scenario of ["rings", "clouds", "warps", "all"]) {
  module = await createGohoRack010({ wasmBinary });
  assert.equal(module._goho_rack_010_abi_version(), 1);
  handle = module._goho_rack_010_create(48000);
  assert.equal(handle, 1);
  scratch = module._malloc(512 * 2 * Float32Array.BYTES_PER_ELEMENT);
  configure(scenario);
  const frames = scenario === "clouds" || scenario === "all" ? 32768 : 8192;
  const wasm = render(frames);
  const native = spawnSync(nativePath, ["--emit", scenario, String(frames)],
    { maxBuffer: frames * 8 + 1024 * 1024 });
  assert.equal(native.status, 0, `Native ${scenario} emitter failed: ${native.stderr}`);
  assert.equal(native.stdout.byteLength, wasm.output.byteLength);
  const nativePcm = new Float32Array(native.stdout.buffer,
    native.stdout.byteOffset, native.stdout.byteLength / 4);
  let absoluteSum = 0;
  let maxAbsolute = 0;
  let energy = 0;
  for (let i = 0; i < wasm.output.length; ++i) {
    const difference = Math.abs(wasm.output[i] - nativePcm[i]);
    absoluteSum += difference;
    maxAbsolute = Math.max(maxAbsolute, difference);
    energy += wasm.output[i] * wasm.output[i];
  }
  const meanAbsolute = absoluteSum / wasm.output.length;
  assert.ok(Number.isFinite(energy) && energy > 0.01, `${scenario} WASM PCM is audible`);
  assert.ok(meanAbsolute < 0.002 && maxAbsolute < 0.05,
    `${scenario} PCM parity tolerance: mean=${meanAbsolute} max=${maxAbsolute}`);
  const nativeRenderUs = Number(/PCM_RENDER_US=(\d+)/.exec(native.stderr)?.[1] ?? NaN);
  console.log(`PASS ${scenario}: frames=${frames}, mean_abs=${meanAbsolute.toExponential(3)}, ` +
    `max_abs=${maxAbsolute.toExponential(3)}, native_process_ms=${(nativeRenderUs / 1000).toFixed(2)}, ` +
    `wasm_process_ms=${wasm.milliseconds.toFixed(2)}`);
  check(module._goho_rack_010_destroy(handle), "dispose Rack context");
}
