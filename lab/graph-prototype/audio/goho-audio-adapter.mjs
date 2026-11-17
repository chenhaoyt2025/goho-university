const ABI_VERSION = 1;
const MESSAGE_TIMEOUT_MS = 5000;
const INITIALIZE_TIMEOUT_MS = 15000;

function workletError(message, defaults = {}) {
  const error = new Error(message?.message || "GOHO AudioWorklet request failed.");
  error.requestId = message?.requestId ?? defaults.requestId ?? null;
  error.requestType = message?.requestType || defaults.requestType || null;
  error.phase = message?.phase || defaults.phase || null;
  error.code = message?.code || defaults.code || null;
  error.status = Number.isFinite(message?.status) ? message.status : defaults.status ?? null;
  error.retryable = message?.retryable === true || defaults.retryable === true;
  error.remoteStack = typeof message?.stack === "string" ? message.stack : null;
  if (error.remoteStack) error.stack = `${error.message}\nAudioWorklet stack:\n${error.remoteStack}`;
  return error;
}

function requestPhase(type) {
  if (type === "apply-graph") return "waiting-for-block-edge";
  if (type === "set-parameter") return "waiting-for-block-edge";
  return type;
}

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
  let keepAliveGain = null;
  let outputConnected = false;
  let nextRequestId = 1;
  let disposed = false;
  let disposePromise = null;
  const pending = new Map();
  const pendingParameters = new Map();
  let latestPatch = null;
  let graphPumpRunning = false;
  let graphPumpPromise = Promise.resolve();
  const revision = new URL(import.meta.url).searchParams.get("v") || "goho-web-online-004";

  function emitError(error, state = "error") {
    onMetrics({
      state,
      message: error.message,
      requestId: error.requestId ?? null,
      requestType: error.requestType ?? null,
      phase: error.phase ?? null,
      code: error.code ?? null,
      status: error.status ?? null,
      retryable: error.retryable ?? false,
      stack: error.stack || null,
      remoteWorkletStack: error.remoteStack || null
    });
  }

  function finishRequest(message) {
    if (message?.type === "metrics") {
      onMetrics(message);
      return;
    }
    const request = pending.get(message?.requestId);
    if (!request) {
      if (message?.type === "error") emitError(workletError(message));
      return;
    }
    pending.delete(message.requestId);
    if (message.type === "error" || ("status" in message && message.status !== 0)) {
      const error = workletError(message, request);
      emitError(error);
      request.reject(error);
    } else request.resolve(message);
  }

  function request(type, values = {}, timeoutMs = MESSAGE_TIMEOUT_MS, allowDisposed = false) {
    if ((!allowDisposed && disposed) || !node) {
      return Promise.reject(workletError(null, { requestType: type, phase: "dispatch", code: "GOHO_WORKLET_NOT_ACTIVE" }));
    }
    const requestId = nextRequestId++;
    const phase = requestPhase(type);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(requestId);
        const error = workletError({
          message: `GOHO AudioWorklet ${type} request timed out during ${phase}.`,
          requestId,
          requestType: type,
          phase,
          code: "GOHO_WORKLET_REQUEST_TIMEOUT"
        });
        emitError(error);
        reject(error);
      }, timeoutMs);
      pending.set(requestId, {
        type,
        requestType: type,
        phase,
        resolve: (value) => { clearTimeout(timer); resolve(value); },
        reject: (error) => { clearTimeout(timer); reject(error); }
      });
      try {
        node.port.postMessage({ type, requestId, ...values });
      } catch (cause) {
        pending.delete(requestId);
        clearTimeout(timer);
        const error = workletError({
          message: cause?.message || String(cause), requestId, requestType: type,
          phase: "post-message", code: "GOHO_PORT_POST_FAILED", stack: cause?.stack
        });
        emitError(error);
        reject(error);
      }
    });
  }

  function rejectAllPending(error) {
    for (const request of pending.values()) request.reject(error);
    pending.clear();
  }

  function rejectParameterWaiters(error) {
    for (const entry of pendingParameters.values()) {
      for (const waiter of entry.waiters.splice(0)) waiter.reject(error);
      entry.dirty = false;
    }
    pendingParameters.clear();
  }

  function failFromProcessorError(event) {
    if (disposed) return;
    const error = workletError({
      message: event?.message || "The browser reported an AudioWorklet processor error.",
      requestType: "processor",
      phase: "processorerror",
      code: "GOHO_PROCESSOR_EVENT_ERROR",
      stack: event?.error?.stack || null
    });
    emitError(error);
    rejectAllPending(error);
  }

  async function requestWithBusyRetry(type, values) {
    let lastError;
    for (let attempt = 0; attempt < 8; attempt += 1) {
      try { return await request(type, values); }
      catch (error) {
        lastError = error;
        if (!(error.status === -4 || error.code === -4 || error.code === "GOHO_DSP_BUSY" || error.retryable) || disposed) throw error;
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
        reject(workletError({
          message: "GOHO WASM did not initialize in the AudioWorklet.",
          requestId: 0,
          requestType: "initialize",
          phase: "initialize-timeout",
          code: "GOHO_WASM_INITIALIZE_TIMEOUT"
        }));
      }, INITIALIZE_TIMEOUT_MS);
      function onReady(event) {
        const message = event.data;
        if (message?.requestId !== 0 || !["error", "ready"].includes(message?.type)) return;
        cleanup();
        if (message.type === "error") {
          const error = workletError(message, { requestId: 0, requestType: "initialize", phase: "initialize" });
          emitError(error);
          reject(error);
        } else if (message.abiVersion !== ABI_VERSION) {
          reject(workletError({ message: `Unsupported GOHO DSP ABI ${message.abiVersion}; expected ${ABI_VERSION}.`, requestId: 0, requestType: "initialize", phase: "verify-ready", code: "GOHO_ABI_MISMATCH" }));
        } else if (buildCommit && message.buildCommit !== buildCommit) {
          reject(workletError({ message: `GOHO AudioWorklet loaded a different build (${message.buildCommit || "unversioned"}; expected ${buildCommit}).`, requestId: 0, requestType: "initialize", phase: "verify-build", code: "GOHO_BUILD_MISMATCH" }));
        } else resolve(message);
      }
      node.port.addEventListener("message", onReady);
      const transferableWasm = wasmBytes.slice(0);
      try {
        node.port.postMessage({ type: "initialize", requestId: 0, wasmBytes: transferableWasm, buildCommit: buildCommit || null }, [transferableWasm]);
      } catch (cause) {
        cleanup();
        reject(workletError({ message: cause?.message || String(cause), requestId: 0, requestType: "initialize", phase: "post-message", code: "GOHO_PORT_POST_FAILED", stack: cause?.stack }));
      }
    });
  }

  function connectMutedKeepAlive() {
    if (typeof context.createGain === "function" && context.destination) {
      keepAliveGain = context.createGain();
      keepAliveGain.gain.value = 0;
      node.connect(keepAliveGain);
      keepAliveGain.connect(context.destination);
    } else if (context.destination) {
      node.connect(context.destination);
      outputConnected = true;
    }
  }

  function activateOutput() {
    if (disposed) throw new Error("GOHO AudioWorklet has already been disposed.");
    if (outputConnected) return;
    if (!context.destination) throw new Error("AudioContext destination is unavailable.");
    if (keepAliveGain) {
      keepAliveGain.disconnect();
      keepAliveGain = null;
    }
    node.connect(context.destination);
    outputConnected = true;
  }

  async function dispose() {
    if (disposePromise) return disposePromise;
    if (disposed) return;
    disposed = true;
    const cancelled = workletError({
      message: "GOHO AudioWorklet request cancelled during Stop / Dispose.",
      phase: "dispose",
      code: "GOHO_REQUEST_CANCELLED"
    });
    rejectAllPending(cancelled);
    rejectParameterWaiters(cancelled);
    latestPatch = null;
    disposePromise = (async () => {
      let disposeError = null;
      if (node) {
        try { await request("dispose", {}, 1500, true); }
        catch (error) { disposeError = error; emitError(error); }
        try { node.port.removeEventListener("message", node.gohoMessageListener); } catch { /* Best-effort listener cleanup. */ }
        try { node.disconnect(); } catch { /* Node may already be disconnected. */ }
      }
      if (keepAliveGain) {
        try { keepAliveGain.disconnect(); } catch { /* Gain may already be disconnected. */ }
        keepAliveGain = null;
      }
      if (disposeError) throw disposeError;
    })();
    return disposePromise;
  }

  try {
    const loaderUrl = new URL("./goho_web_dsp_worklet_loader.mjs", import.meta.url);
    if (buildCommit) loaderUrl.searchParams.set("v", buildCommit);
    loaderUrl.searchParams.set("rev", revision);
    const { createGohoWebDspNode } = await import(loaderUrl.href);
    if (typeof createGohoWebDspNode !== "function") throw new Error("GOHO AudioWorklet loader export is unavailable.");
    node = await createGohoWebDspNode(context, { onMessage: finishRequest });
    if (typeof node.addEventListener === "function") node.addEventListener("processorerror", failFromProcessorError);
    connectMutedKeepAlive();
    await initializeWorklet();
    const initialGraph = await requestWithBusyRetry("apply-graph", { json });
    onMetrics({ state: "starting", graphApplied: true, graphApplyStatus: initialGraph.status, graphApplyPhase: "block-edge", initialGraph: true });

    const pumpGraphUpdates = async () => {
      if (graphPumpRunning || disposed) return;
      graphPumpRunning = true;
      try {
        while (latestPatch && !disposed) {
          const next = latestPatch;
          latestPatch = null;
          try {
            const result = await requestWithBusyRetry("apply-graph", { json: JSON.stringify(next) });
            onMetrics({ state: "running", graphApplied: true, graphApplyStatus: result.status, graphApplyPhase: result.phase || "block-edge", requestId: result.requestId, requestType: "apply-graph" });
          } catch (error) {
            if (!disposed) {
              onMetrics({
                state: "incompatible",
                message: error.message,
                requestId: error.requestId,
                requestType: error.requestType,
                phase: error.phase,
                code: error.code,
                status: error.status,
                stack: error.stack,
                remoteWorkletStack: error.remoteStack,
                reason: `Graph update was rejected; the previous valid graph remains active. ${error.message}`,
                previousGraphActive: true
              });
            }
          }
        }
      } finally {
        graphPumpRunning = false;
        if (latestPatch && !disposed) void pumpGraphUpdates();
      }
    };

    return {
      node,
      activateOutput,
      updatePatch(nextPatch) {
        if (!nextPatch || nextPatch.schema_version !== 1 || nextPatch.sample_rate_hz !== 48000) {
          onMetrics({
            state: "incompatible",
            reason: "Patch update is not GOHO DSP Graph Config v1; the previous valid graph remains active.",
            previousGraphActive: true
          });
          return Promise.resolve();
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
      dispose
    };
  } catch (error) {
    try { await dispose(); } catch { /* Preserve the startup failure. */ }
    throw error;
  }
}
