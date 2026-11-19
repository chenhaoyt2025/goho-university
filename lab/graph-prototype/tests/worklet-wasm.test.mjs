import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { addNode, createDefaultDraft, moveNode, removeNode, setParameter as setDraftParameter } from "../graph-model.mjs";
import { createGohoDspGraphV1 } from "../hardware-config.mjs";
import { analyzePcmFrequency, isStableFrequency } from "../audio/pcm-analysis.mjs";

const wasmBuffer = await readFile(new URL("../../../docs/goho/interop/artifacts/goho_web_dsp.wasm", import.meta.url));
const wasmBytes = wasmBuffer.buffer.slice(wasmBuffer.byteOffset, wasmBuffer.byteOffset + wasmBuffer.byteLength);

class TestPort {
  listeners = new Set();
  messages = [];
  transfers = [];
  onmessage = null;
  addEventListener(type, listener) { if (type === "message") this.listeners.add(listener); }
  removeEventListener(type, listener) { if (type === "message") this.listeners.delete(listener); }
  start() {}
  postMessage(message, transfer = []) {
    this.messages.push(message);
    this.transfers.push({ message, transfer });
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

function legacyRollingAnalyserEstimate(windows, sampleRate) {
  let crossings = 0;
  let sampleCount = 0;
  for (const samples of windows) {
    for (let index = 1; index < samples.length; index += 1) {
      if (samples[index - 1] <= 0 && samples[index] > 0) crossings += 1;
    }
    sampleCount += samples.length;
  }
  return crossings * sampleRate / sampleCount;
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
      assert.equal(processor.port.messages.some((message) => message.type === "graph-applied" && message.requestId === id), false,
        "ABI acceptance is not a Graph activation acknowledgment");
      renderBlock(); // Graph Apply is acknowledged only after GOHO processes a block edge.
      return { graph, requestId: id, ack: await ack };
    }
    async function setParameter(nodeId, parameterId, value, options = {}) {
      const id = requestId++;
      const ack = responseFor(processor.port, (message) => message.type === "parameter-set" && message.requestId === id);
      processor.port.onmessage({ data: { type: "set-parameter", requestId: id, nodeId, protocolParameterKey: parameterId, value, ...options } });
      renderBlock(); // Parameter updates share the ABI's block-edge activation contract.
      return await ack;
    }
    async function capturePcm(sampleCount) {
      const id = requestId++;
      const captured = responseFor(processor.port, (message) => message.type === "pcm-captured" && message.requestId === id);
      processor.port.onmessage({ data: { type: "capture-pcm", requestId: id, sampleCount } });
      while (!processor.port.messages.some((message) => message.type === "pcm-captured" && message.requestId === id)) renderBlock();
      return await captured;
    }

    const invalidCapture = await command("capture-pcm", { sampleCount: 16385 }, "error");
    assert.equal(invalidCapture.code, "GOHO_INVALID_PCM_CAPTURE");

    let draft = createDefaultDraft();
    const initialGraph = await applyGraph(draft);
    assert.equal(initialGraph.ack.status, 0);
    assert.equal(initialGraph.ack.phase, "block-edge");
    assert.equal(initialGraph.ack.activated, true);
    assert.equal(initialGraph.ack.requestId, initialGraph.requestId);
    assert.equal(initialGraph.ack.lastAppliedGraphRequestId, initialGraph.requestId);
    assert.equal(initialGraph.ack.sampleRate, 48000);
    assert.equal(initialGraph.ack.activationEvidence, "wasm-process-returned-0-at-48000hz");
    assert.equal(initialGraph.ack.pendingGraphRequestId, null);
    assert.ok(initialGraph.ack.graphGeneration > 0);
    assert.ok(initialGraph.ack.renderBlockCount > 0);
    assert.ok(initialGraph.ack.successfulProcessBlockCount > 0);
    assert.equal(initialGraph.ack.lastRenderFrames, 128);
    assert.equal(processor.port.messages.some((message) => message.type === "metrics"), false,
      "activation confirmation must not wait for the 256-block metrics window");
    const at220 = renderMany(32);
    assert.ok(at220.some((sample) => Math.abs(sample) > 0.01), "GOHO DSP must emit nonzero OSC samples");
    const crossings220 = countPositiveCrossings(at220);
    const preUpdate = await capturePcm(8192);
    const preMeasure = analyzePcmFrequency(preUpdate.pcm, preUpdate.sampleRate);
    assert.equal(preUpdate.sampleCount, 8192);
    assert.equal(preUpdate.lastAppliedGraphRequestId, initialGraph.requestId);
    assert.ok(Math.abs(preMeasure.frequencyHz - 220) <= 2, `pre-update PCM frequency ${preMeasure.frequencyHz} Hz`);
    assert.equal(processor.port.messages.filter((message) => message.type === "pcm-captured").length, 1,
      "PCM is transferred once per explicitly requested capture, not once per audio block");

    const priorRollingSamples = renderMany(128);
    const to440 = await setParameter("osc-main", "frequency_hz", 440, { captureTransitionBlock: true });
    assert.equal(to440.status, 0);
    assert.equal(to440.phase, "block-edge");
    assert.equal(to440.transitionPcmFrames, 128);
    assert.ok(to440.transitionPcm instanceof Float32Array);
    const transitionMeasure = analyzePcmFrequency(to440.transitionPcm, to440.sampleRate);
    assert.equal(transitionMeasure.sampleCount, 128);
    assert.equal(to440.lastAppliedParameterRequestId, to440.requestId);
    const oldTimeline = priorRollingSamples.concat(Array.from(to440.transitionPcm));
    const legacyWindows = [];
    const appendBlocks = (count) => {
      for (let index = 0; index < count; index += 1) oldTimeline.push(...renderBlock().left);
      legacyWindows.push(Float32Array.from(oldTimeline.slice(-16384)));
    };
    appendBlocks(68); // The old browser test first sampled after about 180 ms.
    appendBlocks(15); // It then sampled two more overlapping rolling windows 40 ms apart.
    appendBlocks(15);
    const legacyTransitionEstimate = legacyRollingAnalyserEstimate(legacyWindows, 48000);
    assert.ok(legacyTransitionEstimate < 440 - 20, `the old rolling-window metric should include pre-update samples (${legacyTransitionEstimate} Hz)`);
    const at440 = renderMany(32);
    const crossings440 = countPositiveCrossings(at440);
    assert.ok(crossings440 > crossings220 * 1.7, `frequency update should change measured crossings (${crossings220} -> ${crossings440})`);
    const settled440 = [];
    const settledCaptures = [];
    for (let index = 0; index < 3; index += 1) {
      const capture = await capturePcm(8192);
      settledCaptures.push(capture);
      settled440.push(analyzePcmFrequency(capture.pcm, capture.sampleRate));
      assert.equal(capture.lastAppliedParameterRequestId, to440.requestId);
    }
    assert.ok(isStableFrequency(settled440, 440, 2), `stable 440 Hz windows: ${settled440.map((item) => item.frequencyHz).join(", ")}`);
    const to220 = await setParameter("osc-main", "frequency_hz", 220, { captureTransitionBlock: true });
    assert.equal(to220.lastAppliedParameterRequestId, to220.requestId);
    assert.equal(to220.transitionPcmFrames, 128);
    const settled220 = [];
    const settled220Captures = [];
    for (let index = 0; index < 3; index += 1) {
      const capture = await capturePcm(8192);
      settled220Captures.push(capture);
      settled220.push(analyzePcmFrequency(capture.pcm, 48000));
    }
    assert.ok(isStableFrequency(settled220, 220, 2), `stable 220 Hz windows: ${settled220.map((item) => item.frequencyHz).join(", ")}`);
    const rapid330 = await setParameter("osc-main", "frequency_hz", 330);
    const rapid440 = await setParameter("osc-main", "frequency_hz", 440);
    assert.ok(rapid440.requestId > rapid330.requestId);
    assert.equal(rapid440.lastAppliedParameterRequestId, rapid440.requestId);
    const rapidPcm = await capturePcm(8192);
    const rapidMeasure = analyzePcmFrequency(rapidPcm.pcm, rapidPcm.sampleRate);
    assert.ok(Math.abs(rapidMeasure.frequencyHz - 440) <= 2, `latest rapid update frequency ${rapidMeasure.frequencyHz} Hz`);
    assert.equal(processor.port.messages.filter((message) => message.type === "pcm-captured").length, 8,
      "PCM transfers occur only for the eight explicit captures in this test");
    const capturedReplies = processor.port.transfers.filter((entry) => entry.message.type === "pcm-captured");
    assert.equal(capturedReplies.length, 8);
    assert.ok(capturedReplies.every((entry) => entry.transfer.length === 1 && entry.transfer[0] === entry.message.pcm.buffer),
      "each bounded PCM window transfers its backing ArrayBuffer once");
    if (process.env.GOHO_PCM_DIAGNOSTICS === "1") {
      const evidence = (capture, analysis) => ({
        sampleCount: capture.sampleCount,
        sampleRate: capture.sampleRate,
        frequencyHz: analysis.frequencyHz,
        rms: analysis.rms,
        positiveCrossings: analysis.positiveCrossings,
        sha256: createHash("sha256").update(Buffer.from(capture.pcm.buffer, capture.pcm.byteOffset, capture.pcm.byteLength)).digest("hex"),
        first8: Array.from(capture.pcm.slice(0, 8))
      });
      process.stdout.write("GOHO_PCM_EVIDENCE " + JSON.stringify({
        pre220: evidence(preUpdate, preMeasure),
        legacyOverlappingWindowEstimateHz: legacyTransitionEstimate,
        transitionBlock440: evidence({ sampleCount: to440.transitionPcm.length, sampleRate: to440.sampleRate, pcm: to440.transitionPcm }, transitionMeasure),
        stable440: settledCaptures.map((capture, index) => evidence(capture, settled440[index])),
        transitionBlock220: evidence({ sampleCount: to220.transitionPcm.length, sampleRate: to220.sampleRate, pcm: to220.transitionPcm }, analyzePcmFrequency(to220.transitionPcm, to220.sampleRate)),
        stable220: settled220Captures.map((capture, index) => evidence(capture, settled220[index])),
        rapid440: evidence(rapidPcm, rapidMeasure)
      }) + "\n");
    }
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
    assert.equal(firstOrder.ack.lastAppliedGraphRequestId, firstOrder.requestId);
    assert.equal(firstOrder.ack.graphGeneration, initialGraph.ack.graphGeneration + 1);
    assert.deepEqual(firstOrder.graph.parallel.chain_a.map((node) => node.id), ["filter-low", "reverb-main"]);
    renderBlock();
    const filteredReverb = renderMany(16);
    assert.ok(filteredReverb.every(Number.isFinite));

    draft = moveNode(draft, "reverb-main", "chain_a", 0);
    const reordered = await applyGraph(draft);
    assert.equal(reordered.ack.status, 0);
    assert.equal(reordered.ack.lastAppliedGraphRequestId, reordered.requestId);
    assert.equal(reordered.ack.graphGeneration, firstOrder.ack.graphGeneration + 1);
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

test("worklet refuses activation confirmation at a sample rate without an ABI activation proof", async () => {
  const original = {
    AudioWorkletProcessor: globalThis.AudioWorkletProcessor,
    registerProcessor: globalThis.registerProcessor,
    sampleRate: globalThis.sampleRate
  };
  let Processor;
  globalThis.sampleRate = 44100;
  globalThis.AudioWorkletProcessor = class { constructor() { this.port = new TestPort(); } };
  globalThis.registerProcessor = (_name, processor) => { Processor = processor; };
  try {
    await import(`../audio/goho_web_dsp_worklet_processor.mjs?unsupported-rate=${Date.now()}`);
    const processor = new Processor();
    const response = responseFor(processor.port, (message) => message.type === "error" && message.requestId === 0);
    processor.port.onmessage({ data: { type: "initialize", requestId: 0, wasmBytes: wasmBytes.slice(0) } });
    const error = await response;
    assert.equal(error.code, "GOHO_UNSUPPORTED_SAMPLE_RATE");
    assert.equal(error.phase, "verify-sample-rate");
    assert.equal(processor.ready, false);
  } finally {
    globalThis.AudioWorkletProcessor = original.AudioWorkletProcessor;
    globalThis.registerProcessor = original.registerProcessor;
    if (original.sampleRate === undefined) delete globalThis.sampleRate;
    else globalThis.sampleRate = original.sampleRate;
  }
});

test("actual GOHO WASM keeps accepted Graph pending without processing, returns BUSY, then matches retries by ID", async () => {
  const original = {
    AudioWorkletProcessor: globalThis.AudioWorkletProcessor,
    registerProcessor: globalThis.registerProcessor,
    sampleRate: globalThis.sampleRate
  };
  let Processor;
  globalThis.sampleRate = 48000;
  globalThis.AudioWorkletProcessor = class { constructor() { this.port = new TestPort(); } };
  globalThis.registerProcessor = (_name, processor) => { Processor = processor; };
  try {
    await import(`../audio/goho_web_dsp_worklet_processor.mjs?busy-lifecycle=${Date.now()}`);
    const processor = new Processor();
    const initialized = responseFor(processor.port, (message) => message.type === "ready" || message.type === "error");
    processor.port.onmessage({ data: { type: "initialize", requestId: 0, wasmBytes: wasmBytes.slice(0) } });
    assert.equal((await initialized).type, "ready");
    const graph = JSON.stringify(createGohoDspGraphV1(createDefaultDraft()));

    const firstAck = responseFor(processor.port, (message) => message.type === "graph-applied" && message.requestId === 11);
    processor.port.onmessage({ data: { type: "apply-graph", requestId: 11, json: graph } });
    assert.equal(processor.pendingGraphRequestId, 11);
    assert.equal(processor.port.messages.some((message) => message.type === "graph-applied" && message.requestId === 11), false);

    const busy = responseFor(processor.port, (message) => message.type === "error" && message.requestId === 12);
    processor.port.onmessage({ data: { type: "apply-graph", requestId: 12, json: graph } });
    const busyReply = await busy;
    assert.equal(busyReply.status, -4);
    assert.equal(busyReply.code, "GOHO_DSP_BUSY");
    assert.equal(processor.pendingGraphRequestId, 11);

    processor.process([], [[new Float32Array(128), new Float32Array(128)]]);
    const first = await firstAck;
    assert.equal(first.lastAppliedGraphRequestId, 11);
    assert.equal(first.graphGeneration, 1);

    const retryAck = responseFor(processor.port, (message) => message.type === "graph-applied" && message.requestId === 13);
    processor.port.onmessage({ data: { type: "apply-graph", requestId: 13, json: graph } });
    processor.process([], [[new Float32Array(128), new Float32Array(128)]]);
    const retried = await retryAck;
    assert.equal(retried.requestId, 13);
    assert.equal(retried.lastAppliedGraphRequestId, 13);
    assert.equal(retried.graphGeneration, 2);
  } finally {
    globalThis.AudioWorkletProcessor = original.AudioWorkletProcessor;
    globalThis.registerProcessor = original.registerProcessor;
    if (original.sampleRate === undefined) delete globalThis.sampleRate;
    else globalThis.sampleRate = original.sampleRate;
  }
});

test("actual GOHO WASM never confirms a pending Graph without a positive process block and Dispose cancels it", async () => {
  const original = {
    AudioWorkletProcessor: globalThis.AudioWorkletProcessor,
    registerProcessor: globalThis.registerProcessor,
    sampleRate: globalThis.sampleRate
  };
  let Processor;
  globalThis.sampleRate = 48000;
  globalThis.AudioWorkletProcessor = class { constructor() { this.port = new TestPort(); } };
  globalThis.registerProcessor = (_name, processor) => { Processor = processor; };
  try {
    await import(`../audio/goho_web_dsp_worklet_processor.mjs?no-render-confirmation=${Date.now()}`);
    const processor = new Processor();
    const initialized = responseFor(processor.port, (message) => message.type === "ready" || message.type === "error");
    processor.port.onmessage({ data: { type: "initialize", requestId: 0, wasmBytes: wasmBytes.slice(0) } });
    assert.equal((await initialized).type, "ready");
    const graph = JSON.stringify(createGohoDspGraphV1(createDefaultDraft()));
    const failure = responseFor(processor.port, (message) => message.type === "error" && message.requestId === 21);
    processor.port.onmessage({ data: { type: "apply-graph", requestId: 21, json: graph } });
    assert.equal(processor.process([], [[new Float32Array(0), new Float32Array(0)]]), true);
    assert.equal(processor.port.messages.some((message) => message.type === "graph-applied" && message.requestId === 21), false);
    assert.equal(processor.renderBlockCount, 0);

    const disposed = responseFor(processor.port, (message) => message.type === "disposed" && message.requestId === 22);
    processor.port.onmessage({ data: { type: "dispose", requestId: 22 } });
    const cancelled = await failure;
    assert.equal(cancelled.code, "GOHO_REQUEST_CANCELLED");
    assert.equal(cancelled.graphAccepted, true);
    assert.ok(await disposed);
    assert.equal(processor.process([], [[new Float32Array(128), new Float32Array(128)]]), false);
  } finally {
    globalThis.AudioWorkletProcessor = original.AudioWorkletProcessor;
    globalThis.registerProcessor = original.registerProcessor;
    if (original.sampleRate === undefined) delete globalThis.sampleRate;
    else globalThis.sampleRate = original.sampleRate;
  }
});
