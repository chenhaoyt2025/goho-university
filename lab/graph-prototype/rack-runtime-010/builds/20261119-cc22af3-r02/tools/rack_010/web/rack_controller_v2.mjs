import { loadRackPatchV2, saveRackPatchV2 } from "./patch_adapter_v2.mjs";

export async function createGohoRack010Node(audioContext, options = {}) {
  if (audioContext.sampleRate !== 48000)
    throw new Error("GOHO Rack 010 requires an AudioContext at 48 kHz");
  const wasmUrl = options.wasmUrl ?? new URL("./goho_rack_010.wasm", import.meta.url);
  const workletUrl = options.workletUrl ??
    new URL("./goho_rack_010_worklet_processor.mjs", import.meta.url);
  const response = await fetch(wasmUrl);
  if (!response.ok) throw new Error(`Rack WASM fetch failed: ${response.status}`);
  const wasmBytes = await response.arrayBuffer();
  await audioContext.audioWorklet.addModule(workletUrl);
  const node = new AudioWorkletNode(audioContext, "goho-rack-010", {
    numberOfInputs: 0,
    numberOfOutputs: 1,
    outputChannelCount: [2],
    processorOptions: { wasmBytes },
  });
  return new GohoRack010Controller(node);
}

export class GohoRack010Controller {
  constructor(node) {
    this.node = node;
    this.ready = new Promise((resolve, reject) => {
      this.readyResolve = resolve;
      this.readyReject = reject;
    });
    this.sequence = 1;
    this.pending = new Map();
    this.node.port.onmessage = (event) => this.onMessage(event.data);
  }

  onMessage(message) {
    if (message?.type === "ready") {
      this.node.__rackReady = true;
      this.readyResolve(message);
      return;
    }
    if (message?.type === "error" && !this.node.__rackReady) {
      this.readyReject(new Error(message.message ?? message.code));
      return;
    }
    if (message?.type === "error") {
      const failure = new Error(message.message ?? message.code);
      for (const pending of this.pending.values()) pending.reject(failure);
      this.pending.clear();
      this.onError?.(failure, message);
      return;
    }
    if (message?.type === "patch-active") {
      const pending = [...this.pending.values()].find((item) =>
        item.targetRevision === message.revision);
      if (pending) {
        this.pending.delete(pending.requestId);
        pending.resolve(message.revision);
      }
      return;
    }
    if (message?.type === "command-error") {
      const pending = this.pending.get(message.requestId);
      if (pending) {
        this.pending.delete(message.requestId);
        pending.reject(new Error(message.message));
      }
      return;
    }
    if (message?.type === "patch-queued") {
      const pending = this.pending.get(message.requestId);
      if (pending) pending.targetRevision = message.targetRevision;
      return;
    }
    if (message?.type === "trigger-accepted") {
      const pending = this.pending.get(message.requestId);
      if (pending) {
        this.pending.delete(message.requestId);
        pending.resolve(message.moduleId);
      }
    }
  }

  request(type, detail) {
    const requestId = this.sequence++;
    return new Promise((resolve, reject) => {
      this.pending.set(requestId, { requestId, resolve, reject, targetRevision: 0 });
      this.node.port.postMessage({ type, requestId, ...detail });
    });
  }

  async applyPatch(bundle) {
    await this.ready;
    const normalized = typeof bundle === "string" ? loadRackPatchV2(bundle) : bundle;
    return this.request("apply-patch", { bundle: normalized });
  }

  async setParameter(moduleId, parameterId, value) {
    await this.ready;
    return this.request("set-parameter", { moduleId, parameterId, value });
  }

  async triggerModule(moduleId) {
    await this.ready;
    return this.request("trigger-module", { moduleId });
  }

  static savePatch(bundle) {
    return saveRackPatchV2(bundle.patch, bundle.customDefinitions);
  }

  dispose() {
    this.node.disconnect();
  }
}
