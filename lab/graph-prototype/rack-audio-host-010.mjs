import { compileRack010Bundle } from "./rack-runtime-010-bridge.mjs";

const BUILD_ID = "20261119-cc22af3-r02";
const ZIP_SHA256 = "d142ffd53d095b2f2035921d2fc55d0ad95b57ad4a52c4785f4558c368e51c8a";
const MANIFEST_SHA256 = "040e845b72ebf1fbb6bb86c11b3218eb69543ef74bb1f15429c85e7309fa9f9e";
const REQUIRED_ASSETS = [
  "tools/rack_008/web/patch_adapter.mjs",
  "tools/rack_010/web/goho_rack_010.mjs",
  "tools/rack_010/web/goho_rack_010.wasm",
  "tools/rack_010/web/goho_rack_010_worklet_processor.mjs",
  "tools/rack_010/web/patch_adapter_v2.mjs",
  "tools/rack_010/web/rack_controller_v2.mjs",
];

async function sha256(bytes) {
  if (!globalThis.crypto?.subtle?.digest) throw new Error("Web Crypto SHA-256 is unavailable.");
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return [...digest].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function withTimeout(promise, milliseconds, message) {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(message)), milliseconds); }),
  ]).finally(() => clearTimeout(timer));
}

function versioned(url) {
  const result = new URL(url);
  result.searchParams.set("v", BUILD_ID);
  return result;
}

export class GohoRackAudioHost010 {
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
    this.manifestUrl = new URL(`./rack-runtime-010/builds/${BUILD_ID}/MANIFEST.json`, import.meta.url);
  }

  publish(state, details, extra = {}) {
    this.onStatus({ state, details, ready: this.ready, started: this.started, ...extra });
  }

  async inspect() {
    try {
      const response = await fetch(versioned(this.manifestUrl), { cache: "no-store" });
      if (!response.ok) throw new Error(`RACK-010 manifest request failed (${response.status}).`);
      const bytes = await response.arrayBuffer();
      if (await sha256(bytes) !== MANIFEST_SHA256) throw new Error("RACK-010 manifest SHA-256 mismatch.");
      const manifest = JSON.parse(new TextDecoder().decode(bytes));
      if (manifest?.handoff !== "GOHO Rack 010" || manifest?.status !== "EXPERIMENTAL"
        || manifest?.build_id !== BUILD_ID || manifest?.source_head !== "cc22af34662eb8558d10101cfdec3cebbb1add18"
        || manifest?.abi !== "GOHO Rack C ABI v1" || manifest?.patch_schema !== "goho.rack-patch.v2"
        || manifest?.sample_rate_hz !== 48000 || manifest?.real_chrome_audio_worklet !== "NOT_RUN") {
        throw new Error("RACK-010 manifest does not match the pinned experimental handoff.");
      }
      if (!Array.isArray(manifest.files) || manifest.files.length !== 31) throw new Error("RACK-010 manifest file inventory is incomplete.");
      const files = new Map(manifest.files.map((entry) => [entry.path, entry]));
      for (const path of REQUIRED_ASSETS) {
        const entry = files.get(path);
        if (!entry || !Number.isInteger(entry.size_bytes) || !/^[a-f0-9]{64}$/.test(entry.sha256)) {
          throw new Error(`RACK-010 manifest omits a required runtime asset: ${path}`);
        }
      }
      this.manifest = { ...manifest, filesByPath: files };
      this.ready = true;
      this.publish("ready", `Verified GOHO Rack 010 · ${BUILD_ID} · ${ZIP_SHA256.slice(0, 12)} · experimental`);
      return true;
    } catch (error) {
      this.ready = false;
      this.publish("unavailable", error.message);
      return false;
    }
  }

  async verifyRuntimeAssets() {
    if (!this.manifest && !(await this.inspect())) throw new Error("Verified GOHO Rack 010 handoff is unavailable.");
    for (const path of REQUIRED_ASSETS) {
      const entry = this.manifest.filesByPath.get(path);
      const url = versioned(new URL(path, this.manifestUrl));
      let response;
      try { response = await fetch(url, { cache: "no-store" }); }
      catch { throw new Error(`RACK-010 runtime asset could not be fetched: ${path}`); }
      if (!response.ok) throw new Error(`RACK-010 runtime asset request failed (${response.status}): ${path}`);
      const bytes = await response.arrayBuffer();
      if (bytes.byteLength !== entry.size_bytes) throw new Error(`RACK-010 runtime asset size mismatch: ${path}`);
      if (await sha256(bytes) !== entry.sha256) throw new Error(`RACK-010 runtime asset SHA-256 mismatch: ${path}`);
    }
    return true;
  }

  async start(browserPatch) {
    if (this.started) return;
    if (!this.ready && !(await this.inspect())) throw new Error("RACK-010 handoff is not ready.");
    const bundle = compileRack010Bundle(browserPatch);
    if (!globalThis.AudioContext || !globalThis.AudioWorkletNode || !globalThis.isSecureContext) {
      throw new Error("Rack audio needs AudioWorklet, WebAssembly and a secure browser context.");
    }
    this.publish("starting", "Opening one 48 kHz AudioContext · RACK-010…");
    try {
      this.context = new AudioContext({ latencyHint: "interactive", sampleRate: 48000 });
      if (this.context.sampleRate !== 48000) throw new Error(`RACK-010 requires 48 kHz; browser opened ${this.context.sampleRate} Hz.`);
      await this.context.resume();
      if (this.context.state !== "running") throw new Error(`AudioContext did not start (state: ${this.context.state}).`);

      this.publish("starting", "Verifying RACK-010 runtime files and initializing AudioWorklet…", { contextState: this.context.state });
      await this.verifyRuntimeAssets();
      const base = new URL(`./rack-runtime-010/builds/${BUILD_ID}/tools/rack_010/web/`, import.meta.url);
      const controllerUrl = versioned(new URL("rack_controller_v2.mjs", base));
      const wasmUrl = versioned(new URL("goho_rack_010.wasm", base));
      const workletUrl = versioned(new URL("goho_rack_010_worklet_processor.mjs", base));
      const { createGohoRack010Node, GohoRack010Controller } = await import(controllerUrl.href);
      this.controller = await createGohoRack010Node(this.context, { wasmUrl, workletUrl });
      if (!(this.controller instanceof GohoRack010Controller) || typeof this.controller.applyPatch !== "function"
        || !this.controller.node || typeof this.controller.node.connect !== "function") {
        throw new Error("RACK-010 node factory returned an invalid controller.");
      }
      this.node = this.controller.node;
      this.node.connect(this.context.destination);
      this.controller.onError = (error) => this.publish("error", error.message, { contextState: this.context?.state });
      this.started = true;
      await withTimeout(this.controller.ready, 15000, "RACK-010 AudioWorklet initialization timed out.");
      const revision = await this.controller.applyPatch(bundle);
      this.publish("running", `RACK-010 audio active · revision ${revision}.`, { contextState: this.context.state });
    } catch (error) {
      await this.stop({ quiet: true });
      this.publish("error", error.message);
      throw error;
    }
  }

  applyPatch(browserPatch) {
    if (!this.started || !this.controller) return Promise.resolve();
    this.latestPatch = browserPatch;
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
        const bundle = compileRack010Bundle(current);
        const revision = await this.controller.applyPatch(bundle);
        this.publish("running", `RACK-010 Patch active · revision ${revision}.`, { contextState: this.context?.state });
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
    try { this.controller?.dispose(); } catch {}
    try { this.node?.disconnect(); } catch {}
    const context = this.context;
    this.started = false;
    this.controller = null;
    this.node = null;
    this.context = null;
    if (context && context.state !== "closed") {
      try { await context.close(); } catch {}
    }
    if (!quiet) this.publish(this.ready ? "ready" : "unavailable", "RACK-010 audio stopped.", { contextState: "closed" });
  }
}
