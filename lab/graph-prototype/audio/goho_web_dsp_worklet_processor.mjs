import "./audio-worklet-environment.mjs?v=3f6bff1eeb498cafb8ec0ac80f42b38bf512512a";
import { encodeUtf8 } from "./utf8.mjs?v=goho-web-online-004";
import createGohoWebDsp from "../../../docs/goho/interop/artifacts/goho_web_dsp.mjs?v=3f6bff1eeb498cafb8ec0ac80f42b38bf512512a";

const kWasmChunkFrames = 512;
const kMetricsWindowBlocks = 256;
const kMaxGraphJsonBytes = 64 * 1024;
const kMaxPcmCaptureFrames = 16384;
const BUILD_COMMIT = "3f6bff1eeb498cafb8ec0ac80f42b38bf512512a";
const requestedBuild = import.meta.url.match(/[?&]v=([a-f0-9]{40})(?:&|$)/i)?.[1] || null;
if (requestedBuild && requestedBuild !== BUILD_COMMIT) {
  throw new Error(`GOHO worklet source is pinned to ${BUILD_COMMIT}, not ${requestedBuild}.`);
}

function percentile(sortedValues, fraction) {
  if (!sortedValues.length) return 0;
  return sortedValues[Math.min(sortedValues.length - 1, Math.ceil(fraction * sortedValues.length) - 1)];
}

function errorFields(error) {
  return {
    message: typeof error?.message === "string" ? error.message : String(error),
    stack: typeof error?.stack === "string" ? error.stack : null
  };
}

class GohoWebDspProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.module = null;
    this.handle = 0;
    this.outputPointer = 0;
    this.ready = false;
    this.disposed = false;
    this.fatalProcessError = false;
    this.pendingConfirmations = [];
    this.pcmCapture = null;
    this.pendingGraphRequestId = null;
    this.lastAppliedGraphRequestId = null;
    this.lastAppliedParameterRequestId = null;
    this.lastGraphApplyError = null;
    this.graphGeneration = 0;
    this.renderBlockCount = 0;
    this.successfulProcessBlockCount = 0;
    this.lastRenderFrames = null;
    this.lastReportedRenderBlockCount = 0;
    this.activeRequestIds = new Set();
    this.repliedRequestIds = new Set();
    this.metricBlocks = [];
    this.processErrors = 0;
    const performanceApi = globalThis.performance;
    this.timer = typeof performanceApi?.now === "function"
      ? () => performanceApi.now()
      : null;
    this.port.onmessage = (event) => {
      // MessagePort callbacks are async boundaries. Never let a rejected async
      // handler become an unhandled rejection in AudioWorkletGlobalScope.
      void this.onMessage(event?.data).catch((error) => {
        this.replyError(event?.data, "message-dispatch", error, "GOHO_WORKLET_MESSAGE_ERROR");
      });
    };
  }

  rememberReply(requestId) {
    if (!Number.isSafeInteger(requestId)) return true;
    if (this.repliedRequestIds.has(requestId)) return false;
    this.repliedRequestIds.add(requestId);
    if (this.repliedRequestIds.size > 2048) {
      const oldest = this.repliedRequestIds.values().next().value;
      this.repliedRequestIds.delete(oldest);
    }
    return true;
  }

  postReply(message, transfer = []) {
    if (!this.rememberReply(message.requestId)) return false;
    if (Number.isSafeInteger(message.requestId)) this.activeRequestIds.delete(message.requestId);
    this.port.postMessage(message, transfer);
    return true;
  }

  replyError(request, phase, error, code = "GOHO_WORKLET_ERROR", status = null, retryable = false) {
    const details = errorFields(error);
    this.postReply({
      type: "error",
      requestId: Number.isSafeInteger(request?.requestId) ? request.requestId : null,
      requestType: typeof request?.type === "string" ? request.type : "unknown",
      phase,
      code,
      status,
      retryable,
      graphAccepted: request?.type === "apply-graph" && this.pendingGraphRequestId === request?.requestId,
      lastGraphApplyError: request?.type === "apply-graph" ? this.lastGraphApplyError : null,
      message: details.message,
      stack: details.stack
    });
  }

  emitDiagnostic(eventName, details = {}) {
    this.port.postMessage({
      type: "diagnostic-event",
      eventName,
      requestId: Number.isSafeInteger(details.requestId) ? details.requestId : null,
      requestType: details.requestType || null,
      result: details.result || "observed",
      ...details
    });
  }

  recordGraphApplyError(message, phase, error, code, status = null) {
    const details = errorFields(error);
    this.lastGraphApplyError = {
      requestId: message.requestId,
      requestType: message.type,
      phase,
      code,
      status,
      graphAccepted: this.pendingGraphRequestId === message.requestId,
      message: details.message
    };
    if (this.pendingGraphRequestId === message.requestId) this.pendingGraphRequestId = null;
    this.emitDiagnostic("graph-apply-failed", {
      requestId: message.requestId,
      requestType: message.type,
      phase,
      result: "error",
      code,
      status,
      message: details.message,
      renderBlockCount: this.renderBlockCount,
      graphGeneration: this.graphGeneration
    });
  }

  reportMetrics(state = "running", extra = {}) {
    if (!this.metricBlocks.length && !extra.force && state === "running") return;
    const blocks = this.metricBlocks;
    const dspTimes = blocks.map((block) => block.dspMs).filter(Number.isFinite).sort((a, b) => a - b);
    const workletTimes = blocks.map((block) => block.workletMs).filter(Number.isFinite).sort((a, b) => a - b);
    const sum = (values) => values.reduce((total, value) => total + value, 0);
    const frames = blocks.map((block) => block.frames);
    const last = blocks.at(-1);
    this.port.postMessage({
      type: "metrics",
      state,
      sampleRate,
      timingSource: this.timer ? "performance.now" : "unavailable",
      blockFrames: last?.frames ?? null,
      quantumFramesMin: frames.length ? Math.min(...frames) : null,
      quantumFramesMax: frames.length ? Math.max(...frames) : null,
      windowBlocks: blocks.length,
      dspMeanMs: dspTimes.length ? sum(dspTimes) / dspTimes.length : null,
      dspP95Ms: dspTimes.length ? percentile(dspTimes, 0.95) : null,
      dspP99Ms: dspTimes.length ? percentile(dspTimes, 0.99) : null,
      dspMaxMs: dspTimes.at(-1) ?? null,
      workletMeanMs: workletTimes.length ? sum(workletTimes) / workletTimes.length : null,
      workletP95Ms: workletTimes.length ? percentile(workletTimes, 0.95) : null,
      workletP99Ms: workletTimes.length ? percentile(workletTimes, 0.99) : null,
      workletMaxMs: workletTimes.at(-1) ?? null,
      budgetMs: last?.budgetMs ?? null,
      processErrors: this.processErrors,
      wasmMemoryBytes: this.module?.HEAPU8?.buffer?.byteLength ?? null,
      activeInstances: this.ready ? 1 : 0,
      audioMetricsAvailable: blocks.length >= kMetricsWindowBlocks,
      metricsAvailability: blocks.length >= kMetricsWindowBlocks ? "available" : "waiting for 256-block window",
      renderBlockCount: this.renderBlockCount,
      successfulProcessBlockCount: this.successfulProcessBlockCount,
      lastRenderFrames: this.lastRenderFrames,
      graphGeneration: this.graphGeneration,
      pendingGraphRequestId: this.pendingGraphRequestId,
      lastAppliedGraphRequestId: this.lastAppliedGraphRequestId,
      lastGraphApplyError: this.lastGraphApplyError,
      ...extra
    });
    this.metricBlocks = [];
  }

  async onMessage(message) {
    if (!message || typeof message.type !== "string") {
      this.replyError(message, "validate-message", new TypeError("AudioWorklet request must include a message type."), "GOHO_INVALID_MESSAGE");
      return;
    }
    const phase = message.type === "initialize" ? "initialize"
      : message.type === "apply-graph" ? "encode-graph"
        : message.type === "set-parameter" ? "encode-parameter"
          : message.type === "dispose" ? "dispose" : "dispatch";
    try {
      if (message.type === "initialize") {
        await this.initialize(message);
        return;
      }
      if (message.type === "dispose") {
        this.dispose(message);
        return;
      }
      if (!Number.isSafeInteger(message.requestId)) {
        this.replyError(message, "validate-request", new TypeError("AudioWorklet request ID must be a safe integer."), "GOHO_INVALID_REQUEST_ID");
        return;
      }
      if (this.activeRequestIds.has(message.requestId) || this.repliedRequestIds.has(message.requestId)) return;
      if (!this.ready || this.disposed) {
        this.replyError(message, "validate-state", new Error("GOHO AudioWorklet is not initialized or has been disposed."), "GOHO_WORKLET_NOT_READY");
        return;
      }
      if (message.type === "apply-graph") this.applyGraph(message);
      else if (message.type === "set-parameter") this.setParameter(message);
      else if (message.type === "capture-pcm") this.startPcmCapture(message);
      else this.replyError(message, "dispatch", new Error(`Unsupported AudioWorklet request: ${message.type}`), "GOHO_UNSUPPORTED_REQUEST");
    } catch (error) {
      if (message.type === "apply-graph") {
        this.recordGraphApplyError(message, error?.phase || phase, error, error?.code || "GOHO_WORKLET_ERROR");
      }
      this.replyError(message, error?.phase || phase, error, error?.code || "GOHO_WORKLET_ERROR");
    }
  }

  async initialize(message) {
    try {
      if (this.disposed) throw new Error("This AudioWorklet instance has already been disposed.");
      if (this.ready || this.module) throw new Error("GOHO AudioWorklet was initialized more than once.");
      if (!(message.wasmBytes instanceof ArrayBuffer) || message.wasmBytes.byteLength === 0) {
        throw new Error("Verified GOHO WASM bytes were not transferred to the AudioWorklet.");
      }
      if (message.buildCommit && message.buildCommit !== BUILD_COMMIT) {
        throw new Error(`GOHO runtime version mismatch: expected ${message.buildCommit}, loaded ${BUILD_COMMIT}.`);
      }
      if (sampleRate !== 48000) {
        const error = new Error(`GOHO Graph Apply block-edge confirmation requires a 48000 Hz AudioWorklet; got ${sampleRate} Hz.`);
        error.code = "GOHO_UNSUPPORTED_SAMPLE_RATE";
        error.phase = "verify-sample-rate";
        throw error;
      }
      this.emitDiagnostic("wasm-initialize-started", {
        requestId: Number.isSafeInteger(message.requestId) ? message.requestId : 0,
        requestType: "initialize",
        phase: "instantiate-wasm",
        result: "started",
        buildCommit: BUILD_COMMIT,
        wasmBytes: message.wasmBytes.byteLength,
        sampleRate
      });
      this.module = await createGohoWebDsp({ wasmBinary: new Uint8Array(message.wasmBytes) });
      this.handle = this.module._goho_web_dsp_create(sampleRate);
      const outputPointer = this.module._malloc(kWasmChunkFrames * 2 * Float32Array.BYTES_PER_ELEMENT);
      if (!this.handle || !this.isValidHeapRange(outputPointer, kWasmChunkFrames * 2 * Float32Array.BYTES_PER_ELEMENT)) {
        if (this.handle) this.module._goho_web_dsp_destroy(this.handle);
        if (this.isValidHeapRange(outputPointer, kWasmChunkFrames * 2 * Float32Array.BYTES_PER_ELEMENT)) this.module._free(outputPointer);
        this.handle = 0;
        this.outputPointer = 0;
        throw new Error("GOHO Web DSP runtime allocation failed.");
      }
      this.outputPointer = outputPointer;
      this.ready = true;
      this.emitDiagnostic("wasm-initialized", {
        requestId: Number.isSafeInteger(message.requestId) ? message.requestId : 0,
        requestType: "initialize",
        result: "ok",
        abiVersion: this.module._goho_web_dsp_abi_version(),
        buildCommit: BUILD_COMMIT,
        wasmMemoryBytes: this.module.HEAPU8.buffer.byteLength
      });
      this.postReply({
        type: "ready",
        requestId: Number.isSafeInteger(message.requestId) ? message.requestId : 0,
        requestType: "initialize",
        phase: "initialize",
        abiVersion: this.module._goho_web_dsp_abi_version(),
        buildCommit: BUILD_COMMIT
      });
    } catch (error) {
      this.replyError(message, error?.phase || "initialize", error, error?.code || "GOHO_WASM_INITIALIZE_FAILED");
    }
  }

  isValidHeapRange(pointer, length) {
    return Number.isSafeInteger(pointer) && pointer > 0
      && Number.isSafeInteger(length) && length >= 0
      && pointer + length <= (this.module?.HEAPU8?.byteLength ?? 0);
  }

  writeWasmBytes(bytes, request, phase) {
    const pointer = this.module._malloc(bytes.byteLength);
    if (!this.isValidHeapRange(pointer, bytes.byteLength)) {
      if (Number.isSafeInteger(pointer) && pointer > 0) this.module._free(pointer);
      const error = new Error("WASM input allocation failed or exceeded the current linear-memory bounds.");
      error.code = "GOHO_WASM_INPUT_ALLOCATION_FAILED";
      error.phase = phase;
      throw error;
    }
    try {
      this.module.HEAPU8.set(bytes, pointer);
    } catch (error) {
      this.module._free(pointer);
      throw error;
    }
    return pointer;
  }

  applyGraph(message) {
    if (typeof message.json !== "string") throw new TypeError("Graph Apply payload must be a JSON string.");
    let bytes;
    try { bytes = encodeUtf8(message.json, { maxBytes: kMaxGraphJsonBytes }); }
    catch (error) {
      error.phase = "encode-graph";
      error.code = "GOHO_GRAPH_ENCODING_FAILED";
      throw error;
    }
    let pointer = 0;
    let status;
    try {
      pointer = this.writeWasmBytes(bytes, message, "write-graph");
      try { status = this.module._goho_web_dsp_apply_graph(this.handle, pointer, bytes.byteLength); }
      catch (error) {
        error.phase = "apply-graph";
        error.code = "GOHO_DSP_ABI_EXCEPTION";
        throw error;
      }
    } finally {
      if (pointer) this.module._free(pointer);
    }
    if (status !== 0) {
      const error = new Error(`GOHO Graph Apply returned ABI status ${status}.`);
      this.recordGraphApplyError(message, "apply-graph", error, status === -4 ? "GOHO_DSP_BUSY" : "GOHO_DSP_ABI_STATUS", status);
      this.replyError(message, "apply-graph", error, status === -4 ? "GOHO_DSP_BUSY" : "GOHO_DSP_ABI_STATUS", status, status === -4);
      return;
    }
    this.pendingConfirmations.push({ requestId: message.requestId, type: "graph-applied", requestType: message.type, phase: "block-edge" });
    this.activeRequestIds.add(message.requestId);
    this.pendingGraphRequestId = message.requestId;
    this.emitDiagnostic("graph-request-accepted", {
      requestId: message.requestId, requestType: message.type, phase: "abi-stage", result: "accepted", status: 0,
      pendingGraphRequestId: this.pendingGraphRequestId, graphGeneration: this.graphGeneration,
      renderBlockCount: this.renderBlockCount
    });
    this.emitDiagnostic("graph-pending", {
      requestId: message.requestId, requestType: message.type, phase: "block-edge", result: "pending",
      pendingGraphRequestId: this.pendingGraphRequestId, graphGeneration: this.graphGeneration
    });
  }

  setParameter(message) {
    if (typeof message.nodeId !== "string" || typeof (message.protocolParameterKey ?? message.parameterId) !== "string"
      || !Number.isFinite(message.value)
      || (message.captureTransitionBlock !== undefined && typeof message.captureTransitionBlock !== "boolean")) {
      throw new TypeError("Parameter update requires string IDs and a finite numeric value.");
    }
    const key = message.protocolParameterKey ?? message.parameterId;
    let nodeBytes;
    let keyBytes;
    try {
      nodeBytes = encodeUtf8(`${message.nodeId}\0`, { maxBytes: 256 });
      keyBytes = encodeUtf8(`${key}\0`, { maxBytes: 256 });
    } catch (error) {
      error.phase = "encode-parameter";
      error.code = "GOHO_PARAMETER_ENCODING_FAILED";
      throw error;
    }
    let nodePointer = 0;
    let keyPointer = 0;
    let status;
    try {
      nodePointer = this.writeWasmBytes(nodeBytes, message, "write-parameter-node");
      keyPointer = this.writeWasmBytes(keyBytes, message, "write-parameter-key");
      try { status = this.module._goho_web_dsp_set_parameter(this.handle, nodePointer, keyPointer, message.value); }
      catch (error) {
        error.phase = "set-parameter";
        error.code = "GOHO_DSP_ABI_EXCEPTION";
        throw error;
      }
    } finally {
      if (keyPointer) this.module._free(keyPointer);
      if (nodePointer) this.module._free(nodePointer);
    }
    if (status !== 0) {
      const error = new Error(`GOHO parameter update returned ABI status ${status}.`);
      this.replyError(message, "set-parameter", error, status === -4 ? "GOHO_DSP_BUSY" : "GOHO_DSP_ABI_STATUS", status, status === -4);
      return;
    }
    this.emitDiagnostic("parameter-request-accepted", {
      requestId: message.requestId,
      requestType: message.type,
      phase: "abi-stage",
      result: "accepted",
      status: 0,
      nodeId: message.nodeId,
      protocolParameterKey: key,
      value: message.value
    });
    this.pendingConfirmations.push({
      requestId: message.requestId,
      type: "parameter-set",
      requestType: message.type,
      phase: "block-edge",
      captureTransitionBlock: message.captureTransitionBlock === true
    });
    this.activeRequestIds.add(message.requestId);
  }

  startPcmCapture(message) {
    if (!Number.isInteger(message.sampleCount) || message.sampleCount < 128
      || message.sampleCount > kMaxPcmCaptureFrames) {
      this.replyError(message, "validate-pcm-capture", new RangeError(`PCM capture sampleCount must be between 128 and ${kMaxPcmCaptureFrames}.`), "GOHO_INVALID_PCM_CAPTURE");
      return;
    }
    if (this.pcmCapture) {
      this.replyError(message, "validate-pcm-capture", new Error("A bounded PCM capture is already active."), "GOHO_PCM_CAPTURE_BUSY");
      return;
    }
    this.pcmCapture = {
      requestId: message.requestId,
      samples: new Float32Array(message.sampleCount),
      offset: 0,
      startRenderBlockCount: this.renderBlockCount + 1,
      startGraphGeneration: this.graphGeneration
    };
    this.activeRequestIds.add(message.requestId);
  }

  capturePcmBlock(channel) {
    const capture = this.pcmCapture;
    if (!capture || !channel) return;
    const count = Math.min(channel.length, capture.samples.length - capture.offset);
    capture.samples.set(channel.subarray(0, count), capture.offset);
    capture.offset += count;
    if (capture.offset < capture.samples.length) return;
    this.pcmCapture = null;
    this.postReply({
      type: "pcm-captured",
      requestId: capture.requestId,
      requestType: "capture-pcm",
      phase: "audio-blocks",
      status: 0,
      sampleRate,
      sampleCount: capture.samples.length,
      startRenderBlockCount: capture.startRenderBlockCount,
      endRenderBlockCount: this.renderBlockCount,
      startGraphGeneration: capture.startGraphGeneration,
      graphGeneration: this.graphGeneration,
      lastAppliedGraphRequestId: this.lastAppliedGraphRequestId,
      lastAppliedParameterRequestId: this.lastAppliedParameterRequestId,
      channel: "left",
      pcm: capture.samples
    }, [capture.samples.buffer]);
  }

  failPcmCapture(error, code = "GOHO_PCM_CAPTURE_FAILED", status = null) {
    if (!this.pcmCapture) return;
    const capture = this.pcmCapture;
    this.pcmCapture = null;
    this.replyError({ requestId: capture.requestId, type: "capture-pcm" }, "process-block", error, code, status);
  }

  completePendingConfirmations() {
    for (const confirmation of this.pendingConfirmations.splice(0)) {
      if (confirmation.type === "graph-applied") {
        this.graphGeneration += 1;
        this.lastAppliedGraphRequestId = confirmation.requestId;
        this.pendingGraphRequestId = null;
        this.lastGraphApplyError = null;
        this.emitDiagnostic("graph-activated", {
          requestId: confirmation.requestId,
          requestType: confirmation.requestType,
          phase: "block-edge",
          result: "activated",
          status: 0,
          activated: true,
          graphGeneration: this.graphGeneration,
          renderBlockCount: this.renderBlockCount,
          successfulProcessBlockCount: this.successfulProcessBlockCount,
          lastRenderFrames: this.lastRenderFrames,
          sampleRate,
          activationEvidence: "wasm-process-returned-0-at-48000hz",
          audioMetricsAvailable: this.metricBlocks.length >= kMetricsWindowBlocks,
          lastAppliedGraphRequestId: this.lastAppliedGraphRequestId
        });
      } else if (confirmation.type === "parameter-set") {
        this.lastAppliedParameterRequestId = confirmation.requestId;
      }
      const reply = {
        ...confirmation,
        status: 0,
        activated: true,
        graphGeneration: this.graphGeneration,
        renderBlockCount: this.renderBlockCount,
        successfulProcessBlockCount: this.successfulProcessBlockCount,
        lastRenderFrames: this.lastRenderFrames,
        sampleRate,
        activationEvidence: "wasm-process-returned-0-at-48000hz",
        audioMetricsAvailable: this.metricBlocks.length >= kMetricsWindowBlocks,
        pendingGraphRequestId: this.pendingGraphRequestId,
        lastAppliedGraphRequestId: this.lastAppliedGraphRequestId,
        lastAppliedParameterRequestId: this.lastAppliedParameterRequestId,
        wasmMemoryBytes: this.module?.HEAPU8?.buffer?.byteLength ?? null,
        ...(confirmation.type === "parameter-set" && confirmation.captureTransitionBlock
          ? { transitionPcm: confirmation.transitionPcm ?? null, transitionPcmFrames: confirmation.transitionPcm?.length ?? 0 }
          : {})
      };
      this.emitDiagnostic("graph-apply-ack-sent", {
        requestId: confirmation.requestId,
        requestType: confirmation.requestType,
        phase: "block-edge",
        result: "sent",
        status: 0,
        graphGeneration: this.graphGeneration,
        renderBlockCount: this.renderBlockCount
      });
      const transfer = reply.transitionPcm instanceof Float32Array ? [reply.transitionPcm.buffer] : [];
      this.postReply(reply, transfer);
    }
  }

  failPendingConfirmations(error, code, status = null) {
    const details = errorFields(error);
    for (const pending of this.pendingConfirmations.splice(0)) {
      this.activeRequestIds.delete(pending.requestId);
      if (pending.type === "graph-applied") {
        this.recordGraphApplyError({ requestId: pending.requestId, type: pending.requestType }, "process-block", error, code, status);
      }
      this.postReply({
        type: "error",
        requestId: pending.requestId,
        requestType: pending.requestType,
        phase: "process-block",
        code,
        status,
        retryable: status === -4,
        graphAccepted: pending.type === "graph-applied",
        lastGraphApplyError: pending.type === "graph-applied" ? this.lastGraphApplyError : null,
        message: details.message,
        stack: details.stack
      });
    }
  }

  releaseWasmResources() {
    if (!this.module) return;
    if (this.handle) {
      try { this.module._goho_web_dsp_destroy(this.handle); } catch { /* Best-effort teardown. */ }
    }
    if (this.outputPointer) {
      try { this.module._free(this.outputPointer); } catch { /* Best-effort teardown. */ }
    }
    this.handle = 0;
    this.outputPointer = 0;
    this.ready = false;
  }

  dispose(message) {
    if (this.disposed) {
      this.postReply({ type: "disposed", requestId: message.requestId, requestType: "dispose", phase: "dispose" });
      return;
    }
    this.failPendingConfirmations(new Error("Request cancelled because the GOHO AudioWorklet was disposed."), "GOHO_REQUEST_CANCELLED");
    if (this.pcmCapture) {
      const capture = this.pcmCapture;
      this.pcmCapture = null;
      this.replyError({ requestId: capture.requestId, type: "capture-pcm" }, "dispose", new Error("PCM capture cancelled because the GOHO AudioWorklet was disposed."), "GOHO_REQUEST_CANCELLED");
    }
    this.releaseWasmResources();
    this.metricBlocks = [];
    this.disposed = true;
    this.postReply({ type: "disposed", requestId: message.requestId, requestType: "dispose", phase: "dispose" });
  }

  reportMetricsAfterFailure(message, error) {
    const details = errorFields(error);
    this.port.postMessage({
      type: "metrics",
      state: "error",
      message: details.message,
      stack: details.stack,
      requestId: Number.isSafeInteger(message?.requestId) ? message.requestId : null,
      requestType: message?.type || "process",
      phase: "process-block",
      processErrors: this.processErrors,
      renderBlockCount: this.renderBlockCount,
      successfulProcessBlockCount: this.successfulProcessBlockCount,
      lastRenderFrames: this.lastRenderFrames,
      graphGeneration: this.graphGeneration,
      pendingGraphRequestId: this.pendingGraphRequestId,
      lastAppliedGraphRequestId: this.lastAppliedGraphRequestId,
      lastGraphApplyError: this.lastGraphApplyError,
      activeInstances: this.ready ? 1 : 0,
      audioMetricsAvailable: false,
      metricsAvailability: "unavailable after process error",
      wasmMemoryBytes: this.module?.HEAPU8?.buffer?.byteLength ?? null
    });
  }

  process(_inputs, outputs) {
    if (this.disposed) return false;
    const channels = outputs[0] || [];
    const silence = () => { for (const channel of channels) channel.fill(0); };
    const frames = channels.length > 0 ? channels[0].length : 0;
    if (frames <= 0) return true;
    if (this.ready) {
      this.renderBlockCount += 1;
      this.lastRenderFrames = frames;
      if (this.renderBlockCount === 1 || this.renderBlockCount - this.lastReportedRenderBlockCount >= 512) {
        this.lastReportedRenderBlockCount = this.renderBlockCount;
        this.emitDiagnostic("audio-process-callback", {
          requestId: this.pendingGraphRequestId,
          requestType: this.pendingGraphRequestId == null ? "render" : "apply-graph",
          phase: "process",
          result: "observed",
          renderBlockCount: this.renderBlockCount,
          lastRenderFrames: frames,
          graphGeneration: this.graphGeneration,
          pendingGraphRequestId: this.pendingGraphRequestId,
          lastAppliedGraphRequestId: this.lastAppliedGraphRequestId
        });
      }
    }
    if (!this.ready || this.fatalProcessError) {
      silence();
      return true;
    }

    const callbackStartedAt = this.timer?.() ?? 0;
    let dspMs = 0;
    let offset = 0;
    try {
      while (offset < frames) {
        const count = Math.min(kWasmChunkFrames, frames - offset);
        const dspStartedAt = this.timer?.() ?? 0;
        const status = this.module._goho_web_dsp_process(this.handle, this.outputPointer, count);
        if (this.timer) dspMs += this.timer() - dspStartedAt;
        if (status !== 0) {
          const error = new Error(`GOHO audio processing returned ABI status ${status}.`);
          this.processErrors += 1;
          this.fatalProcessError = true;
          silence();
          this.failPendingConfirmations(error, "GOHO_DSP_PROCESS_FAILED", status);
          this.failPcmCapture(error, "GOHO_DSP_PROCESS_FAILED", status);
          this.reportMetricsAfterFailure(null, error);
          return true;
        }
        const start = this.outputPointer >>> 2;
        if (channels[0]) {
          for (let frame = 0; frame < count; frame++) channels[0][offset + frame] = this.module.HEAPF32[start + frame * 2];
        }
        if (channels[1]) {
          for (let frame = 0; frame < count; frame++) channels[1][offset + frame] = this.module.HEAPF32[start + frame * 2 + 1];
        }
        for (let channel = 2; channel < channels.length; channel++) channels[channel].fill(0, offset, offset + count);
        offset += count;
      }
      this.successfulProcessBlockCount += 1;
      for (const confirmation of this.pendingConfirmations) {
        if (confirmation.type === "parameter-set" && confirmation.captureTransitionBlock && !confirmation.transitionPcm) {
          confirmation.transitionPcm = new Float32Array(channels[0]?.subarray(0, Math.min(128, frames)) ?? []);
        }
      }
      this.completePendingConfirmations();
      this.capturePcmBlock(channels[0]);
      this.metricBlocks.push({
        frames,
        dspMs: this.timer ? dspMs : null,
        workletMs: this.timer ? this.timer() - callbackStartedAt : null,
        budgetMs: frames / sampleRate * 1000
      });
      if (this.metricBlocks.length >= kMetricsWindowBlocks) this.reportMetrics();
    } catch (error) {
      this.processErrors += 1;
      this.fatalProcessError = true;
      silence();
      this.failPendingConfirmations(error, "GOHO_DSP_PROCESS_EXCEPTION");
      this.failPcmCapture(error, "GOHO_DSP_PROCESS_EXCEPTION");
      this.reportMetricsAfterFailure(null, error);
    }
    return true;
  }
}

registerProcessor("goho-web-dsp", GohoWebDspProcessor);
