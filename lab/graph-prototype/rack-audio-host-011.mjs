import { compileRack011Bundle } from "./rack-runtime-011-bridge.mjs";

const BUILD_ID = "20261121-cv-marbles-r02";
const SOURCE_HEAD = "37fbede4d7bdb8fe359b218b0bd04086949cb198";
const MANIFEST_SHA256 = "604ba45059f3b514cdb9b83c4f8055a8637a67154b828d47f7a236c090be7684";
const REQUIRED_ASSETS = [
  "tools/rack_008/web/patch_adapter.mjs",
  "tools/rack_011/web/goho_rack_011.mjs",
  "tools/rack_011/web/goho_rack_011.wasm",
  "tools/rack_011/web/goho_rack_011_worklet_processor_v3.mjs",
  "tools/rack_011/web/patch_adapter_v2.mjs",
  "tools/rack_011/web/patch_adapter_v3.mjs",
  "tools/rack_011/web/rack_controller_v3.mjs",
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

export class GohoRackAudioHost011 {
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
    this.manifestUrl = new URL(`./rack-runtime-011/builds/${BUILD_ID}/MANIFEST.json`, import.meta.url);
  }

  publish(state, details, extra = {}) {
    this.onStatus({ state, details, ready: this.ready, started: this.started, ...extra });
  }

  async inspect() {
    try {
      const response = await fetch(versioned(this.manifestUrl), { cache: "no-store" });
      if (!response.ok) throw new Error(`RACK-011 manifest request failed (${response.status}).`);
      const bytes = await response.arrayBuffer();
      if (await sha256(bytes) !== MANIFEST_SHA256) throw new Error("RACK-011 manifest SHA-256 mismatch.");
      const manifest = JSON.parse(new TextDecoder().decode(bytes));
      if (manifest?.handoff !== "GOHO Rack 011" || manifest?.status !== "EXPERIMENTAL"
        || manifest?.build_id !== BUILD_ID || manifest?.source_head !== SOURCE_HEAD
        || manifest?.abi !== "GOHO Rack C ABI v2" || manifest?.patch_schema !== "goho.rack-patch.v3"
        || manifest?.sample_rate_hz !== 48000 || manifest?.real_chrome_audio_worklet !== "NOT_RUN") {
        throw new Error("RACK-011 manifest does not match the pinned experimental handoff.");
      }
      if (!Array.isArray(manifest.files) || manifest.files.length !== REQUIRED_ASSETS.length) throw new Error("RACK-011 manifest file inventory is incomplete.");
      const files = new Map(manifest.files.map((entry) => [entry.path, entry]));
      for (const path of REQUIRED_ASSETS) {
        const entry = files.get(path);
        if (!entry || !Number.isInteger(entry.size_bytes) || !/^[a-f0-9]{64}$/.test(entry.sha256)) {
          throw new Error(`RACK-011 manifest omits a required runtime asset: ${path}`);
        }
      }
      this.manifest = { ...manifest, filesByPath: files };
      this.ready = true;
      this.publish("ready", `Verified GOHO Rack 011 · ${BUILD_ID} · ${MANIFEST_SHA256.slice(0, 12)} · experimental`);
      return true;
    } catch (error) {
      this.ready = false;
      this.publish("unavailable", error.message);
      return false;
    }
  }

  async verifyRuntimeAssets() {
    if (!this.manifest && !(await this.inspect())) throw new Error("Verified GOHO Rack 011 handoff is unavailable.");
    for (const path of REQUIRED_ASSETS) {
      const entry = this.manifest.filesByPath.get(path);
      const url = versioned(new URL(path, this.manifestUrl));
      let response;
      try { response = await fetch(url, { cache: "no-store" }); }
      catch { throw new Error(`RACK-011 runtime asset could not be fetched: ${path}`); }
      if (!response.ok) throw new Error(`RACK-011 runtime asset request failed (${response.status}): ${path}`);
      const bytes = await response.arrayBuffer();
      if (bytes.byteLength !== entry.size_bytes) throw new Error(`RACK-011 runtime asset size mismatch: ${path}`);
      if (await sha256(bytes) !== entry.sha256) throw new Error(`RACK-011 runtime asset SHA-256 mismatch: ${path}`);
    }
    return true;
  }

  async start(browserPatch) {
    if (this.started) return;
    if (!this.ready && !(await this.inspect())) throw new Error("RACK-011 handoff is not ready.");
    const bundle = compileRack011Bundle(browserPatch);
    if (!globalThis.AudioContext || !globalThis.AudioWorkletNode || !globalThis.isSecureContext) {
      throw new Error("Rack audio needs AudioWorklet, WebAssembly and a secure browser context.");
    }
    this.publish("starting", "Opening one 48 kHz AudioContext · RACK-011…");
    try {
      this.context = new AudioContext({ latencyHint: "interactive", sampleRate: 48000 });
      if (this.context.sampleRate !== 48000) throw new Error(`RACK-011 requires 48 kHz; browser opened ${this.context.sampleRate} Hz.`);
      await this.context.resume();
      if (this.context.state !== "running") throw new Error(`AudioContext did not start (state: ${this.context.state}).`);

      this.publish("starting", "Verifying RACK-011 runtime files and initializing AudioWorklet…", { contextState: this.context.state });
      await this.verifyRuntimeAssets();
      const cloneCompatUrl = new URL("./structured-clone-compat.mjs", import.meta.url);
      cloneCompatUrl.searchParams.set("v", "goho-rack-worklet-clone-compat-r01");
      await this.context.audioWorklet.addModule(cloneCompatUrl.href);
      const base = new URL(`./rack-runtime-011/builds/${BUILD_ID}/tools/rack_011/web/`, import.meta.url);
      const controllerUrl = versioned(new URL("rack_controller_v3.mjs", base));
      const wasmUrl = versioned(new URL("goho_rack_011.wasm", base));
      const workletUrl = versioned(new URL("goho_rack_011_worklet_processor_v3.mjs", base));
      const { createGohoRack011Node, GohoRack011Controller } = await import(controllerUrl.href);
      this.controller = await createGohoRack011Node(this.context, { wasmUrl, workletUrl });
      if (!(this.controller instanceof GohoRack011Controller) || typeof this.controller.applyPatch !== "function"
        || !this.controller.node || typeof this.controller.node.connect !== "function") {
        throw new Error("RACK-011 node factory returned an invalid controller.");
      }
      this.node = this.controller.node;
      this.node.connect(this.context.destination);
      this.controller.onError = (error) => this.publish("error", error.message, { contextState: this.context?.state });
      this.started = true;
      await withTimeout(this.controller.ready, 15000, "RACK-011 AudioWorklet initialization timed out.");
      const revision = await this.controller.applyPatch(bundle);
      this.publish("running", `RACK-011 audio active · revision ${revision}.`, { contextState: this.context.state });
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
        const bundle = compileRack011Bundle(current);
        const revision = await this.controller.applyPatch(bundle);
        this.publish("running", `RACK-011 Patch active · revision ${revision}.`, { contextState: this.context?.state });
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
    if (!quiet) this.publish(this.ready ? "ready" : "unavailable", "RACK-011 audio stopped.", { contextState: "closed" });
  }
}
