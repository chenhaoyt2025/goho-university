import { createGohoWebDspNode } from "./goho_web_dsp_worklet_loader.mjs";

const ABI_VERSION = 1;
const MESSAGE_TIMEOUT_MS = 5000;

export async function createGohoAudioRuntime(context, { manifest, wasmBytes, wasmUrl, patch, onMetrics = () => {} } = {}) {
  if (!(wasmBytes instanceof ArrayBuffer) || wasmBytes.byteLength === 0) throw new Error("GOHO WASM bytes are missing.");
  const runtimeWasmUrl = new URL("../../../docs/goho/interop/artifacts/goho_web_dsp.wasm", import.meta.url);
  if (runtimeWasmUrl.href !== new URL(wasmUrl).href) throw new Error("Verified WASM path does not match the worklet's adjacent WASM asset.");
  const json = JSON.stringify(patch);
  if (!patch || patch.schema_version !== 1 || patch.sample_rate_hz !== 48000) throw new Error("GOHO DSP needs a valid Graph Config v1 Patch.");

  let node;
  let nextRequestId = 1;
  let disposed = false;
  const pending = new Map();
  let latestPatch = null;
  let graphPumpRunning = false;
  let graphPumpPromise = Promise.resolve();

  function finishRequest(message) {
    if (message?.type === "metrics") {
      onMetrics(message);
      return;
    }
    const request = pending.get(message?.requestId);
    if (!request) {
      if (message?.type === "error") onMetrics({ state: "error", message: message.message || "GOHO AudioWorklet error." });
      return;
    }
    pending.delete(message.requestId);
    if (message.type === "error" || ("status" in message && message.status !== 0)) {
      const error = new Error(message.message || `${request.type} failed with ABI status ${message.status}.`);
      error.code = message.status;
      request.reject(error);
    } else request.resolve(message);
  }

  function request(type, values = {}, timeoutMs = MESSAGE_TIMEOUT_MS) {
    if (disposed || !node) return Promise.reject(new Error("GOHO AudioWorklet is not active."));
    const requestId = nextRequestId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(requestId);
        reject(new Error(`GOHO AudioWorklet ${type} request timed out.`));
      }, timeoutMs);
      pending.set(requestId, {
        type,
        resolve: (value) => { clearTimeout(timer); resolve(value); },
        reject: (error) => { clearTimeout(timer); reject(error); }
      });
      node.port.postMessage({ type, requestId, ...values });
    });
  }

  const ready = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("GOHO WASM did not initialize in the AudioWorklet.")), 15000);
    function onReady(event) {
      const message = event.data;
      if (message?.type === "error") {
        clearTimeout(timer);
        node.port.removeEventListener("message", onReady);
        reject(new Error(message.message || "GOHO WASM initialization failed."));
      } else if (message?.type === "ready") {
        clearTimeout(timer);
        node.port.removeEventListener("message", onReady);
        if (message.abiVersion !== ABI_VERSION) reject(new Error(`Unsupported GOHO DSP ABI ${message.abiVersion}; expected ${ABI_VERSION}.`));
        else resolve(message);
      }
    }
    node.port.addEventListener("message", onReady);
  });

  try {
    node = await createGohoWebDspNode(context, {
      onMessage: finishRequest
    });
    await ready;
    await requestWithBusyRetry("apply-graph", { json });
    async function requestWithBusyRetry(type, values) {
      let lastError;
      for (let attempt = 0; attempt < 8; attempt += 1) {
        try { return await request(type, values); }
        catch (error) {
          lastError = error;
          if (error.code !== -4 || disposed) throw error;
          await new Promise((resolve) => setTimeout(resolve, 8));
        }
      }
      throw lastError || new Error(`${type} remained busy.`);
    }
    const pumpGraphUpdates = async () => {
      if (graphPumpRunning || disposed) return;
      graphPumpRunning = true;
      try {
        while (latestPatch && !disposed) {
          const next = latestPatch;
          latestPatch = null;
          try { await requestWithBusyRetry("apply-graph", { json: JSON.stringify(next) }); }
          catch (error) {
            onMetrics({ state: "error", message: error.message });
          }
        }
      } finally {
        graphPumpRunning = false;
        if (latestPatch && !disposed) void pumpGraphUpdates();
      }
    };

    return {
      node,
      updatePatch(nextPatch) {
        if (!nextPatch || nextPatch.schema_version !== 1 || nextPatch.sample_rate_hz !== 48000) {
          onMetrics({ state: "error", message: "Patch update is not GOHO DSP Graph Config v1." });
          return;
        }
        latestPatch = nextPatch;
        graphPumpPromise = graphPumpPromise.then(pumpGraphUpdates);
        return graphPumpPromise;
      },
      async setParameter(nodeId, parameterId, value) {
        if (typeof nodeId !== "string" || typeof parameterId !== "string" || !Number.isFinite(value)) throw new Error("Invalid GOHO DSP parameter update.");
        return requestWithBusyRetry("set-parameter", { nodeId, parameterId, value });
      },
      async dispose() {
        if (disposed) return;
        await graphPumpPromise;
        while (graphPumpRunning) await new Promise((resolve) => setTimeout(resolve, 4));
        await request("dispose", {}, 1500);
        disposed = true;
        node.port.removeEventListener("message", finishRequest);
        node.disconnect();
      }
    };
  } catch (error) {
    if (node) {
      try { await request("dispose", {}, 1500); } catch { /* Worklet may not have initialized. */ }
      node.disconnect();
    }
    disposed = true;
    throw error;
  }
}
