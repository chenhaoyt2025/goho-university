export const GOHO_AUDIO_HANDOFF_URL = new URL("../../../docs/goho/interop/GOHO_ONLINE_HANDOFF_MANIFEST.json", import.meta.url);

export class AudioHandoffPendingError extends Error {
  constructor(message = "GOHO Web DSP handoff is incomplete.") {
    super(message);
    this.name = "AudioHandoffPendingError";
    this.code = "GOHO_DSP_HANDOFF_PENDING";
  }
}

function isLocalOrigin(locationObject) {
  return Boolean(locationObject && ["localhost", "127.0.0.1", "::1"].includes(locationObject.hostname));
}

function normalizeHandoff(manifest) {
  const artifacts = manifest?.runtime_artifacts;
  const wasm = artifacts?.find((item) => item.path === "artifacts/goho_web_dsp.wasm");
  const glue = artifacts?.find((item) => item.path === "artifacts/goho_web_dsp.mjs");
  const processor = artifacts?.find((item) => item.path === "artifacts/goho_web_dsp_worklet_processor.mjs");
  if (manifest?.manifest_version !== 2 || manifest?.interfaces?.module_catalog_version !== 2
    || manifest?.interfaces?.hardware_graph_schema_version !== 1 || manifest?.interfaces?.web_dsp_abi_version !== 1
    || manifest?.interfaces?.webusb_protocol_version !== 1
    || typeof manifest?.source?.source_commit !== "string" || !/^[a-f0-9]{40}$/i.test(manifest.source.source_commit)
    || typeof manifest?.source?.build_commit !== "string" || !/^[a-f0-9]{40}$/i.test(manifest.source.build_commit)
    || ![wasm, glue, processor].every((item) => item && Number.isInteger(item.size_bytes) && item.size_bytes > 0 && /^[a-f0-9]{64}$/i.test(item.sha256))) {
    return { ready: false, reason: "GOHO handoff manifest is missing Module Catalog v2, Web DSP ABI v1, pinned source, or verified runtime artifacts." };
  }
  return {
    ready: true,
    manifest: {
      ...manifest,
      dsp: { wasm_path: wasm.path, sha256: wasm.sha256, abi_version: manifest.interfaces.web_dsp_abi_version, wasm_bytes: wasm.size_bytes },
      module_catalog_version: manifest.interfaces.module_catalog_version,
      web_runtime: { module_path: glue.path, processor_path: processor.path }
    }
  };
}

export async function inspectAudioHandoff({ fetchImpl = fetch, manifestUrl = GOHO_AUDIO_HANDOFF_URL, locationObject = globalThis.location } = {}) {
  let response;
  try { response = await fetchImpl(manifestUrl, { cache: "no-store" }); }
  catch { return { ready: false, reason: "GOHO online DSP handoff manifest is not reachable." }; }
  if (!response.ok) return { ready: false, reason: "GOHO online DSP handoff manifest has not been delivered." };
  let rawManifest;
  try { rawManifest = await response.json(); }
  catch { return { ready: false, reason: "GOHO online DSP handoff manifest is invalid JSON." }; }
  const normalized = normalizeHandoff(rawManifest);
  if (!normalized.ready) return normalized;
  const license = rawManifest.acceptance_limits?.goho_authored_code_license || "TODO / UNVERIFIED";
  const releaseApproved = rawManifest.release_approval?.public_web_redistribution === true;
  const licensePending = /TODO|UNVERIFIED|NOT GRANTED|UNKNOWN/i.test(license);
  const localTest = licensePending && !releaseApproved;
  if (localTest && !isLocalOrigin(locationObject)) {
    return { ready: false, reason: "GOHO DSP public redistribution is not approved; this verified build runs only on localhost." };
  }
  return { ready: true, manifest: normalized.manifest, manifestUrl: String(manifestUrl), localTest };
}

export class GohoAudioHost {
  constructor({ onStatus = () => {} } = {}) {
    this.onStatus = onStatus;
    this.context = null;
    this.runtime = null;
    this.started = false;
    this.localTest = false;
  }

  async start({ patch } = {}) {
    this.onStatus({ state: "starting" });
    const status = await inspectAudioHandoff();
    if (!status.ready) {
      this.onStatus({ state: "pending", reason: status.reason });
      throw new AudioHandoffPendingError(status.reason);
    }
    if (!globalThis.AudioContext || !globalThis.WebAssembly || !globalThis.isSecureContext) {
      throw new Error("AudioWorklet and WebAssembly require a supported browser in a secure context.");
    }
    const base = new URL(status.manifestUrl);
    const wasmUrl = new URL(status.manifest.dsp.wasm_path, base);
    const wasmResponse = await fetch(wasmUrl, { cache: "no-store" });
    if (!wasmResponse.ok) throw new Error(`GOHO DSP WASM could not be loaded (${wasmResponse.status}).`);
    const wasmBytes = await wasmResponse.arrayBuffer();
    if (wasmBytes.byteLength !== status.manifest.dsp.wasm_bytes) throw new Error("GOHO DSP WASM size does not match its handoff manifest.");
    const digest = await crypto.subtle.digest("SHA-256", wasmBytes);
    const actualHash = [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
    if (actualHash.toLowerCase() !== status.manifest.dsp.sha256.toLowerCase()) throw new Error("GOHO DSP WASM SHA-256 does not match its handoff manifest.");
    const adapter = await import("./goho-audio-adapter.mjs");
    if (typeof adapter.createGohoAudioRuntime !== "function") throw new Error("GOHO web adapter has no createGohoAudioRuntime export.");
    this.context = new AudioContext();
    this.localTest = status.localTest;
    try {
      this.runtime = await adapter.createGohoAudioRuntime(this.context, {
        manifest: status.manifest,
        wasmBytes,
        wasmUrl: wasmUrl.href,
        patch,
        onMetrics: (metrics) => this.onStatus({ state: metrics.state || "running", sampleRate: this.context?.sampleRate, localTest: this.localTest, ...metrics })
      });
      if (!this.runtime?.node || typeof this.runtime.dispose !== "function") throw new Error("GOHO Web DSP adapter returned an invalid AudioWorklet runtime.");
      this.runtime.node.connect(this.context.destination);
      await this.context.resume();
      this.started = true;
      this.onStatus({ state: "running", sampleRate: this.context.sampleRate, blockFrames: null, wasmBytes: wasmBytes.byteLength, wasmMemoryBytes: null, activeInstances: 1, localTest: this.localTest });
      return { sampleRate: this.context.sampleRate };
    } catch (error) {
      await this.stop();
      throw error;
    }
  }

  updatePatch(patch) { return this.runtime?.updatePatch?.(patch); }

  setParameter(nodeId, parameterId, value) { return this.runtime?.setParameter?.(nodeId, parameterId, value); }

  async stop() {
    const runtime = this.runtime;
    const context = this.context;
    this.runtime = null;
    this.context = null;
    this.started = false;
    this.localTest = false;
    try { await runtime?.dispose?.(); } finally { if (context && context.state !== "closed") await context.close(); }
    this.onStatus({ state: "stopped" });
  }
}
