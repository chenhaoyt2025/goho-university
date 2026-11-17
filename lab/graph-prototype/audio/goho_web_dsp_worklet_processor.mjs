import createGohoWebDsp from "../../../docs/goho/interop/artifacts/goho_web_dsp.mjs";

const kWasmChunkFrames = 512;

class GohoWebDspProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.module = null;
    this.handle = 0;
    this.outputPointer = 0;
    this.ready = false;
    this.disposed = false;
    this.blockCounter = 0;
    this.port.onmessage = (event) => this.onMessage(event.data);
  }

  async onMessage(message) {
    if (!message || typeof message.type !== "string") return;
    if (message.type === "initialize") {
      try {
        // AudioWorkletGlobalScope is worklet-like but is not consistently
        // exposed as WorkerGlobalScope. Emscripten uses this marker to select
        // its fetch-based worker loader for the adjacent .wasm asset.
        if (!globalThis.WorkerGlobalScope) globalThis.WorkerGlobalScope = class {};
        this.module = await createGohoWebDsp();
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
        this.port.postMessage({ type: "ready", abiVersion: this.module._goho_web_dsp_abi_version() });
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
      const parameter = encode(message.parameterId);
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

    const sampleMetrics = this.blockCounter++ % 64 === 0;
    const startedAt = sampleMetrics ? performance.now() : 0;
    let offset = 0;
    while (offset < frames) {
      const count = Math.min(kWasmChunkFrames, frames - offset);
      const status = this.module._goho_web_dsp_process(
        this.handle, this.outputPointer, count,
      );
      if (status !== 0) {
        for (const channel of channels) channel.fill(0, offset);
        this.port.postMessage({ type: "error", message: `audio process failed: ${status}` });
        return true;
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
    if (sampleMetrics) {
      const budgetMs = frames / sampleRate * 1000;
      this.port.postMessage({
        type: "metrics",
        blockFrames: frames,
        processTimeMs: performance.now() - startedAt,
        budgetMs,
        wasmMemoryBytes: this.module.HEAPU8.buffer.byteLength,
        activeInstances: 1
      });
    }
    return true;
  }
}

registerProcessor("goho-web-dsp", GohoWebDspProcessor);
