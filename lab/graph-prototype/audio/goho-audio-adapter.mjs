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
  error.graphAccepted = message?.graphAccepted === true || defaults.graphAccepted === true;
  error.lastGraphApplyError = message?.lastGraphApplyError || defaults.lastGraphApplyError || null;
  error.remoteStack = typeof message?.stack === "string" ? message.stack : null;
  if (error.remoteStack) error.stack = `${error.message}\nAudioWorklet stack:\n${error.remoteStack}`;
  return error;
}

function requestPhase(type) {
  if (type === "apply-graph") return "waiting-for-block-edge";
  if (type === "set-parameter") return "waiting-for-block-edge";
  if (type === "capture-pcm") return "waiting-for-audio-blocks";
  return type;
}

export async function createGohoAudioRuntime(context, { manifest, wasmBytes, wasmUrl, buildCommit, patch, onMetrics = () => {}, onDiagnostic = () => {}, messageTimeoutMs = MESSAGE_TIMEOUT_MS } = {}) {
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
  const expiredGraphRequests = new Map();
  const pendingParameters = new Map();
  let latestPatch = null;
  let graphPumpRunning = false;
  let graphPumpPromise = Promise.resolve();
  const revision = new URL(import.meta.url).searchParams.get("v") || "goho-web-online-006";

  function emitDiagnostic(eventName, details = {}) {
    try {
      onDiagnostic({
        eventName,
        at: new Date().toISOString(),
        requestId: null,
        requestType: null,
        result: "observed",
        ...details
      });
    } catch { /* Diagnostic consumers must not break audio control. */ }
  }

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
      ...(error.requestType === "apply-graph" ? {
        graphAccepted: error.graphAccepted ?? false,
        graphApplyOutcome: error.graphAccepted ? "unknown" : "rejected",
        graphApplyRequestId: error.requestId ?? null,
        pendingGraphRequestId: error.code === "GOHO_WORKLET_REQUEST_TIMEOUT" && error.graphAccepted ? error.requestId ?? null : null,
        lastGraphApplyError: error.lastGraphApplyError ?? null
      } : {}),
      stack: error.stack || null,
      remoteWorkletStack: error.remoteStack || null
    });
    emitDiagnostic("audio-request-error", {
      requestId: error.requestId,
      requestType: error.requestType,
      phase: error.phase,
      result: "error",
      code: error.code,
      status: error.status,
      message: error.message,
      stack: error.stack,
      remoteWorkletStack: error.remoteStack
    });
  }

  function finishRequest(message) {
    if (message?.type === "diagnostic-event") {
      const eventName = message.eventName || "worklet-diagnostic";
      emitDiagnostic(eventName, { ...message, at: new Date().toISOString() });
      if (eventName === "graph-request-accepted" || eventName === "graph-pending") {
        const request = pending.get(message.requestId);
        if (request?.type === "apply-graph") request.accepted = true;
        onMetrics({
          graphRequestAccepted: true,
          graphUpdatePending: true,
          graphApplyOutcome: "pending",
          graphApplyRequestId: message.requestId,
          pendingGraphRequestId: message.pendingGraphRequestId,
          graphGeneration: message.graphGeneration,
          renderBlockCount: message.renderBlockCount
        });
      }
      return;
    }
    if (message?.type === "metrics") {
      onMetrics(message);
      return;
    }
    const request = pending.get(message?.requestId);
    if (!request) {
      const expiredGraphRequest = message?.type === "graph-applied" ? expiredGraphRequests.get(message.requestId) : null;
      if (expiredGraphRequest) {
        expiredGraphRequests.delete(message.requestId);
        const lateAckValid = expiredGraphRequest.accepted === true
          && message.requestType === "apply-graph" && message.phase === "block-edge"
          && message.activated === true && message.requestId === expiredGraphRequest.requestId
          && message.sampleRate === 48000 && message.activationEvidence === "wasm-process-returned-0-at-48000hz"
          && message.pendingGraphRequestId === null && message.lastAppliedGraphRequestId === message.requestId
          && Number.isSafeInteger(message.graphGeneration) && message.graphGeneration > 0
          && Number.isSafeInteger(message.renderBlockCount) && message.renderBlockCount > 0
          && Number.isSafeInteger(message.successfulProcessBlockCount) && message.successfulProcessBlockCount > 0
          && Number.isSafeInteger(message.lastRenderFrames) && message.lastRenderFrames > 0;
        if (lateAckValid) {
          emitDiagnostic("late-graph-apply-ack-received", {
            requestId: message.requestId,
            requestType: "apply-graph",
            phase: message.phase,
            result: "ok",
            code: null,
            status: message.status,
            graphGeneration: message.graphGeneration,
            renderBlockCount: message.renderBlockCount,
            successfulProcessBlockCount: message.successfulProcessBlockCount,
            lastRenderFrames: message.lastRenderFrames,
            lastAppliedGraphRequestId: message.lastAppliedGraphRequestId
          });
          onMetrics({
            state: "running",
            graphApplied: true,
            graphRequestAccepted: true,
            graphUpdatePending: false,
            graphApplyOutcome: "activated",
            graphApplyRequestId: message.requestId,
            graphApplyStatus: message.status,
            graphApplyPhase: message.phase,
            graphActivationEvidence: message.activationEvidence,
            activated: true,
            graphGeneration: message.graphGeneration,
            renderBlockCount: message.renderBlockCount,
            successfulProcessBlockCount: message.successfulProcessBlockCount,
            lastRenderFrames: message.lastRenderFrames,
            pendingGraphRequestId: null,
            lastAppliedGraphRequestId: message.lastAppliedGraphRequestId,
            lastGraphApplyError: null,
            wasmMemoryBytes: message.wasmMemoryBytes,
            audioMetricsAvailable: message.audioMetricsAvailable === true
          });
        } else {
          emitDiagnostic("late-graph-apply-ack-invalid", {
            requestId: message.requestId,
            requestType: "apply-graph",
            phase: "verify-late-ack",
            result: "error",
            code: "GOHO_INVALID_ACTIVATION_ACK"
          });
        }
        return;
      }
      if (message?.type === "error") emitError(workletError(message));
      else if (["graph-applied", "parameter-set"].includes(message?.type)) {
        emitDiagnostic("orphaned-worklet-response", {
          requestId: message.requestId,
          requestType: message.requestType || message.type,
          phase: message.phase || "response",
          result: "ignored",
          code: "GOHO_ORPHANED_RESPONSE"
        });
      }
      return;
    }
    if (message.type === "error" || ("status" in message && message.status !== 0)) {
      pending.delete(message.requestId);
      const error = workletError(message, request);
      error.graphAccepted = request.accepted === true;
      const transientBusy = error.retryable || error.status === -4 || error.code === "GOHO_DSP_BUSY";
      error.transientBusy = transientBusy;
      if (!transientBusy) emitError(error);
      request.reject(error);
      return;
    }
    if (request.type === "apply-graph" || request.type === "set-parameter") {
      const expectedType = request.type === "apply-graph" ? "graph-applied" : "parameter-set";
      const validActivation = message.type === expectedType && message.requestId === request.requestId
        && message.phase === "block-edge" && message.activated === true
        && Number.isSafeInteger(message.renderBlockCount) && message.renderBlockCount > 0
        && Number.isSafeInteger(message.successfulProcessBlockCount) && message.successfulProcessBlockCount > 0
        && Number.isSafeInteger(message.lastRenderFrames) && message.lastRenderFrames > 0
        && message.sampleRate === 48000
        && message.activationEvidence === "wasm-process-returned-0-at-48000hz";
      const graphIdentityValid = request.type !== "apply-graph"
        || (request.accepted === true && message.pendingGraphRequestId === null
          && message.lastAppliedGraphRequestId === request.requestId
          && Number.isSafeInteger(message.graphGeneration) && message.graphGeneration > 0);
      if (!validActivation || !graphIdentityValid) {
        pending.delete(message.requestId);
        const error = workletError({
          requestId: request.requestId,
          requestType: request.type,
          phase: "verify-block-edge-ack",
          code: "GOHO_INVALID_ACTIVATION_ACK",
          message: `GOHO ${request.type} response did not prove successful block-edge activation.`,
          status: null
        });
        error.graphAccepted = request.accepted === true;
        emitError(error);
        request.reject(error);
        return;
      }
    }
    pending.delete(message.requestId);
    emitDiagnostic(request.type === "apply-graph" ? "graph-apply-ack-received" : request.type === "set-parameter" ? "parameter-ack-received" : "worklet-request-ack-received", {
      requestId: request.requestId,
      requestType: request.type,
      phase: message.phase || request.phase,
      result: "ok",
      code: null,
      status: message.status ?? null,
      activated: message.activated ?? null,
      graphGeneration: message.graphGeneration ?? null,
      renderBlockCount: message.renderBlockCount ?? null,
      successfulProcessBlockCount: message.successfulProcessBlockCount ?? null,
      lastRenderFrames: message.lastRenderFrames ?? null,
      lastAppliedGraphRequestId: message.lastAppliedGraphRequestId ?? null
    });
    if (request.type === "apply-graph") {
      onMetrics({
        graphApplied: true,
        graphRequestAccepted: true,
        graphUpdatePending: false,
        graphApplyOutcome: "activated",
        graphApplyRequestId: request.requestId,
        graphApplyStatus: message.status,
        graphApplyPhase: message.phase,
        graphActivationEvidence: message.activationEvidence,
        activated: true,
        graphGeneration: message.graphGeneration,
        renderBlockCount: message.renderBlockCount,
        successfulProcessBlockCount: message.successfulProcessBlockCount,
        lastRenderFrames: message.lastRenderFrames,
        pendingGraphRequestId: null,
        lastAppliedGraphRequestId: message.lastAppliedGraphRequestId,
        lastGraphApplyError: null,
        wasmMemoryBytes: message.wasmMemoryBytes,
        audioMetricsAvailable: message.audioMetricsAvailable === true
      });
    } else if (request.type === "set-parameter") {
      onMetrics({
        state: "running",
        parameterApplied: true,
        parameterApplyPhase: message.phase,
        parameterApplyRequestId: request.requestId,
        lastAppliedParameterRequestId: request.requestId,
        graphGeneration: message.graphGeneration,
        renderBlockCount: message.renderBlockCount,
        successfulProcessBlockCount: message.successfulProcessBlockCount,
        lastRenderFrames: message.lastRenderFrames,
        pendingGraphRequestId: message.pendingGraphRequestId
      });
    }
    request.resolve(message);
  }

  function request(type, values = {}, timeoutMs = messageTimeoutMs, allowDisposed = false) {
    if ((!allowDisposed && disposed) || !node) {
      return Promise.reject(workletError(null, { requestType: type, phase: "dispatch", code: "GOHO_WORKLET_NOT_ACTIVE" }));
    }
    const requestId = nextRequestId++;
    const phase = requestPhase(type);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        const accepted = pending.get(requestId)?.accepted === true;
        if (type === "apply-graph" && accepted) {
          expiredGraphRequests.set(requestId, { requestId, accepted });
          while (expiredGraphRequests.size > 128) expiredGraphRequests.delete(expiredGraphRequests.keys().next().value);
        }
        pending.delete(requestId);
        const error = workletError({
          message: `GOHO AudioWorklet ${type} request timed out during ${phase}.`,
          requestId,
          requestType: type,
          phase,
          code: "GOHO_WORKLET_REQUEST_TIMEOUT",
          graphAccepted: accepted
        });
        error.graphAccepted = accepted;
        emitError(error);
        reject(error);
      }, timeoutMs ?? messageTimeoutMs);
      pending.set(requestId, {
        type,
        requestId,
        requestType: type,
        phase,
        accepted: false,
        resolve: (value) => { clearTimeout(timer); resolve(value); },
        reject: (error) => { clearTimeout(timer); reject(error); }
      });
      try {
        if (type === "apply-graph") emitDiagnostic("graph-apply-request-sent", { requestId, requestType: type, phase: "request", result: "sent" });
        else if (type === "set-parameter") emitDiagnostic("parameter-request-sent", { requestId, requestType: type, phase: "request", result: "sent" });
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
        emitDiagnostic("worklet-busy-retry", {
          requestId: error.requestId,
          requestType: type,
          phase: error.phase,
          result: "retrying",
          code: error.code,
          status: error.status,
          attempt: attempt + 1,
          maximumAttempts: 8
        });
        await new Promise((resolve) => setTimeout(resolve, 8));
      }
    }
    if (lastError?.transientBusy && !disposed) emitError(lastError);
    throw lastError || new Error(`${type} remained busy.`);
  }

  async function flushParameter(key, entry) {
    try {
      while (entry.dirty && !disposed) {
        const update = entry.latest;
        entry.dirty = false;
        const activation = await requestWithBusyRetry("set-parameter", update);
        if (!entry.dirty) {
          for (const waiter of entry.waiters.splice(0)) waiter.resolve(activation);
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
        } else {
          emitDiagnostic("wasm-ready-received", {
            requestId: 0,
            requestType: "initialize",
            phase: "verify-ready",
            result: "ok",
            abiVersion: message.abiVersion,
            buildCommit: message.buildCommit || null
          });
          resolve(message);
        }
      }
      node.port.addEventListener("message", onReady);
      const transferableWasm = wasmBytes.slice(0);
      try {
        emitDiagnostic("wasm-initialize-request-sent", {
          requestId: 0,
          requestType: "initialize",
          phase: "post-message",
          result: "sent",
          wasmBytes: transferableWasm.byteLength,
          buildCommit: buildCommit || null
        });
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
    expiredGraphRequests.clear();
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
    emitDiagnostic("audio-worklet-loader-import-started", { phase: "import-loader", url: loaderUrl.href });
    const { createGohoWebDspNode } = await import(loaderUrl.href);
    if (typeof createGohoWebDspNode !== "function") throw new Error("GOHO AudioWorklet loader export is unavailable.");
    emitDiagnostic("audio-worklet-loader-imported", { phase: "import-loader", result: "ok" });
    node = await createGohoWebDspNode(context, {
      onMessage: finishRequest,
      onDiagnostic: (event) => emitDiagnostic(event.eventName || "audio-worklet-loader", event)
    });
    if (typeof node.addEventListener === "function") node.addEventListener("processorerror", failFromProcessorError);
    connectMutedKeepAlive();
    await initializeWorklet();
    const initialGraph = await requestWithBusyRetry("apply-graph", { json });
    const initialGraphAck = {
      requestId: initialGraph.requestId,
      graphGeneration: initialGraph.graphGeneration,
      renderBlockCount: initialGraph.renderBlockCount,
      successfulProcessBlockCount: initialGraph.successfulProcessBlockCount,
      lastRenderFrames: initialGraph.lastRenderFrames,
      pendingGraphRequestId: initialGraph.pendingGraphRequestId,
      lastAppliedGraphRequestId: initialGraph.lastAppliedGraphRequestId,
      sampleRate: initialGraph.sampleRate,
      activationEvidence: initialGraph.activationEvidence,
      wasmMemoryBytes: initialGraph.wasmMemoryBytes,
      audioMetricsAvailable: initialGraph.audioMetricsAvailable
    };
    onMetrics({
      state: "starting",
      graphApplied: true,
      graphRequestAccepted: true,
      graphUpdatePending: false,
      graphApplyOutcome: "activated",
      graphApplyRequestId: initialGraph.requestId,
      graphApplyStatus: initialGraph.status,
      graphApplyPhase: initialGraph.phase,
      graphActivationEvidence: initialGraph.activationEvidence,
      graphGeneration: initialGraph.graphGeneration,
      renderBlockCount: initialGraph.renderBlockCount,
      successfulProcessBlockCount: initialGraph.successfulProcessBlockCount,
      lastRenderFrames: initialGraph.lastRenderFrames,
      pendingGraphRequestId: null,
      lastAppliedGraphRequestId: initialGraph.lastAppliedGraphRequestId,
      lastGraphApplyError: null,
      wasmMemoryBytes: initialGraph.wasmMemoryBytes,
      audioMetricsAvailable: initialGraph.audioMetricsAvailable,
      initialGraph: true
    });

    const pumpGraphUpdates = async () => {
      if (graphPumpRunning || disposed) return;
      graphPumpRunning = true;
      try {
        while (latestPatch && !disposed) {
          const next = latestPatch;
          latestPatch = null;
          try {
            const result = await requestWithBusyRetry("apply-graph", { json: JSON.stringify(next) });
            onMetrics({
              state: "running",
              graphApplied: true,
              graphRequestAccepted: true,
              graphUpdatePending: false,
              graphApplyOutcome: "activated",
              graphApplyRequestId: result.requestId,
              graphApplyStatus: result.status,
              graphApplyPhase: result.phase,
              graphActivationEvidence: result.activationEvidence,
              graphGeneration: result.graphGeneration,
              renderBlockCount: result.renderBlockCount,
              successfulProcessBlockCount: result.successfulProcessBlockCount,
              lastRenderFrames: result.lastRenderFrames,
              pendingGraphRequestId: null,
              lastAppliedGraphRequestId: result.lastAppliedGraphRequestId,
              lastGraphApplyError: null,
              wasmMemoryBytes: result.wasmMemoryBytes,
              audioMetricsAvailable: result.audioMetricsAvailable
            });
          } catch (error) {
            if (!disposed) {
              const unresolvedGraphRequest = [...expiredGraphRequests.values()].at(-1) || null;
              const graphOutcomeUnknown = error.graphAccepted === true || Boolean(unresolvedGraphRequest);
              onMetrics({
                state: "incompatible",
                message: error.message,
                requestId: error.requestId,
                requestType: error.requestType,
                phase: error.phase,
                code: error.code,
                status: error.status,
                graphAccepted: error.graphAccepted === true || Boolean(unresolvedGraphRequest),
                graphApplyOutcome: graphOutcomeUnknown ? "unknown" : "rejected",
                graphApplyRequestId: error.requestId ?? null,
                pendingGraphRequestId: unresolvedGraphRequest?.requestId ?? null,
                lastGraphApplyError: error.lastGraphApplyError ?? null,
                stack: error.stack,
                remoteWorkletStack: error.remoteStack,
                reason: graphOutcomeUnknown
                  ? `${unresolvedGraphRequest ? `Graph request ${unresolvedGraphRequest.requestId} remains pending; ` : "Graph was accepted but activation was not confirmed; "}current graph outcome is unknown. Stop and restart audio before continuing. ${error.message}`
                  : `Graph update was rejected; the previous valid graph remains active. ${error.message}`,
                previousGraphActive: !graphOutcomeUnknown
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
      initialGraphAck,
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
      async setParameter(nodeId, protocolParameterKey, value, { captureTransitionBlock = false } = {}) {
        if (typeof nodeId !== "string" || !/^[A-Za-z0-9._-]{1,23}$/.test(nodeId)
          || typeof protocolParameterKey !== "string" || !/^[a-z][a-z0-9_]{0,63}$/.test(protocolParameterKey)
          || !Number.isFinite(value)) {
          throw new Error("GOHO DSP ABI v1 parameter updates require a node ID, a short protocol key, and a finite value.");
        }
        const key = `${nodeId}\u0000${protocolParameterKey}`;
        let entry = pendingParameters.get(key);
        if (!entry) {
          entry = { latest: { nodeId, protocolParameterKey, value, captureTransitionBlock }, dirty: true, running: false, waiters: [] };
          pendingParameters.set(key, entry);
        } else {
          entry.latest = { nodeId, protocolParameterKey, value, captureTransitionBlock };
          entry.dirty = true;
        }
        const result = new Promise((resolve, reject) => entry.waiters.push({ resolve, reject }));
        if (!entry.running) {
          entry.running = true;
          queueMicrotask(() => void flushParameter(key, entry));
        }
        return result;
      },
      capturePcm(sampleCount = 8192) {
        if (!Number.isInteger(sampleCount) || sampleCount < 128 || sampleCount > 16384) {
          return Promise.reject(new RangeError("GOHO PCM capture sampleCount must be between 128 and 16384."));
        }
        return request("capture-pcm", { sampleCount });
      },
      dispose
    };
  } catch (error) {
    try { await dispose(); } catch { /* Preserve the startup failure. */ }
    throw error;
  }
}
