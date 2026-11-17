import test from "node:test";
import assert from "node:assert/strict";
import { createDefaultDraft } from "../graph-model.mjs";
import { createGohoDspGraphV1 } from "../hardware-config.mjs";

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
    this.onmessage?.(event);
    for (const listener of this.listeners) listener(event);
  }
}

test("real GOHO WASM executes through the AudioWorklet processor protocol shim", async () => {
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
    await import(`../audio/goho_web_dsp_worklet_processor.mjs?test=${Date.now()}`);
    assert.equal(typeof Processor, "function");
    const processor = new Processor();
    const ready = new Promise((resolve, reject) => {
      processor.port.addEventListener("message", (event) => {
        if (event.data.type === "ready") resolve(event.data);
        if (event.data.type === "error") reject(new Error(event.data.message));
      });
    });
    await processor.port.onmessage({ data: { type: "initialize" } });
    const initialized = await ready;
    assert.equal(initialized.abiVersion, 1);

    const graphAck = new Promise((resolve) => processor.port.addEventListener("message", (event) => {
      if (event.data.type === "graph-applied" && event.data.requestId === 1) resolve(event.data);
    }));
    const graph = createGohoDspGraphV1(createDefaultDraft());
    await processor.port.onmessage({ data: { type: "apply-graph", requestId: 1, json: JSON.stringify(graph) } });
    assert.equal((await graphAck).status, 0);

    const left = new Float32Array(128);
    const right = new Float32Array(128);
    assert.equal(processor.process([], [[left, right]]), true);
    assert.ok(left.some((sample) => Math.abs(sample) > 0.01), "GOHO DSP should produce nonzero audio samples");
    assert.deepEqual(left, right, "mono graph output is duplicated to stereo");

    const parameterAck = new Promise((resolve) => processor.port.addEventListener("message", (event) => {
      if (event.data.type === "parameter-set" && event.data.requestId === 2) resolve(event.data);
    }));
    await processor.port.onmessage({ data: { type: "set-parameter", requestId: 2, nodeId: "osc-main", parameterId: "frequency_hz", value: 440 } });
    assert.equal((await parameterAck).status, 0);

    const disposed = new Promise((resolve) => processor.port.addEventListener("message", (event) => {
      if (event.data.type === "disposed" && event.data.requestId === 3) resolve(event.data);
    }));
    await processor.port.onmessage({ data: { type: "dispose", requestId: 3 } });
    assert.ok(await disposed);
    assert.equal(processor.process([], [[left, right]]), false);
  } finally {
    globalThis.AudioWorkletProcessor = original.AudioWorkletProcessor;
    globalThis.registerProcessor = original.registerProcessor;
    if (original.sampleRate === undefined) delete globalThis.sampleRate;
    else globalThis.sampleRate = original.sampleRate;
  }
});
