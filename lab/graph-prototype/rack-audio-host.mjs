const HANDOFF_ZIP_SHA256 = "98cedf81f5002ee82127ff26428a251734b3b01e8d613e266d5e1f3094aefec3";
const HANDOFF_MANIFEST_SHA256 = "18ebb8245337702aa0f1bac351b894c195e166eb38c7e3fcd0a45eecf941f771";
const BUILD_ID = "1b10ba10f8a2";
const PINNED_ASSETS = new Map([
  ["builds/1b10ba10f8a2/goho_rack_008.mjs", [30406, "c0269869155edc8811da28603de0c5a7aedc08c5b10e345d9dac92aee8424c5a"]],
  ["builds/1b10ba10f8a2/goho_rack_008.wasm", [225738, "1b10ba10f8a2d3b5d84ee96d37b118461b7b4f07bb232cf8bd0bf36165dca509"]],
  ["builds/1b10ba10f8a2/goho_rack_008_loader.mjs", [1794, "45a68913145da0259a30c0b54b3f3f952bdab1362b8754596ce58ef73b1bb2f7"]],
  ["builds/1b10ba10f8a2/goho_rack_008_worklet_processor.mjs", [3981, "c007aa6b1a8aff412af3a35ac04696d11c0a6cc68427b7b78b1f19e4905b2c59"]],
  ["builds/1b10ba10f8a2/patch_adapter.mjs", [9994, "033e314ad0450fc2f989138ac04dc0c03a4f093880ad917b5fbaad3a39e19308"]],
  ["builds/1b10ba10f8a2/rack_controller.mjs", [2357, "5b442a19b1e6c369abfdb86c43471be411d19c1e791d7d1a8f85121f838eaeae"]],
]);

async function sha256(bytes) {
  if (!globalThis.crypto?.subtle?.digest) throw new Error("Web Crypto SHA-256 is unavailable; Rack runtime verification cannot continue.");
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return [...digest].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function versioned(url, version) {
  const result = new URL(url);
  result.searchParams.set("v", version);
  return result;
}

export class GohoRackAudioHost {
  constructor({ onStatus = () => {} } = {}) {
    this.onStatus = onStatus;
    this.ready = false;
    this.started = false;
    this.context = null;
    this.node = null;
    this.controller = null;
    this.latestPatch = null;
    this.applyPromise = null;
    this.manifest = null;
  }

  publish(state, details, extra = {}) {
    this.onStatus({ state, details, ready: this.ready, started: this.started, ...extra });
  }

  async inspect() {
    try {
      const manifestUrl = new URL("./rack-runtime/manifest.json", import.meta.url);
      manifestUrl.searchParams.set("v", HANDOFF_ZIP_SHA256.slice(0, 12));
      const response = await fetch(manifestUrl, { cache: "no-store" });
      if (!response.ok) throw new Error(`Rack manifest request failed (${response.status}).`);
      const manifest = await response.json();
      if (manifest?.handoff !== "goho-rack-008" || manifest?.schema_version !== 1
        || manifest?.rack_patch_schema !== "goho.rack-patch.v1"
        || manifest?.custom_definition_schema !== "goho.custom-definition.v1"
        || manifest?.rack_c_abi_version !== 1 || manifest?.sample_rate_hz !== 48000
        || manifest?.handoff_zip_sha256 !== HANDOFF_ZIP_SHA256
        || manifest?.handoff_manifest_sha256 !== HANDOFF_MANIFEST_SHA256
        || manifest?.build_id !== BUILD_ID) {
        throw new Error("Rack handoff manifest does not match the pinned GOHO-RACK-008 build.");
      }
      const entries = Array.isArray(manifest.assets) ? manifest.assets : [];
      if (entries.length !== PINNED_ASSETS.size) throw new Error("Rack manifest asset list is incomplete.");
      const seen = new Set();
      for (const entry of entries) {
        const pinned = PINNED_ASSETS.get(entry.path);
        if (!pinned || seen.has(entry.path) || entry.size_bytes !== pinned[0] || entry.sha256 !== pinned[1]) throw new Error(`Rack manifest checksum declaration changed for ${entry.path || "unknown asset"}.`);
        seen.add(entry.path);
      }
      if (seen.size !== PINNED_ASSETS.size) throw new Error("Rack manifest omits a pinned runtime asset.");
      this.manifest = manifest;
      this.ready = true;
      this.publish("ready", `Verified GOHO Rack 008 · ABI 1 · ${BUILD_ID}`);
      return true;
    } catch (error) {
      this.ready = false;
      this.publish("unavailable", error.message);
      return false;
    }
  }

  async verifyRuntimeAssets() {
    if (!this.manifest && !(await this.inspect())) throw new Error("Verified GOHO Rack Runtime is unavailable.");
    const manifestUrl = new URL("./rack-runtime/manifest.json", import.meta.url);
    const verified = new Map();
    for (const entry of this.manifest.assets) {
      const url = versioned(new URL(entry.path, manifestUrl), BUILD_ID);
      let response;
      try { response = await fetch(url, { cache: "no-store" }); }
      catch { throw new Error(`Rack runtime asset could not be fetched: ${entry.path}`); }
      if (!response.ok) throw new Error(`Rack runtime asset request failed (${response.status}): ${entry.path}`);
      const bytes = await response.arrayBuffer();
      if (bytes.byteLength !== entry.size_bytes) throw new Error(`Rack runtime asset size mismatch: ${entry.path}`);
      const digest = await sha256(bytes);
      if (digest !== entry.sha256) throw new Error(`Rack runtime SHA-256 mismatch: ${entry.path}`);
      verified.set(entry.path, { bytes, url });
    }
    return verified;
  }

  async start(patch) {
    if (this.started) return;
    if (!this.ready && !(await this.inspect())) throw new Error("Rack DSP handoff is not ready.");
    if (!globalThis.AudioContext || !globalThis.AudioWorkletNode || !globalThis.isSecureContext) throw new Error("Rack audio needs AudioWorklet, WebAssembly and a secure browser context.");
    this.publish("starting", "Opening a single 48 kHz AudioContext…");
    try {
      this.context = new AudioContext({ latencyHint: "interactive", sampleRate: 48000 });
      if (this.context.sampleRate !== 48000) throw new Error(`Rack v1 requires 48 kHz; browser opened ${this.context.sampleRate} Hz.`);
      await this.context.resume();
      if (this.context.state !== "running") throw new Error(`AudioContext did not start (state: ${this.context.state}).`);

      this.publish("starting", "Verifying handoff files and initializing the Rack Worklet…", { contextState: this.context.state });
      await this.verifyRuntimeAssets();
      const base = new URL(`./rack-runtime/builds/${BUILD_ID}/`, import.meta.url);
      const loaderUrl = versioned(new URL("goho_rack_008_loader.mjs", base), BUILD_ID);
      const controllerUrl = versioned(new URL("rack_controller.mjs", base), BUILD_ID);
      const [{ createGohoRack008Node }, { GohoRackController }] = await Promise.all([
        import(loaderUrl.href), import(controllerUrl.href),
      ]);
      this.node = await createGohoRack008Node(this.context);
      this.node.connect(this.context.destination);
      this.controller = new GohoRackController(this.node);
      this.started = true;
      await this.applyPatch(patch);
      this.publish("running", "Plaits → GOHO Custom → Stereo Master active.", { contextState: this.context.state });
    } catch (error) {
      await this.stop({ quiet: true });
      this.publish("error", error.message);
      throw error;
    }
  }

  applyPatch(patch) {
    if (!this.started || !this.controller) return Promise.resolve();
    this.latestPatch = patch;
    if (!this.applyPromise) {
      this.applyPromise = this.#pumpPatches().finally(() => { this.applyPromise = null; });
    }
    return this.applyPromise;
  }

  async #pumpPatches() {
    try {
      while (this.latestPatch && this.started && this.controller) {
        const current = this.latestPatch;
        this.latestPatch = null;
        const modelUrl = new URL("./rack-model.mjs", import.meta.url);
        modelUrl.searchParams.set("v", BUILD_ID);
        const bundle = await import(modelUrl.href).then((model) => model.compileRackRuntimeBundle(current));
        const result = await this.controller.applyPatch(bundle.patch, bundle.customDefinition);
        this.publish("running", `Rack patch active · revision ${result.revision}.`, { contextState: this.context?.state });
      }
    } catch (error) {
      this.latestPatch = null;
      this.publish("error", error.message, { contextState: this.context?.state });
      throw error;
    }
  }

  async stop({ quiet = false } = {}) {
    this.latestPatch = null;
    if (this.controller?.pending instanceof Map) {
      for (const pending of this.controller.pending.values()) pending.reject(new Error("Rack audio stopped."));
      this.controller.pending.clear();
    }
    try { this.node?.disconnect(); } catch {}
    const context = this.context;
    this.started = false;
    this.controller = null;
    this.node = null;
    this.context = null;
    if (context && context.state !== "closed") {
      try { await context.close(); } catch {}
    }
    if (!quiet) this.publish(this.ready ? "ready" : "unavailable", "Rack audio stopped.", { contextState: "closed" });
  }
}
