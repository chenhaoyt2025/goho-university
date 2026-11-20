import createGohoRack011 from "./goho_rack_011.mjs";
import {
  setRackModuleParameter,
  submitRackPatchV3,
  triggerRackModule,
} from "./patch_adapter_v3.mjs";

const MAX_FRAMES = 512;
const SAMPLE_RATE_HZ = 48000;
const PROCESSOR_NAME = "goho-rack-011-v3";

class GohoRack011Processor extends AudioWorkletProcessor {
  constructor(options) {
    super();
    this.module = null;
    this.handle = 0;
    this.scratch = 0;
    this.ready = false;
    this.pendingRevision = 0;
    this.patchBundle = null;
    this.queuedMessages = [];
    this.port.onmessage = (event) => this.onCommand(event.data);
    const wasmBytes = options?.processorOptions?.wasmBytes;
    if (!(wasmBytes instanceof ArrayBuffer) || !wasmBytes.byteLength) {
      this.port.postMessage({ type: "error", code: "WASM_BYTES_MISSING" });
      return;
    }
    createGohoRack011({ wasmBinary: wasmBytes }).then((module) => {
      if (module._goho_rack_011_abi_version() !== 2)
        throw new Error("Rack ABI version mismatch");
      this.handle = module._goho_rack_011_create(SAMPLE_RATE_HZ);
      if (!this.handle) throw new Error("Rack context initialization failed");
      this.scratch = module._malloc(MAX_FRAMES * 2 * Float32Array.BYTES_PER_ELEMENT);
      if (!this.scratch) throw new Error("Rack PCM buffer allocation failed");
      this.module = module;
      this.ready = true;
      this.port.postMessage({ type: "ready", abiVersion: 2,
        sampleRate: SAMPLE_RATE_HZ,
        contextBytes: module._goho_rack_011_context_bytes(),
        wasmMemoryBytes: module.HEAPU8.buffer.byteLength });
      const queued = this.queuedMessages;
      this.queuedMessages = [];
      for (const command of queued) this.onCommand(command);
    }).catch((error) => {
      this.port.postMessage({ type: "error", code: "RACK_INIT_FAILED",
        message: String(error?.message ?? error) });
    });
  }

  onCommand(command) {
    if (!this.ready) {
      this.queuedMessages.push(command);
      return;
    }
    try {
      if (command?.type === "apply-patch") {
        if (this.pendingRevision)
          throw new Error("BUSY: a Rack patch is awaiting a process block");
        const bundle = command.bundle ?? {
          patch: command.patch,
          customDefinitions: command.customDefinitions ?? {},
        };
        const targetRevision = submitRackPatchV3(this.module, this.handle,
          bundle.patch, bundle.customDefinitions ?? {});
        this.pendingRevision = targetRevision;
        this.patchBundle = bundle;
        this.port.postMessage({ type: "patch-queued", requestId: command.requestId,
          targetRevision });
        return;
      }
      if (command?.type === "set-parameter") {
        if (!this.patchBundle || this.pendingRevision)
          throw new Error("BUSY: no active patch or a patch is pending");
        const updatedPatch = setRackModuleParameter(this.patchBundle.patch,
          command.moduleId, command.parameterId, command.value);
        const targetRevision = submitRackPatchV3(this.module, this.handle,
          updatedPatch, this.patchBundle.customDefinitions);
        this.patchBundle = { ...this.patchBundle, patch: updatedPatch };
        this.pendingRevision = targetRevision;
        this.port.postMessage({ type: "patch-queued", requestId: command.requestId,
          targetRevision });
        return;
      }
      if (command?.type === "trigger-module") {
        triggerRackModule(this.module, this.handle, command.moduleId);
        this.port.postMessage({ type: "trigger-accepted", requestId: command.requestId,
          moduleId: command.moduleId });
        return;
      }
      throw new Error("unsupported Rack Worklet command");
    } catch (error) {
      this.port.postMessage({ type: "command-error", requestId: command?.requestId,
        message: String(error?.message ?? error) });
    }
  }

  process(_inputs, outputs) {
    const channels = outputs[0] ?? [];
    const left = channels[0];
    const right = channels[1];
    if (!left) return true;
    const frames = left.length;
    if (!this.ready || !right || frames < 1) {
      for (let i = 0; i < frames; ++i) {
        left[i] = 0;
        if (right) right[i] = 0;
      }
      return true;
    }

    let offset = 0;
    while (offset < frames) {
      const chunk = Math.min(MAX_FRAMES, frames - offset);
      if (this.module._goho_rack_011_process(this.handle, this.scratch, chunk) !== 0) {
        for (let i = offset; i < frames; ++i) {
          left[i] = 0;
          right[i] = 0;
        }
        this.port.postMessage({ type: "error", code: "PROCESS_FAILED" });
        return true;
      }
      const interleaved = this.scratch >>> 2;
      for (let i = 0; i < chunk; ++i) {
        left[offset + i] = this.module.HEAPF32[interleaved + i * 2];
        right[offset + i] = this.module.HEAPF32[interleaved + i * 2 + 1];
      }
      offset += chunk;
    }

    if (this.pendingRevision) {
      const activeRevision = this.module._goho_rack_011_active_revision(this.handle);
      if (activeRevision === this.pendingRevision) {
        const revision = this.pendingRevision;
        this.pendingRevision = 0;
        this.port.postMessage({ type: "patch-active", revision });
      }
    }
    return true;
  }
}

registerProcessor(PROCESSOR_NAME, GohoRack011Processor);
