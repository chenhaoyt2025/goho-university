export const GOHO_AUDIO_HANDOFF_URL = new URL("../../../docs/goho/interop/GOHO_ONLINE_HANDOFF_MANIFEST.json", import.meta.url);

const REQUIRED_RUNTIME_PATHS = [
  "artifacts/goho_web_dsp.wasm",
  "artifacts/goho_web_dsp.mjs",
  "artifacts/goho_web_dsp_worklet_loader.mjs",
  "artifacts/goho_web_dsp_worklet_processor.mjs"
];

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

function isGohoControlledOrigin(locationObject) {
  const hostname = String(locationObject?.hostname || "").toLowerCase();
  return hostname === "goho.party" || hostname === "www.goho.party"
    || hostname === "goho-university.pages.dev" || hostname.endsWith(".goho-university.pages.dev");
}

function normalizeHandoff(manifest) {
  const artifacts = manifest?.runtime_artifacts;
  const byPath = new Map(Array.isArray(artifacts) ? artifacts.map((item) => [item.path, item]) : []);
  const [wasm, glue, loader, processor] = REQUIRED_RUNTIME_PATHS.map((path) => byPath.get(path));
  const validArtifact = (item) => item && Number.isInteger(item.size_bytes) && item.size_bytes > 0
    && /^[a-f0-9]{64}$/i.test(item.sha256);
  if (manifest?.manifest_version !== 2 || manifest?.interfaces?.module_catalog_version !== 2
    || manifest?.interfaces?.hardware_graph_schema_version !== 1 || manifest?.interfaces?.web_dsp_abi_version !== 1
    || manifest?.interfaces?.webusb_protocol_version !== 1
    || typeof manifest?.source?.source_commit !== "string" || !/^[a-f0-9]{40}$/i.test(manifest.source.source_commit)
    || typeof manifest?.source?.build_commit !== "string" || !/^[a-f0-9]{40}$/i.test(manifest.source.build_commit)
    || ![wasm, glue, loader, processor].every(validArtifact)) {
    return { ready: false, reason: "GOHO handoff manifest is missing Module Catalog v2, Web DSP ABI v1, pinned source, or verified runtime artifacts." };
  }
  return {
    ready: true,
    manifest: {
      ...manifest,
      dsp: { wasm_path: wasm.path, sha256: wasm.sha256, abi_version: manifest.interfaces.web_dsp_abi_version, wasm_bytes: wasm.size_bytes },
      module_catalog_version: manifest.interfaces.module_catalog_version,
      web_runtime: {
        build_commit: manifest.source.build_commit,
        module_path: glue.path,
        module: glue,
        loader_path: loader.path,
        loader,
        processor_path: processor.path,
        processor
      }
    }
  };
}

function hexDigest(bytes) {
  return [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function fetchVerifiedRuntimeArtifacts({ manifest, manifestUrl, fetchImpl = fetch } = {}) {
  const base = new URL(manifestUrl);
  const buildCommit = manifest?.source?.build_commit;
  if (typeof buildCommit !== "string" || !/^[a-f0-9]{40}$/i.test(buildCommit)) {
    throw new Error("GOHO runtime build commit is missing or invalid.");
  }
  if (!Array.isArray(manifest?.runtime_artifacts)) throw new Error("GOHO runtime artifact list is missing from the handoff manifest.");
  if (!globalThis.crypto?.subtle?.digest) throw new Error("Web Crypto SHA-256 is unavailable; verified GOHO runtime assets cannot be loaded.");

  const artifacts = REQUIRED_RUNTIME_PATHS.map((path) => ({ path, artifact: manifest.runtime_artifacts.find((item) => item.path === path) }));
  return Object.fromEntries(await Promise.all(artifacts.map(async ({ path, artifact }) => {
    if (!artifact) throw new Error(`GOHO handoff is missing ${path}.`);
    const url = new URL(artifact.path, base);
    url.searchParams.set("v", buildCommit);
    let response;
    try { response = await fetchImpl(url, { cache: "no-store" }); }
    catch { throw new Error(`GOHO runtime artifact could not be fetched: ${artifact.path}`); }
    if (!response.ok) throw new Error(`GOHO runtime artifact could not be loaded (${response.status}): ${artifact.path}`);
    const bytes = await response.arrayBuffer();
    if (bytes.byteLength !== artifact.size_bytes) throw new Error(`GOHO runtime artifact size mismatch: ${artifact.path}`);
    const actualHash = hexDigest(await crypto.subtle.digest("SHA-256", bytes));
    if (actualHash.toLowerCase() !== artifact.sha256.toLowerCase()) throw new Error(`GOHO runtime artifact SHA-256 mismatch: ${artifact.path}`);
    return [artifact.path, { artifact, url, bytes }];
  })));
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
  const ownerApprovedTest = releaseApproved && isGohoControlledOrigin(locationObject);
  if (releaseApproved && !isLocalOrigin(locationObject) && !ownerApprovedTest) {
    return { ready: false, reason: "GOHO DSP online-test approval is limited to GOHO-controlled domains." };
  }
  if (localTest && !isLocalOrigin(locationObject)) {
    return { ready: false, reason: "GOHO DSP public redistribution is not approved; this verified build runs only on localhost." };
  }
  return { ready: true, manifest: normalized.manifest, manifestUrl: String(manifestUrl), localTest, ownerApprovedTest };
}

export class GohoAudioHost {
  constructor({ onStatus = () => {}, onDiagnostic = () => {} } = {}) {
    this.onStatus = onStatus;
    this.onDiagnostic = onDiagnostic;
    this.context = null;
    this.runtime = null;
    this.started = false;
    this.localTest = false;
    this.statusSnapshot = { state: "stopped", contextState: "not created" };
    this.contextStateListener = null;
  }

  publishStatus(update, { reset = false } = {}) {
    if (reset) this.statusSnapshot = {};
    this.statusSnapshot = { ...this.statusSnapshot, ...update };
    this.onStatus({ ...this.statusSnapshot });
    return { ...this.statusSnapshot };
  }

  diagnostic(eventName, details = {}) {
    try {
      this.onDiagnostic({
        eventName,
        at: new Date().toISOString(),
        result: "observed",
        ...details
      });
    } catch { /* Diagnostics must not interfere with audio lifecycle. */ }
  }

  getStatus() {
    return { ...this.statusSnapshot };
  }

  async start({ patch } = {}) {
    if (this.started) return { sampleRate: this.context?.sampleRate };
    this.publishStatus({ state: "starting", contextState: "creating" }, { reset: true });
    try {
      if (!globalThis.AudioContext || !globalThis.WebAssembly || !globalThis.isSecureContext) {
        throw new Error("AudioWorklet and WebAssembly require a supported browser in a secure context.");
      }
      // Construct and resume synchronously from the Start Audio click before any network await.
      this.context = new AudioContext({ latencyHint: "interactive", sampleRate: 48000 });
      const context = this.context;
      this.diagnostic("audio-context-created", { phase: "construct-context", result: "ok", sampleRate: context.sampleRate, state: context.state });
      this.publishStatus({ contextState: context.state, sampleRate: context.sampleRate });
      if (context.sampleRate !== 48000) {
        throw new Error(`GOHO Graph Apply activation confirmation requires a 48000 Hz AudioContext; browser created ${context.sampleRate} Hz.`);
      }
      this.contextStateListener = () => {
        if (this.context !== context) return;
        this.diagnostic("audio-context-state-change", { phase: "context-state", result: "observed", state: context.state });
        this.publishStatus({ contextState: context.state });
      };
      context.addEventListener?.("statechange", this.contextStateListener);
      await context.resume();
      this.diagnostic("audio-context-resumed", { phase: "resume", result: "ok", sampleRate: context.sampleRate, state: context.state });
      this.publishStatus({ contextState: context.state, sampleRate: context.sampleRate });
      if (context.state !== "running") throw new Error(`AudioContext did not start from the user gesture (state: ${context.state}).`);
      const status = await inspectAudioHandoff();
      if (!status.ready) {
        this.localTest = false;
        throw new AudioHandoffPendingError(status.reason);
      }
      if (!context.audioWorklet?.addModule) throw new Error("This browser does not support AudioWorklet.");

      const verified = await fetchVerifiedRuntimeArtifacts({
        manifest: status.manifest,
        manifestUrl: status.manifestUrl
      });
      const wasm = verified[REQUIRED_RUNTIME_PATHS[0]];
      const buildCommit = status.manifest.web_runtime.build_commit;
      const adapterUrl = new URL("./goho-audio-adapter.mjs", import.meta.url);
      adapterUrl.searchParams.set("v", new URL(import.meta.url).searchParams.get("v") || buildCommit);
      const adapter = await import(adapterUrl.href);
      if (typeof adapter.createGohoAudioRuntime !== "function") throw new Error("GOHO web adapter has no createGohoAudioRuntime export.");

      this.localTest = status.localTest;
      this.runtime = await adapter.createGohoAudioRuntime(context, {
        manifest: status.manifest,
        wasmBytes: wasm.bytes,
        wasmUrl: wasm.url.href,
        buildCommit,
        patch,
        onMetrics: (metrics) => {
          if (this.context !== context || context.state === "closed") return;
          this.publishStatus({ ...metrics, state: metrics.state || (this.started ? "running" : "starting"), sampleRate: context.sampleRate, contextState: context.state, localTest: this.localTest });
        },
        onDiagnostic: (event) => this.diagnostic(event.eventName || "audio-diagnostic", event)
      });
      if (!this.runtime?.node || typeof this.runtime.dispose !== "function") throw new Error("GOHO Web DSP adapter returned an invalid AudioWorklet runtime.");
      if (typeof this.runtime.activateOutput === "function") this.runtime.activateOutput();
      else this.runtime.node.connect(context.destination);
      this.diagnostic("audio-output-active", {
        phase: "connect-output",
        result: "ok",
        sampleRate: context.sampleRate,
        graphApplyRequestId: this.runtime.initialGraphAck?.requestId ?? null,
        graphGeneration: this.runtime.initialGraphAck?.graphGeneration ?? null
      });
      if (context.state !== "running") await context.resume();
      if (context.state !== "running") throw new Error(`AudioContext did not enter running state (state: ${context.state}).`);
      this.started = true;
      const initialAck = this.runtime.initialGraphAck || {};
      this.publishStatus({
        state: "running",
        contextState: context.state,
        sampleRate: context.sampleRate,
        wasmBytes: wasm.bytes.byteLength,
        wasmMemoryBytes: initialAck.wasmMemoryBytes ?? this.statusSnapshot.wasmMemoryBytes ?? null,
        activeInstances: 1,
        buildCommit,
        localTest: this.localTest,
        graphApplied: true,
        graphRequestAccepted: true,
        graphUpdatePending: false,
        graphApplyOutcome: "activated",
        graphApplyRequestId: initialAck.requestId,
        graphApplyStatus: 0,
        graphApplyPhase: "block-edge",
        graphActivationEvidence: initialAck.activationEvidence,
        activated: true,
        graphGeneration: initialAck.graphGeneration,
        renderBlockCount: initialAck.renderBlockCount,
        successfulProcessBlockCount: initialAck.successfulProcessBlockCount,
        lastRenderFrames: initialAck.lastRenderFrames,
        pendingGraphRequestId: null,
        lastAppliedGraphRequestId: initialAck.lastAppliedGraphRequestId,
        lastGraphApplyError: null,
        audioMetricsAvailable: initialAck.audioMetricsAvailable === true,
        metricsAvailability: initialAck.audioMetricsAvailable ? "available" : "waiting for first 256-block metrics window"
      });
      return { sampleRate: context.sampleRate, initialGraphAck: { ...initialAck } };
    } catch (error) {
      const pending = error instanceof AudioHandoffPendingError;
      try { await this.stop(); } catch { /* Preserve the initialization failure. */ }
      const details = {
        state: pending ? "pending" : "error",
        reason: error.message,
        message: error.message,
        requestId: error.requestId ?? null,
        requestType: error.requestType ?? null,
        phase: error.phase ?? null,
        code: error.code ?? null,
        status: error.status ?? null,
        stack: error.stack || null,
        remoteWorkletStack: error.remoteStack || null
      };
      this.publishStatus({ contextState: "closed", ...details });
      throw error;
    }
  }

  updatePatch(patch) { return this.runtime?.updatePatch?.(patch); }

  setParameter(nodeId, parameterId, value, options) { return this.runtime?.setParameter?.(nodeId, parameterId, value, options); }

  capturePcm(sampleCount = 8192) { return this.runtime?.capturePcm?.(sampleCount); }

  async stop() {
    const runtime = this.runtime;
    const context = this.context;
    this.runtime = null;
    this.context = null;
    this.started = false;
    this.localTest = false;
    let stopError = null;
    try { await runtime?.dispose?.(); }
    catch (error) { stopError = error; }
    finally { if (context && context.state !== "closed") await context.close(); }
    if (context && this.contextStateListener) context.removeEventListener?.("statechange", this.contextStateListener);
    this.contextStateListener = null;
    this.diagnostic("audio-runtime-stopped", { phase: "dispose", result: stopError ? "error" : "ok", code: stopError?.code || null, message: stopError?.message || null });
    this.publishStatus({
      state: "stopped",
      contextState: "closed",
      sampleRate: null,
      blockFrames: null,
      quantumFramesMin: null,
      quantumFramesMax: null,
      timingSource: null,
      dspMeanMs: null,
      dspP95Ms: null,
      dspP99Ms: null,
      dspMaxMs: null,
      workletMeanMs: null,
      workletP95Ms: null,
      workletP99Ms: null,
      workletMaxMs: null,
      budgetMs: null,
      processErrors: 0,
      wasmBytes: null,
      wasmMemoryBytes: null,
      activeInstances: 0,
      graphApplied: false,
      graphRequestAccepted: false,
      graphUpdatePending: false,
      graphApplyOutcome: "idle",
      graphApplyRequestId: null,
      graphApplyPhase: null,
      graphActivationEvidence: null,
      activated: false,
      graphGeneration: 0,
      renderBlockCount: 0,
      successfulProcessBlockCount: 0,
      lastRenderFrames: null,
      pendingGraphRequestId: null,
      lastAppliedGraphRequestId: null,
      lastGraphApplyError: null,
      audioMetricsAvailable: false,
      metricsAvailability: "unavailable"
    }, { reset: true });
    if (stopError) throw stopError;
  }
}
