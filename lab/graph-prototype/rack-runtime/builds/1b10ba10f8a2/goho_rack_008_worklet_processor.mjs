import createGohoRack008 from "./goho_rack_008.mjs";
import { submitRackPatch } from "./patch_adapter.mjs";

const kWorkletChunkFrames = 512;

class GohoRack008Processor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.module = null;
    this.handle = 0;
    this.outputPointer = 0;
    this.ready = false;
    this.pendingAck = null;
    this.port.onmessage = (event) => this.#onMessage(event.data);
  }

  async #onMessage(message) {
    if (!message || typeof message.type !== "string") return;
    if (message.type === "initialize" && message.wasmBytes) {
      try {
        if (sampleRate !== 48000) throw new Error(`Rack v1 requires 48000 Hz; got ${sampleRate}`);
        this.module = await createGohoRack008({
          wasmBinary: new Uint8Array(message.wasmBytes),
        });
        this.handle = this.module._goho_rack_008_create(sampleRate);
        this.outputPointer = this.module._malloc(
          kWorkletChunkFrames * 2 * Float32Array.BYTES_PER_ELEMENT,
        );
        this.ready = this.handle !== 0 && this.outputPointer !== 0;
        if (!this.ready) throw new Error("Rack WASM context allocation failed");
        if (this.module._goho_rack_008_abi_version() !== 1)
          throw new Error("Unsupported Rack C ABI version");
        this.port.postMessage({
          type: "ready",
          abiVersion: 1,
          contextBytes: this.module._goho_rack_008_context_bytes(),
          contextPoolBytes: this.module._goho_rack_008_context_pool_bytes(),
          wasmMemoryBytes: this.module.HEAPU8.byteLength,
        });
      } catch (error) {
        this.port.postMessage({ type: "error", message: String(error) });
      }
      return;
    }
    if (!this.ready) return;
    if (message.type === "apply-patch") {
      try {
        if (this.pendingAck) throw new Error("Rack patch is awaiting its audio-block activation");
        const targetRevision = submitRackPatch(
          this.module, this.handle, message.patch, message.customDefinition,
        );
        this.pendingAck = { requestId: message.requestId, targetRevision };
        this.port.postMessage({
          type: "patch-accepted",
          requestId: message.requestId,
          targetRevision,
          activated: false,
        });
      } catch (error) {
        this.port.postMessage({
          type: "error", requestId: message.requestId, message: String(error),
        });
      }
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
      const count = Math.min(kWorkletChunkFrames, frames - offset);
      const status = this.module._goho_rack_008_process(
        this.handle, this.outputPointer, count,
      );
      if (status !== 0) {
        for (const channel of channels) channel.fill(0, offset);
        this.port.postMessage({ type: "error", message: `Rack process failed: ${status}` });
        return true;
      }
      const start = this.outputPointer >>> 2;
      for (let i = 0; i < count; i++) {
        if (channels[0]) channels[0][offset + i] = this.module.HEAPF32[start + i * 2];
        if (channels[1]) channels[1][offset + i] = this.module.HEAPF32[start + i * 2 + 1];
      }
      for (let channel = 2; channel < channels.length; channel++)
        channels[channel].fill(0, offset, offset + count);
      offset += count;
    }

    if (this.pendingAck && this.module._goho_rack_008_active_revision(this.handle) >=
        this.pendingAck.targetRevision) {
      this.port.postMessage({
        type: "patch-active",
        requestId: this.pendingAck.requestId,
        revision: this.module._goho_rack_008_active_revision(this.handle),
      });
      this.pendingAck = null;
    }
    return true;
  }
}

registerProcessor("goho-rack-008", GohoRack008Processor);
