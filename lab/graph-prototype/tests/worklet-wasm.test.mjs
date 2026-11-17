import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { addNode, createDefaultDraft, moveNode, removeNode, setParameter as setDraftParameter } from "../graph-model.mjs";
import { createGohoDspGraphV1 } from "../hardware-config.mjs";

const wasmBuffer = await readFile(new URL("../../../docs/goho/interop/artifacts/goho_web_dsp.wasm", import.meta.url));
const wasmBytes = wasmBuffer.buffer.slice(wasmBuffer.byteOffset, wasmBuffer.byteOffset + wasmBuffer.byteLength);

class TestPort {
  listeners = new Set();
  messages = [];
  onmessage = null;
  addEventListener(type, listener) { if (type === "message") this.listeners.add(listener); }
  removeEventListener(type, listener) { if (type === "message") this.listeners.delete(listener); }
  start() {}
  postMessage(message) {
    this.messages.push(message);
    const event = { data: message };
    for (const listener of this.listeners) listener(event);
  }
}

function responseFor(port, predicate) {
  return new Promise((resolve) => {
    const listener = (event) => {
      if (!predicate(event.data)) return;
      port.removeEventListener("message", listener);
      resolve(event.data);
    };
    port.addEventListener("message", listener);
  });
}

function rms(samples) {
  return Math.sqrt(samples.reduce((sum, sample) => sum + sample * sample, 0) / samples.length);
}

function countPositiveCrossings(samples) {
  let count = 0;
  for (let i = 1; i < samples.length; i += 1) if (samples[i - 1] <= 0 && samples[i] > 0) count += 1;
  return count;
}

test("GOHO WASM renders audio and applies real graph and parameter changes through the worklet protocol", async () => {
  const original = {
    AudioWorkletProcessor: globalThis.AudioWorkletProcessor,
    WorkerGlobalScope: globalThis.WorkerGlobalScope,
    registerProcessor: globalThis.registerProcessor,
    sampleRate: globalThis.sampleRate
  };
  let Processor;
  globalThis.sampleRate = 48000;
  globalThis.AudioWorkletProcessor = class { constructor() { this.port = new TestPort(); } };
  globalThis.registerProcessor = (_name, processor) => { Processor = processor; };

  try {
    await import(`../audio/goho_web_dsp_worklet_processor.mjs?test=${Date.now()}`);
    assert.equal(typeof Processor, "function");
    const processor = new Processor();
    const initialized = responseFor(processor.port, (message) => message.type === "ready" || message.type === "error");
    await processor.port.onmessage({ data: { type: "initialize", wasmBytes: wasmBytes.slice(0) } });
    const ready = await initialized;
    assert.equal(ready.type, "ready", ready.message);
    assert.equal(ready.abiVersion, 1);

    let requestId = 1;
    async function command(type, values = {}, responseType) {
      const id = requestId++;
      const response = responseFor(processor.port, (message) => message.requestId === id && message.type === responseType);
      processor.port.onmessage({ data: { type, requestId: id, ...values } });
      return response;
    }
    function renderBlock(frames = 128) {
      const left = new Float32Array(frames);
      const right = new Float32Array(frames);
      assert.equal(processor.process([], [[left, right]]), true);
      return { left, right };
    }
    function renderMany(blocks, frames = 128) {
      const result = [];
      for (let index = 0; index < blocks; index += 1) result.push(...renderBlock(frames).left);
      return result;
    }
    async function applyGraph(draft) {
      const graph = createGohoDspGraphV1(draft);
      const id = requestId++;
      const ack = responseFor(processor.port, (message) => message.type === "graph-applied" && message.requestId === id);
      processor.port.onmessage({ data: { type: "apply-graph", requestId: id, json: JSON.stringify(graph) } });
      renderBlock(); // Graph Apply is acknowledged only after GOHO processes a block edge.
      return { graph, ack: await ack };
    }
    async function setParameter(nodeId, parameterId, value) {
      const id = requestId++;
      const ack = responseFor(processor.port, (message) => message.type === "parameter-set" && message.requestId === id);
      processor.port.onmessage({ data: { type: "set-parameter", requestId: id, nodeId, protocolParameterKey: parameterId, value } });
      renderBlock(); // Parameter updates share the ABI's block-edge activation contract.
      return ack;
    }

    let draft = createDefaultDraft();
    assert.equal((await applyGraph(draft)).ack.status, 0);
    const at220 = renderMany(32);
    assert.ok(at220.some((sample) => Math.abs(sample) > 0.01), "GOHO DSP must emit nonzero OSC samples");
    const crossings220 = countPositiveCrossings(at220);

    assert.equal((await setParameter("osc-main", "frequency_hz", 440)).status, 0);
    renderBlock(); // Activate the staged parameter change at a processing boundary.
    const at440 = renderMany(32);
    const crossings440 = countPositiveCrossings(at440);
    assert.ok(crossings440 > crossings220 * 1.7, `frequency update should change measured crossings (${crossings220} -> ${crossings440})`);
    const stereo = renderBlock();
    assert.deepEqual(stereo.left, stereo.right, "mono graph output is duplicated to stereo");

    const beforeGain = rms(renderMany(16));
    assert.equal((await setParameter("master-main", "gain", 0.15)).status, 0);
    renderBlock();
    const afterGain = rms(renderMany(16));
    assert.ok(afterGain < beforeGain * 0.4, `Master Volume should attenuate output (${beforeGain} -> ${afterGain})`);

    draft = addNode(draft, "filter", "chain_a", "filter-low");
    draft = setDraftParameter(draft, "filter-low", "cutoff_hz", 80);
    draft = addNode(draft, "reverb", "chain_a", "reverb-main");
    draft = setDraftParameter(draft, "reverb-main", "mix", 1);
    draft = setDraftParameter(draft, "reverb-main", "decay", 0.9);
    const firstOrder = await applyGraph(draft);
    assert.equal(firstOrder.ack.status, 0);
    assert.deepEqual(firstOrder.graph.parallel.chain_a.map((node) => node.id), ["filter-low", "reverb-main"]);
    renderBlock();
    const filteredReverb = renderMany(16);
    assert.ok(filteredReverb.every(Number.isFinite));

    draft = moveNode(draft, "reverb-main", "chain_a", 0);
    const reordered = await applyGraph(draft);
    assert.equal(reordered.ack.status, 0);
    assert.deepEqual(reordered.graph.parallel.chain_a.map((node) => node.id), ["reverb-main", "filter-low"]);
    renderBlock();
    const reorderedAudio = renderMany(16);
    assert.ok(reorderedAudio.every(Number.isFinite));

    draft = removeNode(draft, "filter-low");
    draft = removeNode(draft, "reverb-main");
    assert.equal((await applyGraph(draft)).ack.status, 0);
    renderBlock();
    const restoredAudio = renderMany(8);
    assert.ok(restoredAudio.some((sample) => Math.abs(sample) > 0.001), "removing effects must leave the running source audible");

    draft = setDraftParameter(draft, "osc-main", "frequency_hz", 1000);
    assert.equal((await applyGraph(draft)).ack.status, 0);
    renderBlock();
    const noFilterRms = rms(renderMany(16));
    draft = addNode(draft, "filter", "chain_b", "filter-b");
    draft = setDraftParameter(draft, "filter-b", "cutoff_hz", 50);
    assert.equal((await applyGraph(draft)).ack.status, 0);
    renderBlock();
    const chainBLowCutRms = rms(renderMany(16));
    draft = setDraftParameter(draft, "filter-b", "cutoff_hz", 6000);
    assert.equal((await applyGraph(draft)).ack.status, 0);
    renderBlock();
    const chainBHighCutRms = rms(renderMany(16));
    assert.ok(chainBLowCutRms < noFilterRms * 0.7, `Filter in Chain B should attenuate the merged audio (${noFilterRms} -> ${chainBLowCutRms})`);
    assert.ok(chainBHighCutRms > chainBLowCutRms * 1.5, `Filter cutoff changes should affect Chain B audio (${chainBLowCutRms} -> ${chainBHighCutRms})`);

    const invalidAck = await command("apply-graph", { json: "{}" }, "error");
    assert.equal(invalidAck.status, -3);
    assert.equal(invalidAck.phase, "apply-graph");
    assert.equal(invalidAck.requestId, requestId - 1);
    const afterRejectedGraph = renderMany(8);
    assert.ok(afterRejectedGraph.some((sample) => Math.abs(sample) > 0.001), "invalid graph must not silence the last valid graph");

    for (let i = 0; i < 256; i += 1) renderBlock();
    const metrics = processor.port.messages.filter((message) => message.type === "metrics").at(-1);
    assert.equal(metrics.windowBlocks, 256);
    assert.equal(metrics.sampleRate, 48000);
    assert.equal(metrics.quantumFramesMin, 128);
    assert.equal(metrics.quantumFramesMax, 128);
    assert.ok(Number.isFinite(metrics.dspMeanMs));
    assert.ok(metrics.dspP95Ms <= metrics.dspP99Ms);
    assert.ok(metrics.dspP99Ms <= metrics.dspMaxMs);
    assert.equal(metrics.processErrors, 0);
    assert.ok(metrics.wasmMemoryBytes > 0);

    const disposed = responseFor(processor.port, (message) => message.type === "disposed" && message.requestId === requestId);
    await processor.port.onmessage({ data: { type: "dispose", requestId } });
    assert.ok(await disposed);
    assert.equal(processor.process([], [[new Float32Array(128), new Float32Array(128)]]), false);
  } finally {
    globalThis.AudioWorkletProcessor = original.AudioWorkletProcessor;
    globalThis.WorkerGlobalScope = original.WorkerGlobalScope;
    globalThis.registerProcessor = original.registerProcessor;
    if (original.sampleRate === undefined) delete globalThis.sampleRate;
    else globalThis.sampleRate = original.sampleRate;
  }
});

test("AudioWorklet keeps running when its scope has no performance.now timer", async () => {
  const original = {
    AudioWorkletProcessor: globalThis.AudioWorkletProcessor,
    WorkerGlobalScope: globalThis.WorkerGlobalScope,
    registerProcessor: globalThis.registerProcessor,
    sampleRate: globalThis.sampleRate,
    performance: Object.getOwnPropertyDescriptor(globalThis, "performance")
  };
  let Processor;
  globalThis.sampleRate = 48000;
  globalThis.performance = undefined;
  globalThis.AudioWorkletProcessor = class { constructor() { this.port = new TestPort(); } };
  globalThis.registerProcessor = (_name, processor) => { Processor = processor; };

  try {
    await import(`../audio/goho_web_dsp_worklet_processor.mjs?no-high-resolution-timer=${Date.now()}`);
    const processor = new Processor();
    const initialized = responseFor(processor.port, (message) => message.type === "ready" || message.type === "error");
    processor.port.onmessage({ data: { type: "initialize", requestId: 0, wasmBytes: wasmBytes.slice(0) } });
    assert.equal((await initialized).type, "ready");
    const graph = createGohoDspGraphV1(createDefaultDraft());
    const applied = responseFor(processor.port, (message) => message.type === "graph-applied");
    processor.port.onmessage({ data: { type: "apply-graph", requestId: 1, json: JSON.stringify(graph) } });
    assert.equal(processor.port.messages.some((message) => message.type === "graph-applied"), false);
    processor.process([], [[new Float32Array(128), new Float32Array(128)]]);
    assert.equal((await applied).status, 0);
    for (let block = 0; block < 256; block += 1) {
      assert.equal(processor.process([], [[new Float32Array(128), new Float32Array(128)]]), true);
    }
    const metrics = processor.port.messages.filter((message) => message.type === "metrics").at(-1);
    assert.equal(metrics.timingSource, "unavailable");
    assert.equal(metrics.dspMeanMs, null);
    assert.equal(metrics.workletP99Ms, null);
    assert.equal(metrics.processErrors, 0);
  } finally {
    globalThis.AudioWorkletProcessor = original.AudioWorkletProcessor;
    globalThis.WorkerGlobalScope = original.WorkerGlobalScope;
    globalThis.registerProcessor = original.registerProcessor;
    if (original.sampleRate === undefined) delete globalThis.sampleRate;
    else globalThis.sampleRate = original.sampleRate;
    if (original.performance) Object.defineProperty(globalThis, "performance", original.performance);
    else delete globalThis.performance;
  }
});
