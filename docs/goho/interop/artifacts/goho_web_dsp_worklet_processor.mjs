import createGohoWebDsp from "./goho_web_dsp.mjs";

const kWasmChunkFrames = 512;

class GohoWebDspProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.module = null;
    this.handle = 0;
    this.outputPointer = 0;
    this.ready = false;
    this.port.onmessage = (event) => this.onMessage(event.data);
  }

  async onMessage(message) {
    if (!message || typeof message.type !== "string") return;
    if (message.type === "initialize" && message.wasmBytes) {
      try {
        this.module = await createGohoWebDsp({
          wasmBinary: new Uint8Array(message.wasmBytes),
        });
        this.handle = this.module._goho_web_dsp_create(sampleRate);
        this.outputPointer = this.module._malloc(
          kWasmChunkFrames * 2 * Float32Array.BYTES_PER_ELEMENT,
        );
        this.ready = this.handle !== 0 && this.outputPointer !== 0;
        if (!this.ready) throw new Error("GOHO Web DSP runtime allocation failed");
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
      if (!pointer) return this.port.postMessage({ type: "error", message: "graph buffer allocation failed" });
      this.module.HEAPU8.set(bytes, pointer);
      const status = this.module._goho_web_dsp_apply_graph(this.handle, pointer, bytes.length);
      this.module._free(pointer);
      if (status !== 0) this.port.postMessage({ type: "error", message: `apply graph failed: ${status}` });
      return;
    }
    if (message.type === "set-parameter") {
      const protocolParameterKey = message.protocolParameterKey ?? message.parameterId;
      if (typeof message.nodeId !== "string" ||
          typeof protocolParameterKey !== "string" ||
          typeof message.value !== "number") {
        this.port.postMessage({ type: "error", message: "invalid parameter message" });
        return;
      }
      const encode = (value) => {
        const bytes = new TextEncoder().encode(`${value}\0`);
        const pointer = this.module._malloc(bytes.length);
        this.module.HEAPU8.set(bytes, pointer);
        return { pointer, length: bytes.length };
      };
      const node = encode(message.nodeId);
      const parameter = encode(protocolParameterKey);
      const status = this.module._goho_web_dsp_set_parameter(
        this.handle, node.pointer, parameter.pointer, message.value,
      );
      this.module._free(node.pointer);
      this.module._free(parameter.pointer);
      if (status !== 0) this.port.postMessage({ type: "error", message: `set parameter failed: ${status}` });
    }
  }

  process(_inputs, outputs) {
    const channels = outputs[0] || [];
    const frames = channels.length > 0 ? channels[0].length : 0;
    if (!this.ready) {
      for (const channel of channels) channel.fill(0);
      return true;
    }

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
    return true;
  }
}

registerProcessor("goho-web-dsp", GohoWebDspProcessor);
