const ABI_VERSION = 1;
const MESSAGE_TIMEOUT_MS = 5000;

export async function createGohoAudioRuntime(context, { manifest, wasmBytes, wasmUrl, buildCommit, patch, onMetrics = () => {} } = {}) {
  if (!(wasmBytes instanceof ArrayBuffer) || wasmBytes.byteLength === 0) throw new Error("GOHO WASM bytes are missing.");
  const runtimeWasmUrl = new URL("../../../docs/goho/interop/artifacts/goho_web_dsp.wasm", import.meta.url);
  const verifiedWasmUrl = new URL(wasmUrl);
  if (runtimeWasmUrl.origin !== verifiedWasmUrl.origin || runtimeWasmUrl.pathname !== verifiedWasmUrl.pathname) {
    throw new Error("Verified WASM path does not match the worklet's adjacent WASM asset.");
  }
  const json = JSON.stringify(patch);
  if (!patch || patch.schema_version !== 1 || patch.sample_rate_hz !== 48000) throw new Error("GOHO DSP needs a valid Graph Config v1 Patch.");

  let node;
  let nextRequestId = 1;
  let disposed = false;
  const pending = new Map();
  const pendingParameters = new Map();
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

  async function flushParameter(key, entry) {
    try {
      while (entry.dirty && !disposed) {
        const update = entry.latest;
        entry.dirty = false;
        await requestWithBusyRetry("set-parameter", update);
        if (!entry.dirty) {
          for (const waiter of entry.waiters.splice(0)) waiter.resolve();
        }
      }
    } catch (error) {
      for (const waiter of entry.waiters.splice(0)) waiter.reject(error);
      entry.dirty = false;
    } finally {
      entry.running = false;
      if (pendingParameters.get(key) === entry) pendingParameters.delete(key);
    }
  }

  function initializeWorklet() {
    return new Promise((resolve, reject) => {
      const cleanup = () => {
        clearTimeout(timer);
        node.port.removeEventListener("message", onReady);
      };
      const timer = setTimeout(() => {
        cleanup();
        reject(new Error("GOHO WASM did not initialize in the AudioWorklet."));
      }, 15000);
      function onReady(event) {
        const message = event.data;
        if (message?.type === "error") {
          cleanup();
          reject(new Error(message.message || "GOHO WASM initialization failed."));
        } else if (message?.type === "ready") {
          cleanup();
          if (message.abiVersion !== ABI_VERSION) reject(new Error(`Unsupported GOHO DSP ABI ${message.abiVersion}; expected ${ABI_VERSION}.`));
          else if (buildCommit && message.buildCommit !== buildCommit) reject(new Error(`GOHO AudioWorklet loaded a different build (${message.buildCommit || "unversioned"}; expected ${buildCommit}).`));
          else resolve(message);
        }
      }
      node.port.addEventListener("message", onReady);
      const transferableWasm = wasmBytes.slice(0);
      node.port.postMessage({ type: "initialize", wasmBytes: transferableWasm, buildCommit: buildCommit || null }, [transferableWasm]);
    });
  }

  try {
    const loaderUrl = new URL("./goho_web_dsp_worklet_loader.mjs", import.meta.url);
    if (buildCommit) loaderUrl.searchParams.set("v", buildCommit);
    const { createGohoWebDspNode } = await import(loaderUrl.href);
    if (typeof createGohoWebDspNode !== "function") throw new Error("GOHO AudioWorklet loader export is unavailable.");
    node = await createGohoWebDspNode(context, {
      onMessage: finishRequest
    });
    await initializeWorklet();
    await requestWithBusyRetry("apply-graph", { json });
    const pumpGraphUpdates = async () => {
      if (graphPumpRunning || disposed) return;
      graphPumpRunning = true;
      try {
        while (latestPatch && !disposed) {
          const next = latestPatch;
          latestPatch = null;
          try {
            const result = await requestWithBusyRetry("apply-graph", { json: JSON.stringify(next) });
            onMetrics({ state: "running", graphApplied: true, graphApplyStatus: result.status });
          }
          catch (error) {
            onMetrics({
              state: "incompatible",
              message: error.message,
              reason: `Graph update was rejected; the previous valid graph remains active. ${error.message}`,
              previousGraphActive: true
            });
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
          onMetrics({
            state: "incompatible",
            reason: "Patch update is not GOHO DSP Graph Config v1; the previous valid graph remains active.",
            previousGraphActive: true
          });
          return;
        }
        latestPatch = nextPatch;
        graphPumpPromise = graphPumpPromise.then(pumpGraphUpdates);
        return graphPumpPromise;
      },
      async setParameter(nodeId, protocolParameterKey, value) {
        if (typeof nodeId !== "string" || !/^[A-Za-z0-9._-]{1,23}$/.test(nodeId)
          || typeof protocolParameterKey !== "string" || !/^[a-z][a-z0-9_]{0,63}$/.test(protocolParameterKey)
          || !Number.isFinite(value)) {
          throw new Error("GOHO DSP ABI v1 parameter updates require a node ID, a short protocol key, and a finite value.");
        }
        const key = `${nodeId}\u0000${protocolParameterKey}`;
        let entry = pendingParameters.get(key);
        if (!entry) {
          entry = { latest: { nodeId, protocolParameterKey, value }, dirty: true, running: false, waiters: [] };
          pendingParameters.set(key, entry);
        } else {
          entry.latest = { nodeId, protocolParameterKey, value };
          entry.dirty = true;
        }
        const result = new Promise((resolve, reject) => entry.waiters.push({ resolve, reject }));
        if (!entry.running) {
          entry.running = true;
          queueMicrotask(() => void flushParameter(key, entry));
        }
        return result;
      },
      async dispose() {
        if (disposed) return;
        await graphPumpPromise;
        while (graphPumpRunning || pendingParameters.size) await new Promise((resolve) => setTimeout(resolve, 4));
        await request("dispose", {}, 1500);
        disposed = true;
        if (node.gohoMessageListener) node.port.removeEventListener("message", node.gohoMessageListener);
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
