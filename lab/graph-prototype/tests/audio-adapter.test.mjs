import test from "node:test";
import assert from "node:assert/strict";
import { createGohoAudioRuntime } from "../audio/goho-audio-adapter.mjs";
import { createDefaultDraft, setParameter } from "../graph-model.mjs";
import { createGohoDspGraphV1 } from "../hardware-config.mjs";
import { PARAMETER_IDS } from "../module-catalog.mjs";

class FakePort {
  static parameterDelayMs = 0;
  static applyDelayMs = 0;
  static applyBehavior = null;
  listeners = new Set();
  messages = [];
  transfers = [];
  graphGeneration = 0;
  renderBlockCount = 0;
  successfulProcessBlockCount = 0;
  addEventListener(type, listener) { if (type === "message") this.listeners.add(listener); }
  removeEventListener(type, listener) { if (type === "message") this.listeners.delete(listener); }
  start() {}
  postMessage(message, transfer = []) {
    this.messages.push(message);
    this.transfers.push(transfer);
    let diagnostics = [];
    let reply = message.type === "initialize" ? { type: "ready", requestId: 0, abiVersion: 1, buildCommit: "test-build" }
      : message.type === "apply-graph" ? (() => {
          const overridden = FakePort.applyBehavior?.(message);
          if (overridden !== undefined) return overridden;
          this.graphGeneration += 1;
          this.renderBlockCount += 1;
          this.successfulProcessBlockCount += 1;
          diagnostics = [
            { type: "diagnostic-event", eventName: "graph-request-accepted", requestId: message.requestId, pendingGraphRequestId: message.requestId, graphGeneration: this.graphGeneration - 1, renderBlockCount: this.renderBlockCount - 1 },
            { type: "diagnostic-event", eventName: "graph-pending", requestId: message.requestId, pendingGraphRequestId: message.requestId, graphGeneration: this.graphGeneration - 1 },
            { type: "diagnostic-event", eventName: "audio-process-callback", requestId: message.requestId, renderBlockCount: this.renderBlockCount, lastRenderFrames: 128 },
            { type: "diagnostic-event", eventName: "graph-activated", requestId: message.requestId, activated: true, graphGeneration: this.graphGeneration, renderBlockCount: this.renderBlockCount },
            { type: "diagnostic-event", eventName: "graph-apply-ack-sent", requestId: message.requestId, graphGeneration: this.graphGeneration }
          ];
          return {
            type: "graph-applied", requestId: message.requestId, requestType: "apply-graph", phase: "block-edge", status: 0,
            activated: true, graphGeneration: this.graphGeneration, renderBlockCount: this.renderBlockCount,
            successfulProcessBlockCount: this.successfulProcessBlockCount, lastRenderFrames: 128, sampleRate: 48000,
            activationEvidence: "wasm-process-returned-0-at-48000hz", pendingGraphRequestId: null,
            lastAppliedGraphRequestId: message.requestId, wasmMemoryBytes: 8 * 1024 * 1024, audioMetricsAvailable: false
          };
        })()
        : message.type === "set-parameter" ? (() => {
            this.renderBlockCount += 1;
            this.successfulProcessBlockCount += 1;
            diagnostics = [{ type: "diagnostic-event", eventName: "parameter-request-accepted", requestId: message.requestId, status: 0, value: message.value }];
            return {
              type: "parameter-set", requestId: message.requestId, requestType: "set-parameter", phase: "block-edge", status: 0,
              activated: true, graphGeneration: this.graphGeneration, renderBlockCount: this.renderBlockCount,
              successfulProcessBlockCount: this.successfulProcessBlockCount, lastRenderFrames: 128, sampleRate: 48000,
              activationEvidence: "wasm-process-returned-0-at-48000hz", pendingGraphRequestId: null,
              lastAppliedGraphRequestId: null, lastAppliedParameterRequestId: message.requestId,
              transitionPcm: message.captureTransitionBlock ? new Float32Array(128).fill(0.5) : null,
              transitionPcmFrames: message.captureTransitionBlock ? 128 : 0,
              wasmMemoryBytes: 8 * 1024 * 1024, audioMetricsAvailable: false
            };
          })()
          : message.type === "capture-pcm" ? {
              type: "pcm-captured", requestId: message.requestId, requestType: "capture-pcm", phase: "audio-blocks",
              status: 0, sampleRate: 48000, sampleCount: message.sampleCount,
              pcm: Float32Array.from({ length: message.sampleCount }, (_, index) => Math.sin(2 * Math.PI * 440 * index / 48000))
            }
          : message.type === "dispose" ? { type: "disposed", requestId: message.requestId }
            : null;
    if (reply || diagnostics.length) {
      const deliverDiagnostics = () => {
        for (const diagnostic of diagnostics) for (const listener of this.listeners) listener({ data: diagnostic });
      };
      const deliverReply = () => { if (reply) for (const listener of this.listeners) listener({ data: reply }); };
      if (message.type === "apply-graph" && FakePort.applyDelayMs) {
        queueMicrotask(deliverDiagnostics);
        setTimeout(deliverReply, FakePort.applyDelayMs);
      } else if (message.type === "set-parameter" && FakePort.parameterDelayMs) {
        setTimeout(() => { deliverDiagnostics(); deliverReply(); }, FakePort.parameterDelayMs);
      } else {
        queueMicrotask(() => { deliverDiagnostics(); deliverReply(); });
      }
    }
  }
}

class FakeAudioWorkletNode {
  static instances = [];
  constructor() { this.port = new FakePort(); this.disconnected = false; this.connections = []; FakeAudioWorkletNode.instances.push(this); }
  connect(target) { this.connections.push(target); }
  disconnect() { this.disconnected = true; this.connections = []; }
}

test("AudioWorklet adapter initializes, applies graphs, updates parameters, and disposes", async () => {
  const priorNode = globalThis.AudioWorkletNode;
  globalThis.AudioWorkletNode = FakeAudioWorkletNode;
  const addedModules = [];
  const context = { audioWorklet: { async addModule(url) { addedModules.push(String(url)); } } };
  const metrics = [];
  const diagnostics = [];
  const wasmUrl = new URL("../../../docs/goho/interop/artifacts/goho_web_dsp.wasm", import.meta.url).href;
  let runtime;
  try {
    runtime = await createGohoAudioRuntime(context, {
      manifest: { interfaces: { web_dsp_abi_version: 1 } },
      wasmBytes: new ArrayBuffer(8),
      wasmUrl,
      patch: createGohoDspGraphV1(createDefaultDraft()),
      onMetrics: (message) => metrics.push(message),
      onDiagnostic: (event) => diagnostics.push(event)
    });
    assert.equal(addedModules.length, 1);
    const initialize = runtime.node.port.messages.find((message) => message.type === "initialize");
    assert.equal(initialize.wasmBytes.byteLength, 8);
    assert.equal(runtime.node.port.transfers[0].length, 1);
    assert.equal(runtime.node.port.messages.filter((message) => message.type === "apply-graph").length, 1);
    assert.equal(runtime.initialGraphAck.sampleRate, 48000);
    assert.equal(runtime.initialGraphAck.lastAppliedGraphRequestId, runtime.initialGraphAck.requestId);
    assert.ok(runtime.initialGraphAck.successfulProcessBlockCount > 0);
    assert.ok(metrics.some((message) => message.graphApplied === true && message.graphApplyOutcome === "activated"));
    for (const eventName of ["audio-worklet-module-loaded", "graph-request-accepted", "graph-pending", "audio-process-callback", "graph-activated", "graph-apply-ack-sent", "graph-apply-ack-received"]) {
      assert.ok(diagnostics.some((event) => event.eventName === eventName), `diagnostic event ${eventName}`);
    }

    const nextDraft = setParameter(createDefaultDraft(), "master-main", "gain", 0.25);
    await runtime.updatePatch(createGohoDspGraphV1(nextDraft));
    assert.equal(runtime.node.port.messages.filter((message) => message.type === "apply-graph").length, 2);
    assert.ok(metrics.some((message) => message.graphApplied === true && message.lastAppliedGraphRequestId === message.graphApplyRequestId));

    const parameterAck = await runtime.setParameter("osc-main", "frequency_hz", 440, { captureTransitionBlock: true });
    assert.equal(parameterAck.lastAppliedParameterRequestId, parameterAck.requestId);
    assert.equal(parameterAck.transitionPcmFrames, 128);
    assert.ok(diagnostics.some((event) => event.eventName === "parameter-request-accepted" && event.requestId === parameterAck.requestId && event.status === 0));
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

test("adapter retries bounded DSP BUSY responses and requires a matching activated ACK", async () => {
  const priorNode = globalThis.AudioWorkletNode;
  globalThis.AudioWorkletNode = FakeAudioWorkletNode;
  const diagnostics = [];
  const wasmUrl = new URL("../../../docs/goho/interop/artifacts/goho_web_dsp.wasm", import.meta.url).href;
  let attempts = 0;
  let runtime;
  try {
    FakePort.applyBehavior = () => {
      attempts += 1;
      if (attempts === 1) return {
        type: "error", requestId: 1, requestType: "apply-graph", phase: "apply-graph",
        code: "GOHO_DSP_BUSY", status: -4, retryable: true, message: "Pending plan has not crossed a render boundary."
      };
      return undefined;
    };
    runtime = await createGohoAudioRuntime({ audioWorklet: { async addModule() {} } }, {
      wasmBytes: new ArrayBuffer(8), wasmUrl, patch: createGohoDspGraphV1(createDefaultDraft()),
      onDiagnostic: (event) => diagnostics.push(event)
    });
    assert.equal(attempts, 2);
    assert.ok(diagnostics.some((event) => event.eventName === "worklet-busy-retry" && event.status === -4));
    assert.equal(runtime.initialGraphAck.lastAppliedGraphRequestId, runtime.initialGraphAck.requestId);
    await runtime.dispose();
    runtime = null;

    FakePort.applyBehavior = (message) => ({
      type: "graph-applied", requestId: message.requestId, requestType: "apply-graph", phase: "block-edge", status: 0
    });
    await assert.rejects(createGohoAudioRuntime({ audioWorklet: { async addModule() {} } }, {
      wasmBytes: new ArrayBuffer(8), wasmUrl, patch: createGohoDspGraphV1(createDefaultDraft())
    }), (error) => error.code === "GOHO_INVALID_ACTIVATION_ACK");
  } finally {
    FakePort.applyBehavior = null;
    if (runtime) await runtime.dispose();
    if (priorNode === undefined) delete globalThis.AudioWorkletNode;
    else globalThis.AudioWorkletNode = priorNode;
  }
});

test("late activation acknowledgment reconciles an expired Graph request by its original ID", async () => {
  const priorNode = globalThis.AudioWorkletNode;
  globalThis.AudioWorkletNode = FakeAudioWorkletNode;
  const metrics = [];
  const diagnostics = [];
  const wasmUrl = new URL("../../../docs/goho/interop/artifacts/goho_web_dsp.wasm", import.meta.url).href;
  let runtime;
  try {
    runtime = await createGohoAudioRuntime({ audioWorklet: { async addModule() {} } }, {
      wasmBytes: new ArrayBuffer(8), wasmUrl, patch: createGohoDspGraphV1(createDefaultDraft()),
      onMetrics: (event) => metrics.push(event), onDiagnostic: (event) => diagnostics.push(event), messageTimeoutMs: 20
    });
    FakePort.applyDelayMs = 60;
    await runtime.updatePatch(createGohoDspGraphV1(setParameter(createDefaultDraft(), "master-main", "gain", 0.4)));
    assert.ok(metrics.some((event) => event.graphApplyOutcome === "unknown" && event.graphAccepted === true));
    await new Promise((resolve) => setTimeout(resolve, 80));
    assert.ok(metrics.some((event) => event.graphApplyOutcome === "activated" && event.lastAppliedGraphRequestId === event.graphApplyRequestId));
    assert.ok(diagnostics.some((event) => event.eventName === "late-graph-apply-ack-received"));
  } finally {
    FakePort.applyDelayMs = 0;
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

test("bounded PCM capture uses a correlated request and rejects oversized windows", async () => {
  const priorNode = globalThis.AudioWorkletNode;
  globalThis.AudioWorkletNode = FakeAudioWorkletNode;
  const wasmUrl = new URL("../../../docs/goho/interop/artifacts/goho_web_dsp.wasm", import.meta.url).href;
  let runtime;
  try {
    runtime = await createGohoAudioRuntime({ audioWorklet: { async addModule() {} } }, {
      wasmBytes: new ArrayBuffer(4), wasmUrl,
      patch: createGohoDspGraphV1(createDefaultDraft())
    });
    const capture = await runtime.capturePcm(8192);
    const request = runtime.node.port.messages.find((message) => message.type === "capture-pcm");
    assert.equal(capture.type, "pcm-captured");
    assert.equal(capture.requestId, request.requestId);
    assert.equal(capture.sampleCount, 8192);
    assert.equal(capture.pcm.length, 8192);
    await assert.rejects(runtime.capturePcm(16385), /between 128 and 16384/);
  } finally {
    if (runtime) await runtime.dispose();
    if (priorNode === undefined) delete globalThis.AudioWorkletNode;
    else globalThis.AudioWorkletNode = priorNode;
  }
});

test("initial Graph Apply runs through a silent keep-alive before output activation", async () => {
  const priorNode = globalThis.AudioWorkletNode;
  globalThis.AudioWorkletNode = FakeAudioWorkletNode;
  const destination = { name: "default output" };
  const gainNodes = [];
  const context = {
    destination,
    audioWorklet: { async addModule() {} },
    createGain() {
      const gain = { gain: { value: 1 }, connections: [], disconnected: false,
        connect(target) { this.connections.push(target); }, disconnect() { this.disconnected = true; this.connections = []; } };
      gainNodes.push(gain);
      return gain;
    }
  };
  const wasmUrl = new URL("../../../docs/goho/interop/artifacts/goho_web_dsp.wasm", import.meta.url).href;
  let runtime;
  try {
    runtime = await createGohoAudioRuntime(context, {
      wasmBytes: new ArrayBuffer(8), wasmUrl,
      patch: createGohoDspGraphV1(createDefaultDraft())
    });
    const node = runtime.node;
    assert.equal(node.connections.length, 1);
    assert.equal(node.connections[0], gainNodes[0]);
    assert.equal(gainNodes[0].gain.value, 0);
    assert.deepEqual(gainNodes[0].connections, [destination]);
    runtime.activateOutput();
    assert.equal(gainNodes[0].disconnected, true);
    assert.equal(node.connections.at(-1), destination);
  } finally {
    if (runtime) await runtime.dispose();
    if (priorNode === undefined) delete globalThis.AudioWorkletNode;
    else globalThis.AudioWorkletNode = priorNode;
  }
});

test("Graph Apply failures retain request diagnostics and Stop cancels pending requests", async () => {
  const priorNode = globalThis.AudioWorkletNode;
  globalThis.AudioWorkletNode = FakeAudioWorkletNode;
  const metrics = [];
  const wasmUrl = new URL("../../../docs/goho/interop/artifacts/goho_web_dsp.wasm", import.meta.url).href;
  let runtime;
  try {
    runtime = await createGohoAudioRuntime({ audioWorklet: { async addModule() {} } }, {
      wasmBytes: new ArrayBuffer(8), wasmUrl,
      patch: createGohoDspGraphV1(createDefaultDraft()),
      onMetrics: (event) => metrics.push(event)
    });
    FakePort.applyBehavior = (message) => ({
      type: "error", requestId: message.requestId, requestType: "apply-graph",
      phase: "apply-graph", code: "GOHO_DSP_ABI_STATUS", status: -3,
      message: "Graph rejected by GOHO WASM", stack: "remote test stack"
    });
    await runtime.updatePatch(createGohoDspGraphV1(createDefaultDraft()));
    const rejected = metrics.find((event) => event.state === "error" && event.requestType === "apply-graph");
    assert.equal(rejected.phase, "apply-graph");
    assert.equal(rejected.status, -3);
    assert.match(rejected.remoteWorkletStack, /remote test stack/);
    assert.ok(metrics.some((event) => event.state === "incompatible" && event.previousGraphActive));

    FakePort.applyBehavior = () => null; // Simulate a Worklet request with no reply.
    const messageCount = runtime.node.port.messages.filter((message) => message.type === "apply-graph").length;
    const update = runtime.updatePatch(createGohoDspGraphV1(createDefaultDraft()));
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.equal(runtime.node.port.messages.filter((message) => message.type === "apply-graph").length, messageCount + 1);
    await runtime.dispose();
    await update;
    assert.equal(runtime.node.disconnected, true);
    assert.ok(runtime.node.port.messages.some((message) => message.type === "dispose"));
  } finally {
    FakePort.applyBehavior = null;
    if (runtime && !runtime.node.disconnected) await runtime.dispose();
    if (priorNode === undefined) delete globalThis.AudioWorkletNode;
    else globalThis.AudioWorkletNode = priorNode;
  }
});
