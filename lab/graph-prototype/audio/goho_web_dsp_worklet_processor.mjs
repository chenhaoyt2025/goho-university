import "./audio-worklet-environment.mjs?v=3f6bff1eeb498cafb8ec0ac80f42b38bf512512a";
import createGohoWebDsp from "../../../docs/goho/interop/artifacts/goho_web_dsp.mjs?v=3f6bff1eeb498cafb8ec0ac80f42b38bf512512a";

const kWasmChunkFrames = 512;
const kMetricsWindowBlocks = 256;
const BUILD_COMMIT = "3f6bff1eeb498cafb8ec0ac80f42b38bf512512a";
const requestedBuild = import.meta.url.match(/[?&]v=([a-f0-9]{40})(?:&|$)/i)?.[1] || null;
if (requestedBuild && requestedBuild !== BUILD_COMMIT) {
  throw new Error(`GOHO worklet source is pinned to ${BUILD_COMMIT}, not ${requestedBuild}.`);
}

function percentile(sortedValues, fraction) {
  if (!sortedValues.length) return 0;
  return sortedValues[Math.min(sortedValues.length - 1, Math.ceil(fraction * sortedValues.length) - 1)];
}

class GohoWebDspProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.module = null;
    this.handle = 0;
    this.outputPointer = 0;
    this.ready = false;
    this.disposed = false;
    this.metricBlocks = [];
    this.processErrors = 0;
    const performanceApi = globalThis.performance;
    this.timer = typeof performanceApi?.now === "function"
      ? () => performanceApi.now()
      : null;
    this.port.onmessage = (event) => this.onMessage(event.data);
  }

  reportMetrics() {
    if (!this.metricBlocks.length || !this.module) return;
    const blocks = this.metricBlocks;
    const dspTimes = blocks.map((block) => block.dspMs).filter(Number.isFinite).sort((a, b) => a - b);
    const workletTimes = blocks.map((block) => block.workletMs).filter(Number.isFinite).sort((a, b) => a - b);
    const sum = (values) => values.reduce((total, value) => total + value, 0);
    const frames = blocks.map((block) => block.frames);
    const last = blocks.at(-1);
    this.port.postMessage({
      type: "metrics",
      state: "running",
      sampleRate,
      timingSource: this.timer ? "performance.now" : "unavailable",
      blockFrames: last.frames,
      quantumFramesMin: Math.min(...frames),
      quantumFramesMax: Math.max(...frames),
      windowBlocks: blocks.length,
      dspMeanMs: dspTimes.length ? sum(dspTimes) / dspTimes.length : null,
      dspP95Ms: dspTimes.length ? percentile(dspTimes, 0.95) : null,
      dspP99Ms: dspTimes.length ? percentile(dspTimes, 0.99) : null,
      dspMaxMs: dspTimes.at(-1) ?? null,
      workletMeanMs: workletTimes.length ? sum(workletTimes) / workletTimes.length : null,
      workletP95Ms: workletTimes.length ? percentile(workletTimes, 0.95) : null,
      workletP99Ms: workletTimes.length ? percentile(workletTimes, 0.99) : null,
      workletMaxMs: workletTimes.at(-1) ?? null,
      budgetMs: last.budgetMs,
      processErrors: this.processErrors,
      wasmMemoryBytes: this.module.HEAPU8.buffer.byteLength,
      activeInstances: 1
    });
    this.metricBlocks = [];
  }

  async onMessage(message) {
    if (!message || typeof message.type !== "string") return;
    if (message.type === "initialize") {
      try {
        if (!(message.wasmBytes instanceof ArrayBuffer) || message.wasmBytes.byteLength === 0) {
          throw new Error("Verified GOHO WASM bytes were not transferred to the AudioWorklet.");
        }
        if (message.buildCommit && message.buildCommit !== BUILD_COMMIT) {
          throw new Error(`GOHO runtime version mismatch: expected ${message.buildCommit}, loaded ${BUILD_COMMIT || "unversioned"}.`);
        }
        this.module = await createGohoWebDsp({ wasmBinary: new Uint8Array(message.wasmBytes) });
        this.handle = this.module._goho_web_dsp_create(sampleRate);
        this.outputPointer = this.module._malloc(
          kWasmChunkFrames * 2 * Float32Array.BYTES_PER_ELEMENT,
        );
        this.ready = this.handle !== 0 && this.outputPointer !== 0;
        if (!this.ready) {
          if (this.handle) this.module._goho_web_dsp_destroy(this.handle);
          if (this.outputPointer) this.module._free(this.outputPointer);
          this.handle = 0;
          this.outputPointer = 0;
          throw new Error("GOHO Web DSP runtime allocation failed");
        }
        this.port.postMessage({ type: "ready", abiVersion: this.module._goho_web_dsp_abi_version(), buildCommit: BUILD_COMMIT });
      } catch (error) {
      this.port.postMessage({ type: "error", message: String(error) });
      }
      return;
    }
    if (!this.ready) return;
    if (message.type === "apply-graph") {
      const bytes = new TextEncoder().encode(message.json);
      const pointer = this.module._malloc(bytes.length);
      if (!pointer) return this.port.postMessage({ type: "error", requestId: message.requestId, message: "graph buffer allocation failed" });
      this.module.HEAPU8.set(bytes, pointer);
      const status = this.module._goho_web_dsp_apply_graph(this.handle, pointer, bytes.length);
      this.module._free(pointer);
      this.port.postMessage({ type: "graph-applied", requestId: message.requestId, status });
      return;
    }
    if (message.type === "set-parameter") {
      const encode = (value) => {
        const bytes = new TextEncoder().encode(`${value}\0`);
        const pointer = this.module._malloc(bytes.length);
        if (!pointer) return 0;
        this.module.HEAPU8.set(bytes, pointer);
        return { pointer, length: bytes.length };
      };
      const node = encode(message.nodeId);
      const protocolParameterKey = message.protocolParameterKey ?? message.parameterId;
      const parameter = encode(protocolParameterKey);
      if (!node || !parameter) {
        if (node) this.module._free(node.pointer);
        if (parameter) this.module._free(parameter.pointer);
        this.port.postMessage({ type: "parameter-set", requestId: message.requestId, status: -6 });
        return;
      }
      const status = this.module._goho_web_dsp_set_parameter(
        this.handle, node.pointer, parameter.pointer, message.value,
      );
      this.module._free(node.pointer);
      this.module._free(parameter.pointer);
      this.port.postMessage({ type: "parameter-set", requestId: message.requestId, status });
      return;
    }
    if (message.type === "dispose") {
      if (this.handle) this.module._goho_web_dsp_destroy(this.handle);
      if (this.outputPointer) this.module._free(this.outputPointer);
      this.handle = 0;
      this.outputPointer = 0;
      this.ready = false;
      this.disposed = true;
      this.port.postMessage({ type: "disposed", requestId: message.requestId });
    }
  }

  process(_inputs, outputs) {
    if (this.disposed) return false;
    const channels = outputs[0] || [];
    const frames = channels.length > 0 ? channels[0].length : 0;
    if (!this.ready) {
      for (const channel of channels) channel.fill(0);
      return true;
    }

    const callbackStartedAt = this.timer?.() ?? 0;
    let dspMs = 0;
    let processFailed = false;
    let offset = 0;
    while (offset < frames) {
      const count = Math.min(kWasmChunkFrames, frames - offset);
      const dspStartedAt = this.timer?.() ?? 0;
      const status = this.module._goho_web_dsp_process(
        this.handle, this.outputPointer, count,
      );
      if (this.timer) dspMs += this.timer() - dspStartedAt;
      if (status !== 0) {
        for (const channel of channels) channel.fill(0);
        this.processErrors += 1;
        processFailed = true;
        break;
      }
      const start = this.outputPointer >>> 2;
      if (channels[0]) {
        for (let frame = 0; frame < count; frame++)
          channels[0][offset + frame] = this.module.HEAPF32[start + frame * 2];
      }
      if (channels[1]) {
        for (let frame = 0; frame < count; frame++)
          channels[1][offset + frame] = this.module.HEAPF32[start + frame * 2 + 1];
      }
      for (let channel = 2; channel < channels.length; channel++)
        channels[channel].fill(0, offset, offset + count);
      offset += count;
    }
    this.metricBlocks.push({
      frames,
      dspMs: this.timer ? dspMs : null,
      workletMs: this.timer ? this.timer() - callbackStartedAt : null,
      budgetMs: frames / sampleRate * 1000
    });
    if (processFailed || this.metricBlocks.length >= kMetricsWindowBlocks) this.reportMetrics();
    return true;
  }
}

registerProcessor("goho-web-dsp", GohoWebDspProcessor);
