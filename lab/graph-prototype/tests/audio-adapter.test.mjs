import test from "node:test";
import assert from "node:assert/strict";
import { createGohoAudioRuntime } from "../audio/goho-audio-adapter.mjs";
import { createDefaultDraft, setParameter } from "../graph-model.mjs";
import { createGohoDspGraphV1 } from "../hardware-config.mjs";
import { PARAMETER_IDS } from "../module-catalog.mjs";

class FakePort {
  static parameterDelayMs = 0;
  listeners = new Set();
  messages = [];
  transfers = [];
  addEventListener(type, listener) { if (type === "message") this.listeners.add(listener); }
  removeEventListener(type, listener) { if (type === "message") this.listeners.delete(listener); }
  start() {}
  postMessage(message, transfer = []) {
    this.messages.push(message);
    this.transfers.push(transfer);
    const reply = message.type === "initialize" ? { type: "ready", abiVersion: 1 }
      : message.type === "apply-graph" ? { type: "graph-applied", requestId: message.requestId, status: 0 }
        : message.type === "set-parameter" ? { type: "parameter-set", requestId: message.requestId, status: 0 }
          : message.type === "dispose" ? { type: "disposed", requestId: message.requestId }
            : null;
    if (reply) {
      const deliver = () => { for (const listener of this.listeners) listener({ data: reply }); };
      if (message.type === "set-parameter" && FakePort.parameterDelayMs) setTimeout(deliver, FakePort.parameterDelayMs);
      else queueMicrotask(deliver);
    }
  }
}

class FakeAudioWorkletNode {
  constructor() { this.port = new FakePort(); this.disconnected = false; }
  connect() {}
  disconnect() { this.disconnected = true; }
}

test("AudioWorklet adapter initializes, applies graphs, updates parameters, and disposes", async () => {
  const priorNode = globalThis.AudioWorkletNode;
  globalThis.AudioWorkletNode = FakeAudioWorkletNode;
  const addedModules = [];
  const context = { audioWorklet: { async addModule(url) { addedModules.push(String(url)); } } };
  const metrics = [];
  const wasmUrl = new URL("../../../docs/goho/interop/artifacts/goho_web_dsp.wasm", import.meta.url).href;
  let runtime;
  try {
    runtime = await createGohoAudioRuntime(context, {
      manifest: { interfaces: { web_dsp_abi_version: 1 } },
      wasmBytes: new ArrayBuffer(8),
      wasmUrl,
      patch: createGohoDspGraphV1(createDefaultDraft()),
      onMetrics: (message) => metrics.push(message)
    });
    assert.equal(addedModules.length, 1);
    const initialize = runtime.node.port.messages.find((message) => message.type === "initialize");
    assert.equal(initialize.wasmBytes.byteLength, 8);
    assert.equal(runtime.node.port.transfers[0].length, 1);
    assert.equal(runtime.node.port.messages.filter((message) => message.type === "apply-graph").length, 1);

    const nextDraft = setParameter(createDefaultDraft(), "master-main", "gain", 0.25);
    await runtime.updatePatch(createGohoDspGraphV1(nextDraft));
    assert.equal(runtime.node.port.messages.filter((message) => message.type === "apply-graph").length, 2);
    assert.ok(metrics.some((message) => message.graphApplied === true));

    await runtime.setParameter("osc-main", "frequency_hz", 440);
    assert.ok(runtime.node.port.messages.some((message) => message.type === "set-parameter" && message.protocolParameterKey === "frequency_hz" && message.value === 440));
    await assert.rejects(runtime.setParameter("osc-main", PARAMETER_IDS.frequency, 440), /short protocol key/);
    await runtime.dispose();
    assert.equal(runtime.node.disconnected, true);
  } finally {
    if (runtime && !runtime.node.disconnected) await runtime.dispose();
    if (priorNode === undefined) delete globalThis.AudioWorkletNode;
    else globalThis.AudioWorkletNode = priorNode;
  }
});

test("invalid Web Patch encoding is refused without sending a graph update", async () => {
  const priorNode = globalThis.AudioWorkletNode;
  globalThis.AudioWorkletNode = FakeAudioWorkletNode;
  const metrics = [];
  const wasmUrl = new URL("../../../docs/goho/interop/artifacts/goho_web_dsp.wasm", import.meta.url).href;
  let runtime;
  try {
    runtime = await createGohoAudioRuntime({ audioWorklet: { async addModule() {} } }, {
      wasmBytes: new ArrayBuffer(4), wasmUrl,
      patch: createGohoDspGraphV1(createDefaultDraft()), onMetrics: (message) => metrics.push(message)
    });
    const before = runtime.node.port.messages.filter((message) => message.type === "apply-graph").length;
    await runtime.updatePatch({ schema_version: 1, sample_rate_hz: 44100 });
    assert.equal(runtime.node.port.messages.filter((message) => message.type === "apply-graph").length, before);
    assert.ok(metrics.some((message) => message.state === "incompatible" && message.previousGraphActive === true));
  } finally {
    if (runtime) await runtime.dispose();
    if (priorNode === undefined) delete globalThis.AudioWorkletNode;
    else globalThis.AudioWorkletNode = priorNode;
  }
});

test("rapid AudioWorklet parameter changes keep the in-flight value and send only the latest trailing value", async () => {
  const priorNode = globalThis.AudioWorkletNode;
  globalThis.AudioWorkletNode = FakeAudioWorkletNode;
  FakePort.parameterDelayMs = 20;
  const wasmUrl = new URL("../../../docs/goho/interop/artifacts/goho_web_dsp.wasm", import.meta.url).href;
  let runtime;
  try {
    runtime = await createGohoAudioRuntime({ audioWorklet: { async addModule() {} } }, {
      wasmBytes: new ArrayBuffer(4), wasmUrl,
      patch: createGohoDspGraphV1(createDefaultDraft())
    });
    const first = runtime.setParameter("osc-main", "frequency_hz", 220);
    await new Promise((resolve) => setTimeout(resolve, 2));
    const second = runtime.setParameter("osc-main", "frequency_hz", 330);
    const latest = runtime.setParameter("osc-main", "frequency_hz", 440);
    await Promise.all([first, second, latest]);
    const values = runtime.node.port.messages
      .filter((message) => message.type === "set-parameter")
      .map((message) => message.value);
    assert.deepEqual(values, [220, 440]);
  } finally {
    if (runtime) await runtime.dispose();
    FakePort.parameterDelayMs = 0;
    if (priorNode === undefined) delete globalThis.AudioWorkletNode;
    else globalThis.AudioWorkletNode = priorNode;
  }
});
