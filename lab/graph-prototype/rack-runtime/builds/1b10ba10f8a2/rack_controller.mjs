import { compileRackPatch } from "./patch_adapter.mjs";

/**
 * Main-thread API for a Rack Worklet running in a caller-owned AudioContext.
 * It validates and stores user Rack/Custom definitions, while DSP stays in WASM.
 */
export class GohoRackController {
  constructor(node) {
    this.node = node;
    this.nextRequestId = 1;
    this.pending = new Map();
    this.node.port.addEventListener("message", (event) => this.#onMessage(event.data));
    this.node.port.start();
  }

  #onMessage(message) {
    if (!message || typeof message.type !== "string") return;
    if (message.type === "patch-active" || message.type === "error") {
      const entry = this.pending.get(message.requestId);
      if (entry) {
        this.pending.delete(message.requestId);
        if (message.type === "error") entry.reject(new Error(message.message));
        else entry.resolve(message);
      }
    }
  }

  /** Applies a saved Rack Patch and Custom Definition at a block boundary. */
  applyPatch(patch, customDefinition) {
    compileRackPatch(patch, customDefinition);
    const requestId = this.nextRequestId++;
    return new Promise((resolve, reject) => {
      this.pending.set(requestId, { resolve, reject });
      this.node.port.postMessage({
        type: "apply-patch", requestId, patch, customDefinition,
      });
    });
  }

  /** Saves the editable Rack and Custom Definition as a portable JSON bundle. */
  savePatch(patch, customDefinition) {
    compileRackPatch(patch, customDefinition);
    return JSON.stringify({ patch, customDefinition }, null, 2);
  }

  /** Parses and re-applies a previously saved JSON bundle. */
  async loadPatch(serialized) {
    const bundle = JSON.parse(serialized);
    return this.applyPatch(bundle.patch, bundle.customDefinition);
  }

  /** Updates one Plaits module parameter without rebuilding the Rack graph. */
  setPlaitsParameter(patch, parameterId, value) {
    const plaits = patch.modules.find((module) =>
      module.type === "mutable.plaits.original.v1");
    if (!plaits || !["engine", "pitchSemitones", "harmonics", "timbre", "morph"].includes(parameterId))
      throw new Error(`Unknown Plaits parameter ${parameterId}`);
    const updated = structuredClone(patch);
    updated.modules.find((module) => module.id === plaits.id)
      .parameters[parameterId] = value;
    return updated;
  }
}
