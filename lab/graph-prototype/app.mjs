import {
  HARDWARE_SCHEMA,
  NODE_DEFINITIONS,
  MODULE_LIBRARY_STATUS,
  installModuleCatalog
} from "./module-catalog.mjs";
import {
  addNode,
  createDefaultDraft,
  createHardwareMapping,
  migrateDraft,
  moveNode,
  removeMapping,
  removeNode,
  setParameter,
  updateMapping,
  validateLocalDraft
} from "./graph-model.mjs";
import { createGohoDspGraphV1, createHardwareConfig, mapControlValue, validateHardwareDraft } from "./hardware-config.mjs";
import { createWebPatch, parseWebPatch, restoreDraftFromWebPatch } from "./web-patch.mjs";
import { GraphProtocolClient, WebUSBTransport } from "./webusb-client.mjs";
import { loadGohoModuleCatalog } from "./catalog-loader.mjs";

const appVersion = new URL(import.meta.url).searchParams.get("v") || "goho-web-online-006";
const audioHostUrl = new URL("./audio/audio-host.mjs", import.meta.url);
audioHostUrl.searchParams.set("v", appVersion);
const { AudioHandoffPendingError, GohoAudioHost, inspectAudioHandoff } = await import(audioHostUrl.href);

const STORAGE_KEY = "goho.online-modular.web-patch.v3";
const PREVIOUS_STORAGE_KEY = "goho.online-modular.web-patch.v2";
const LEGACY_STORAGE_KEY = "goho.modular-graph.prototype.draft.v1";
const $ = (selector, root = document) => root.querySelector(selector);
const graph = $("#graphCanvas");
let toastTimer;
let draft = loadDraft();
let selectedNodeId = "osc-main";
let selectedMappingParameter = null;
let lastLane = "chain_a";
let registry = null;
let transport = null;
let deviceClient = null;
let deviceIdentity = null;
let capabilities = null;
let activeDeviceConfig = null;
let pendingDeviceConfig = null;
let hardwareApplied = false;
let controlValues = new Map();
let controlPollTimer = null;
let mode = "software";
let audioHandoff = { ready: false, reason: "Checking GOHO DSP handoff…" };
let moduleCatalogStatus = { ready: false, reason: "Checking program-team module catalog…" };
let latestAudioStatus = { state: "stopped" };
const audioDiagnosticEvents = [];
const audioHost = new GohoAudioHost({
  onStatus: renderAudioStatus,
  onDiagnostic: (event) => recordAudioDiagnosticEvent(event.eventName || "audio-diagnostic", event.message || "", event)
});
const undoStack = [];
const redoStack = [];
let lastDraftSnapshot = JSON.stringify(draft);

function syncAudioGraph() {
  try {
    const graph = createGohoDspGraphV1(draft);
    if (!audioHost.started) {
      if (latestAudioStatus.state === "incompatible") renderAudioStatus({ state: "stopped", reason: "" });
      return;
    }
    void audioHost.updatePatch(graph)?.catch((error) => {
      renderAudioStatus({
        state: "incompatible",
        reason: `Graph update failed; the previous valid graph remains active. ${error.message}`,
        previousGraphActive: true
      });
    });
    renderAudioStatus({ state: "running", graphUpdatePending: true });
  }
  catch (error) {
    renderAudioStatus({
      state: "incompatible",
      reason: `This Patch is not supported by the running DSP; the previous valid graph remains active. ${error.message}`,
      previousGraphActive: audioHost.started
    });
  }
}

function loadDraft() {
  try {
    for (const key of [STORAGE_KEY, PREVIOUS_STORAGE_KEY, LEGACY_STORAGE_KEY]) {
      const saved = localStorage.getItem(key);
      if (!saved) continue;
      const migrated = migrateDraft(JSON.parse(saved));
      if (key !== STORAGE_KEY) {
        try { localStorage.setItem(STORAGE_KEY, JSON.stringify(migrated)); }
        catch { /* Keep the recovered draft in memory if storage is full or unavailable. */ }
      }
      return migrated;
    }
    return createDefaultDraft();
  } catch { return createDefaultDraft(); }
}

function setDraftStatus(text, valid = false) {
  const status = $("#draftStatus");
  status.textContent = text;
  status.classList.toggle("is-valid", valid);
}

function persist() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(draft)); }
  catch { showToast("Browser storage is unavailable; this Patch remains in memory."); }
}

function changed({ invalidateHardware = true, repaint = true } = {}) {
  recordHistory();
  setDraftStatus("LOCAL DRAFT");
  $("#validationIcon").textContent = "—";
  $("#validationMessage").textContent = "Local Patch changed. Hardware validation is a separate step.";
  if (invalidateHardware) hardwareApplied = false;
  pendingDeviceConfig = null;
  persist();
  if (repaint) render();
  syncAudioGraph();
}

function recordHistory() {
  const snapshot = JSON.stringify(draft);
  if (snapshot === lastDraftSnapshot) return;
  undoStack.push(JSON.parse(lastDraftSnapshot));
  if (undoStack.length > 80) undoStack.shift();
  redoStack.length = 0;
  lastDraftSnapshot = snapshot;
  renderHistoryButtons();
}

function renderHistoryButtons() {
  $("#undoPatch").disabled = undoStack.length === 0;
  $("#redoPatch").disabled = redoStack.length === 0;
}

function restoreHistory(from, to) {
  if (!from.length) return;
  to.push(structuredClone(draft));
  draft = from.pop();
  lastDraftSnapshot = JSON.stringify(draft);
  selectedNodeId = getNode(selectedNodeId) ? selectedNodeId : draft.source.id;
  hardwareApplied = false;
  pendingDeviceConfig = null;
  persist();
  setDraftStatus("LOCAL DRAFT");
  render();
  syncAudioGraph();
}

function getNode(nodeId) {
  return [draft.source, ...draft.chain_a, ...draft.chain_b, ...draft.post_merge].find((node) => node.id === nodeId);
}

function formatValue(spec, value) {
  if (spec.percent) return `${Math.round(Number(value) * 100)}%`;
  if (spec.kind === "choice") return String(value).toUpperCase();
  const digits = spec.step < 1 ? (String(spec.step).split(".")[1] || "").length : 0;
  return `${Number(value).toFixed(digits)}${spec.unit ? ` ${spec.unit}` : ""}`;
}

function stableJSON(value) {
  if (Array.isArray(value)) return `[${value.map(stableJSON).join(",")}]`;
  if (value && typeof value === "object") return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stableJSON(value[key])}`).join(",")}}`;
  return JSON.stringify(value);
}

function shortSummary(node) {
  const specs = NODE_DEFINITIONS[node.type].parameters;
  return Object.entries(specs).map(([key, spec]) => `${spec.label} ${formatValue(spec, node.params[key])}`).join(" · ");
}

function renderGraph() {
  $("#oscSummary").textContent = shortSummary(draft.source);
  $("#oscNode").dataset.nodeId = draft.source.id;
  $("[data-select-node]").dataset.selectNode = draft.source.id;
  for (const laneName of ["chain_a", "chain_b", "post_merge"]) {
    const container = $(`[data-drop-lane="${laneName}"]`);
    const nodes = draft[laneName];
    container.innerHTML = nodes.map((node) => {
      const def = NODE_DEFINITIONS[node.type];
      const selected = node.id === selectedNodeId ? " is-selected" : "";
      const label = laneName === "post_merge" ? "POST-MERGE" : laneName.replace("chain_", "CHAIN ").toUpperCase();
      return `<article class="unit-card${selected}" draggable="true" data-node-id="${escapeAttr(node.id)}" tabindex="0" role="button" aria-label="Select ${escapeAttr(def.type)}">
        <div class="unit-card-head"><span class="node-icon">${node.type === "filter" ? "◒" : node.type === "reverb" ? "≋" : "◉"}</span><strong>${escapeHTML(def.type)}</strong><small>${escapeHTML(label)}</small><button class="node-delete" type="button" data-remove-node="${escapeAttr(node.id)}" aria-label="Remove ${escapeAttr(def.type)}">×</button></div>
        <div class="unit-card-summary">${escapeHTML(shortSummary(node))}</div>
      </article>`;
    }).join("");
    const count = $(`[data-count="${laneName}"]`);
    if (count) count.textContent = String(nodes.length);
  }
  $("#oscNode").classList.toggle("is-selected", selectedNodeId === draft.source.id);
}

function renderModuleLibrary() {
  const parent = $("#moduleLibraryList");
  if (!moduleCatalogStatus.ready) {
    parent.innerHTML = `<div class="library-note">${escapeHTML(moduleCatalogStatus.reason)}</div>`;
    return;
  }
  const modules = moduleCatalogStatus.modules.filter((module) => module.status === "implemented");
  const typeById = new Map(Object.entries(NODE_DEFINITIONS).map(([type, definition]) => [definition.moduleId, type]));
  parent.innerHTML = modules.map((module) => {
    const type = typeById.get(module.module_id);
    const definition = type && NODE_DEFINITIONS[type];
    if (!definition) return "";
    const ports = `${module.inputs.length ? "Audio mono IN" : ""}${module.inputs.length && module.outputs.length ? " → " : ""}${module.outputs.length ? "Audio mono OUT" : ""}`;
    const parameters = module.parameters.map((parameter) => parameter.protocol_parameter_key).join(" · ") || "Fixed parameters";
    const detail = `${ports} · ${parameters} · v${module.version}`;
    if (definition.group === "source") {
      return `<div class="fixed-source"><span class="unit-symbol">∿</span><span><b>${escapeHTML(module.name)}</b><small>${escapeHTML(detail)}</small></span><span class="unit-fixed-label">SOURCE</span></div>`;
    }
    const symbol = type === "filter" ? "F" : type === "reverb" ? "R" : "M";
    const tone = type === "reverb" || type === "master" ? " violet" : "";
    return `<button class="unit-tile" draggable="true" data-unit="${escapeAttr(type)}" type="button" aria-label="Add ${escapeAttr(module.name)}"><span class="unit-symbol${tone}">${symbol}</span><span><b>${escapeHTML(module.name)}</b><small>${escapeHTML(detail)}</small></span><span class="unit-add">+</span></button>`;
  }).join("");
  const runtimeNotice = $("#libraryRuntimeNotice");
  if (runtimeNotice) {
    runtimeNotice.textContent = !audioHandoff.ready
      ? audioHandoff.reason
      : audioHandoff.localTest
        ? "Verified GOHO DSP is available for localhost testing only; public redistribution is not approved."
        : "Verified GOHO DSP is available in the browser runtime.";
  }
}

function renderInspector() {
  const body = $("#inspectorBody");
  const node = getNode(selectedNodeId);
  if (!node) { selectedNodeId = draft.source.id; return renderInspector(); }
  const definition = NODE_DEFINITIONS[node.type];
  $("#selectedType").textContent = definition.type.toUpperCase();
  const canRemove = node.id !== draft.source.id;
  const controls = Object.entries(definition.parameters).map(([parameterId, spec]) => {
    const value = node.params[parameterId];
    const draggable = spec.kind === "number";
    const selected = selectedMappingParameter?.nodeId === node.id && selectedMappingParameter?.parameterId === parameterId;
    const mapHint = draggable ? `<small class="param-map-hint">${selected ? "Choose a connected hardware knob" : "Select to map to a hardware knob"}</small>` : "";
    if (spec.kind === "choice") {
      return `<label class="param-row"><span class="param-label">${escapeHTML(spec.label)}</span><span class="param-value">${escapeHTML(formatValue(spec, value))}</span><select class="param-select" data-param-node="${escapeAttr(node.id)}" data-param-id="${escapeAttr(parameterId)}">${spec.options.map((option) => `<option value="${escapeAttr(option)}" ${option === value ? "selected" : ""}>${escapeHTML(option.toUpperCase())}</option>`).join("")}</select></label>`;
    }
    const displayValue = spec.percent ? Math.round(value * 100) : value;
    const rangeMin = spec.percent ? 0 : spec.min;
    const rangeMax = spec.percent ? 100 : spec.max;
    const rangeStep = spec.percent ? Math.max(1, spec.step * 100) : spec.step;
    return `<div class="param-row" draggable="true" data-map-parameter="true" data-param-node="${escapeAttr(node.id)}" data-param-id="${escapeAttr(parameterId)}" tabindex="0">
      <span class="param-label"><span class="param-drag" aria-hidden="true">↗</span>${escapeHTML(spec.label)}</span><output class="param-value" data-param-value="${escapeAttr(parameterId)}">${escapeHTML(formatValue(spec, value))}</output>
      <input class="param-input" type="range" min="${rangeMin}" max="${rangeMax}" step="${rangeStep}" value="${displayValue}" data-param-node="${escapeAttr(node.id)}" data-param-id="${escapeAttr(parameterId)}" aria-label="${escapeAttr(spec.label)}" />${mapHint}
    </div>`;
  }).join("");
  const legacyNote = node.legacy_parameters?.decay_s !== undefined
    ? `<p class="legacy-warning">Previous decay value (${escapeHTML(node.legacy_parameters.decay_s)} s) is preserved in this draft. Review the normalized 0–1 value before hardware deployment.</p>` : "";
  body.innerHTML = `<div class="inspector-unit"><div><strong>${escapeHTML(definition.type)}</strong><small>${escapeHTML(definition.description)}</small></div>${canRemove ? `<button class="node-delete" type="button" data-remove-node="${escapeAttr(node.id)}">REMOVE</button>` : ""}</div>${legacyNote}${controls}`;
  body.querySelectorAll("[data-map-parameter]").forEach((row) => row.addEventListener("dragstart", (event) => {
    event.dataTransfer.setData("application/x-goho-parameter", JSON.stringify({ nodeId: row.dataset.paramNode, parameterId: row.dataset.paramId }));
    event.dataTransfer.effectAllowed = "copy";
    selectedMappingParameter = { nodeId: row.dataset.paramNode, parameterId: row.dataset.paramId };
  }));
}

function controlLabel(controlId) {
  return registry?.potentiometers?.find((item) => item.control_id === controlId)?.physical_label || controlId;
}

function renderHardwareControls() {
  const parent = $("#hardwareControls");
  const controls = registry?.potentiometers || [];
  const advertised = new Set((capabilities?.controls || []).map((item) => item.id));
  if (!controls.length) {
    parent.innerHTML = "<div class='no-mappings'>Control registry unavailable.</div>";
    return;
  }
  parent.innerHTML = controls.map((control) => {
    const mapping = draft.mappings.find((item) => item.control_id === control.control_id);
    const target = mapping ? getNode(mapping.node_id) : null;
    const parameter = target && NODE_DEFINITIONS[target.type].parameters[mapping.parameter_id];
    const registered = controls.some((item) => item.control_id === control.control_id);
    const known = registered && (!deviceIdentity || advertised.has(control.control_id));
    const value = controlValues.get(control.control_id);
    const valueText = Number.isFinite(value) ? `${Math.round(value * 100)}%` : "—";
    return `<button class="physical-control${mapping ? " is-mapped" : ""}" type="button" data-control-id="${escapeAttr(control.control_id)}" ${known ? "" : "disabled"} aria-label="${escapeAttr(control.physical_label)} ${known ? "hardware control" : "not advertised by connected device"}">
      <span class="control-pot"></span><strong>${escapeHTML(control.physical_label)}</strong><small>${mapping ? `${escapeHTML(parameter?.label || mapping.parameter_id)} · ${escapeHTML(target.id)}` : escapeHTML(control.control_id)}</small><output>${valueText}</output></button>`;
  }).join("");
  parent.querySelectorAll("[data-control-id]").forEach((button) => button.addEventListener("click", () => {
    if (!selectedMappingParameter) return showToast("Select a numeric parameter first, then choose a GOHO control.");
    try {
      draft = createHardwareMapping(draft, button.dataset.controlId, selectedMappingParameter.nodeId, selectedMappingParameter.parameterId);
      selectedMappingParameter = null;
      changed();
      showToast("Mapped to the registered GOHO control ID.");
    } catch (error) { showToast(error.message); }
  }));
  parent.querySelectorAll("[data-control-id]").forEach((button) => {
    button.addEventListener("dragover", (event) => {
      if ([...event.dataTransfer.types].includes("application/x-goho-parameter") && !button.disabled) {
        event.preventDefault();
        button.classList.add("is-drop-target");
      }
    });
    button.addEventListener("dragleave", () => button.classList.remove("is-drop-target"));
    button.addEventListener("drop", (event) => {
      const raw = event.dataTransfer.getData("application/x-goho-parameter");
      if (!raw || button.disabled) return;
      event.preventDefault();
      button.classList.remove("is-drop-target");
      try {
        const target = JSON.parse(raw);
        draft = createHardwareMapping(draft, button.dataset.controlId, target.nodeId, target.parameterId);
        selectedMappingParameter = null;
        changed();
        showToast(`Mapped to ${controlLabel(button.dataset.controlId)}.`);
      } catch (error) { showToast(error.message); }
    });
  });
}

function renderMappings() {
  const list = $("#mappingList");
  if (!draft.mappings.length) { list.innerHTML = "<div class='no-mappings'>No hardware mappings</div>"; return; }
  list.innerHTML = draft.mappings.map((mapping) => {
    const node = getNode(mapping.node_id);
    const label = node ? NODE_DEFINITIONS[node.type].parameters[mapping.parameter_id]?.label : mapping.parameter_id;
    return `<div class="mapping-item"><span>${escapeHTML(controlLabel(mapping.control_id))} → ${escapeHTML(label || mapping.parameter_id)}</span><label class="invert-control"><input type="checkbox" data-invert-control="${escapeAttr(mapping.control_id)}" ${mapping.invert ? "checked" : ""}> invert</label><button type="button" data-remove-mapping="${escapeAttr(mapping.control_id)}" aria-label="Remove mapping">×</button></div>`;
  }).join("");
}

function renderIdentity() {
  const state = $("#deviceIdentity");
  const connectButton = $("#connectGoho");
  const disconnectButton = $("#disconnectGoho");
  const pendingPill = $("#devicePill");
  if (!deviceIdentity) {
    state.textContent = "No GOHO device connected";
    $("#deviceDetails").innerHTML = "<span>WebUSB · GOHO-H743 only</span>";
    $("#deviceApplyState").textContent = "No Web Patch has been applied to the device.";
    $("#deviceProtocolPreview").textContent = "Not connected.";
    connectButton.disabled = !globalThis.isSecureContext || !navigator.usb;
    disconnectButton.disabled = true;
    $("#refreshGoho").disabled = true;
    pendingPill.textContent = navigator.usb ? "DISCONNECTED" : "WEBUSB UNAVAILABLE";
    return;
  }
  const app = deviceIdentity.app || {};
  const boot = deviceIdentity.bootloader || {};
  state.textContent = `${deviceIdentity.board_id} connected`;
  $("#deviceDetails").innerHTML = `<span>Bootloader: ${escapeHTML(boot.name || "???")} v${escapeHTML(boot.version || "???")}</span><span>APP: ${escapeHTML(app.name || "???")} v${escapeHTML(app.version || "???")}</span><span>Protocol v${escapeHTML(deviceIdentity.protocol_version)} · ${escapeHTML(deviceIdentity.build_type || "unknown build")}</span>`;
  $("#deviceApplyState").textContent = hardwareApplied ? "Current Web Patch matches the running device config." : "Device is connected; current Web Patch is not confirmed as applied.";
  $("#deviceProtocolPreview").textContent = JSON.stringify({ capabilities, active_config: activeDeviceConfig }, null, 2);
  connectButton.disabled = true;
  disconnectButton.disabled = false;
  $("#refreshGoho").disabled = false;
  pendingPill.textContent = "GOHO VERIFIED";
}

function renderAudioStatus(status) {
  const previousErrors = latestAudioStatus.processErrors || 0;
  const graphActivationConfirmed = status.graphApplied === true
    && status.graphApplyOutcome === "activated"
    && status.graphApplyRequestId != null
    && (latestAudioStatus.graphApplyOutcome !== "activated"
      || latestAudioStatus.graphApplyRequestId !== status.graphApplyRequestId);
  const parameterActivationConfirmed = status.parameterApplied === true
    && status.parameterApplyPhase === "block-edge"
    && status.parameterApplyRequestId != null
    && latestAudioStatus.lastAppliedParameterRequestId !== status.parameterApplyRequestId;
  if (status.state === "running" && latestAudioStatus.state === "incompatible" && !graphActivationConfirmed) {
    status = { ...status, state: "incompatible", reason: latestAudioStatus.reason, previousGraphActive: latestAudioStatus.previousGraphActive };
  }
  if (status.state === "running" && latestAudioStatus.state === "error"
    && !graphActivationConfirmed && !parameterActivationConfirmed) {
    status = { ...status, state: "error", reason: latestAudioStatus.reason, message: latestAudioStatus.message, code: latestAudioStatus.code, phase: latestAudioStatus.phase };
  }
  if (status.state === "starting") latestAudioStatus = { state: "starting", contextState: "starting", ...status };
  else if (status.state === "stopped") latestAudioStatus = { state: "stopped", contextState: "closed", ...status };
  else latestAudioStatus = { ...latestAudioStatus, ...status };
  if (graphActivationConfirmed) {
    latestAudioStatus.graphUpdatePending = false;
    for (const key of ["reason", "message", "previousGraphActive", "requestId", "requestType", "phase", "code", "status", "stack", "remoteWorkletStack", "lastGraphApplyError"]) {
      delete latestAudioStatus[key];
    }
  } else if (parameterActivationConfirmed && latestAudioStatus.state !== "incompatible") {
    for (const key of ["reason", "message", "requestId", "requestType", "phase", "code", "status", "stack", "remoteWorkletStack"]) {
      delete latestAudioStatus[key];
    }
    latestAudioStatus.state = "running";
  }
  if (status.state === "incompatible") latestAudioStatus.graphUpdatePending = false;
  if (status.state === "error" || status.state === "incompatible") {
    recordAudioDiagnosticEvent(status.state, status.reason || status.message || "", status);
  }
  if (Number.isFinite(status.processErrors) && status.processErrors > previousErrors) {
    recordAudioDiagnosticEvent("dsp-process-error", `Total processing errors: ${status.processErrors}`, status);
  }
  const current = latestAudioStatus;
  const contextState = audioHost.context?.state || current.contextState || (current.sampleRate ? "closed" : "not created");
  const formatMs = (value) => Number.isFinite(value) ? `${Number(value).toFixed(3)} ms` : "—";
  $("#audioContextState").textContent = contextState;
  const metrics = {
    "#audioContextState": contextState,
    "#audioSampleRate": current.sampleRate ? `${current.sampleRate} Hz` : "—",
    "#audioBlockSize": current.blockFrames ?? "—",
    "#audioBlockRange": current.quantumFramesMin != null ? `${current.quantumFramesMin}–${current.quantumFramesMax}` : "—",
    "#audioTimingSource": current.timingSource || "—",
    "#audioMemoryBytes": current.wasmMemoryBytes ?? "—",
    "#audioWasmBytes": current.wasmBytes ? `${current.wasmBytes} B` : "—",
    "#audioProcessTime": formatMs(current.dspMeanMs),
    "#audioProcessPercentiles": Number.isFinite(current.dspP95Ms) ? `${formatMs(current.dspP95Ms)} / ${formatMs(current.dspP99Ms)}` : "—",
    "#audioProcessMax": formatMs(current.dspMaxMs),
    "#audioBudget": formatMs(current.budgetMs),
    "#audioProcessErrors": current.processErrors ?? "—",
    "#audioInstanceCount": current.activeInstances ?? "—"
  };
  for (const [selector, value] of Object.entries(metrics)) $(selector).textContent = String(value);
  if (current.state === "running") {
    $("#audioState").textContent = `RUNNING · ${current.sampleRate || "AudioContext"} Hz`;
    const graphState = current.graphUpdatePending
      ? `Graph pending · request ${current.pendingGraphRequestId ?? "?"}`
      : current.graphApplied
        ? `Graph active · gen ${current.graphGeneration ?? "?"} · request ${current.lastAppliedGraphRequestId ?? "?"}`
        : "Graph status unavailable";
    const frameState = current.lastRenderFrames ?? current.blockFrames ?? "waiting for callback";
    const metricState = current.metricsAvailability || (current.windowBlocks ? "available" : "waiting for first 256-block metrics window");
    $("#audioDetails").textContent = `${audioHandoff.localTest ? "LOCAL TEST BUILD · " : ""}${graphState} · render callbacks ${current.renderBlockCount ?? 0} · frame ${frameState} · metrics ${metricState}`;
    $("#startAudio").disabled = true;
    $("#stopAudio").disabled = false;
  } else if (current.state === "stopped") {
    $("#audioState").textContent = mode === "hardware" ? "HARDWARE MODE · SOFTWARE AUDIO OFF" : audioHandoff.ready ? "READY · NOT STARTED" : "DSP HANDOFF PENDING";
    $("#audioDetails").textContent = mode === "hardware" ? "Browser audio is off in Hardware mode. GOHO hardware audio is not routed into the browser." : audioHandoff.ready ? "Handoff metadata is valid. Start Audio verifies the WASM hash before starting." : audioHandoff.reason;
    $("#startAudio").disabled = mode === "hardware" || !audioHandoff.ready;
    $("#stopAudio").disabled = true;
  } else if (current.state === "starting") {
    $("#audioState").textContent = "STARTING GOHO WASM";
    $("#audioDetails").textContent = "Verifying the runtime and initializing AudioWorklet…";
    $("#startAudio").disabled = true;
    $("#stopAudio").disabled = true;
  } else if (current.state === "error") {
    $("#audioState").textContent = "AUDIO ERROR";
    const requestDetails = [current.requestType, current.phase, current.code].filter(Boolean).join(" · ");
    $("#audioDetails").textContent = `${current.reason || current.message || "GOHO DSP runtime failed."}${requestDetails ? ` · ${requestDetails}` : ""}`;
    $("#startAudio").disabled = audioHost.started || mode === "hardware" || !audioHandoff.ready;
    $("#stopAudio").disabled = !audioHost.started;
  } else if (current.state === "incompatible") {
    $("#audioState").textContent = audioHost.started ? "PATCH REJECTED · LAST GRAPH ACTIVE" : "PATCH NOT RUNNABLE";
    $("#audioDetails").textContent = current.reason || "The current Patch is not supported by GOHO DSP Graph v1.";
    $("#startAudio").disabled = true;
    $("#stopAudio").disabled = !audioHost.started;
  } else {
    $("#audioState").textContent = current.reason ? "DSP HANDOFF PENDING" : "READY · NOT STARTED";
    $("#audioDetails").textContent = current.reason || audioHandoff.reason;
    $("#startAudio").disabled = true;
    $("#stopAudio").disabled = true;
  }
}

function renderMode() {
  document.body.dataset.mode = mode;
  document.querySelectorAll("[data-mode]").forEach((button) => button.setAttribute("aria-pressed", String(button.dataset.mode === mode)));
  $("#modeExplanation").textContent = mode === "software" ? "Edit and store the Web Patch locally. Hardware deployment actions are disabled." : mode === "hardware" ? "Inspect and deploy to GOHO. Browser software audio is off in this mode." : "Keep the Web Patch and hardware config separate. Any browser audio remains local; DSP is not streamed over USB.";
  const viewState = audioHost.started && latestAudioStatus.state === "incompatible" ? "incompatible" : audioHost.started ? "running" : "stopped";
  renderAudioStatus({ state: viewState });
}

function renderJSON() {
  $("#jsonPreview").textContent = JSON.stringify(createWebPatch(draft), null, 2);
}

function renderValidation() {
  const local = validateLocalDraft(draft);
  const hardware = deviceIdentity && capabilities ? validateHardwareDraft(draft, registry, capabilities) : null;
  const button = $("#prepareHardware");
  const canDeploy = mode !== "software";
  button.disabled = !canDeploy || !deviceIdentity || !capabilities || !local.valid || !hardware?.valid;
  $("#exportHardware").disabled = !canDeploy || !deviceIdentity || !capabilities || !local.valid || !hardware?.valid;
  $("#applyHardware").disabled = !canDeploy || !deviceClient || !pendingDeviceConfig;
  $("#saveHardware").disabled = !canDeploy || !deviceClient || !hardwareApplied;
  if (!deviceIdentity) $("#hardwareValidation").textContent = "Connect and identify a GOHO board to check deployment compatibility.";
  else if (!local.valid) $("#hardwareValidation").textContent = local.errors.join(" ");
  else if (!hardware.valid) $("#hardwareValidation").textContent = hardware.errors.join(" ");
  else $("#hardwareValidation").textContent = "Schema v1 checks passed locally. Device VALIDATE_CONFIG is still required before Apply.";
}

function render() {
  renderModuleLibrary();
  renderGraph();
  renderInspector();
  renderHardwareControls();
  renderMappings();
  renderIdentity();
  const audioViewState = audioHost.started && latestAudioStatus.state === "incompatible" ? "incompatible" : audioHost.started ? "running" : "stopped";
  renderAudioStatus({ state: audioViewState });
  renderMode();
  renderJSON();
  renderValidation();
  $("#migrationWarnings").innerHTML = (draft.migrationWarnings || []).map((message) => `<p>${escapeHTML(message)}</p>`).join("");
  renderHistoryButtons();
}

function escapeHTML(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
}
const escapeAttr = escapeHTML;

function showToast(message) {
  const toast = $("#toast");
  toast.textContent = message;
  toast.classList.add("is-visible");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("is-visible"), 3600);
}

function recordAudioDiagnosticEvent(state, message, details = {}) {
  const { requestId, requestType, phase, code, status, retryable, stack, remoteWorkletStack } = details;
  audioDiagnosticEvents.push({
    at: details.at || new Date().toISOString(), state, event_name: details.eventName || null, message,
    request_id: requestId ?? null,
    request_type: requestType ?? null,
    phase: phase ?? null,
    code: code ?? null,
    status: status ?? null,
    retryable: retryable ?? false,
    result: details.result ?? null,
    activated: details.activated ?? null,
    graph_generation: details.graphGeneration ?? null,
    render_block_count: details.renderBlockCount ?? null,
    successful_process_block_count: details.successfulProcessBlockCount ?? null,
    last_render_frames: details.lastRenderFrames ?? null,
    pending_graph_request_id: details.pendingGraphRequestId ?? null,
    last_applied_graph_request_id: details.lastAppliedGraphRequestId ?? null,
    graph_apply_outcome: details.graphApplyOutcome ?? null,
    wasm_memory_bytes: details.wasmMemoryBytes ?? null,
    stack: stack || null,
    remote_worklet_stack: remoteWorkletStack || null
  });
  if (audioDiagnosticEvents.length > 300) audioDiagnosticEvents.shift();
}

window.addEventListener("error", (event) => recordAudioDiagnosticEvent("javascript-error", event.message || "Uncaught page error"));
window.addEventListener("unhandledrejection", (event) => recordAudioDiagnosticEvent("unhandled-rejection", String(event.reason?.message || event.reason || "Unhandled promise rejection")));

function addFromLibrary(type, destination = lastLane) {
  try {
    const lane = type === "master" ? "post_merge" : destination;
    const priorIds = new Set(draft[lane].map((node) => node.id));
    draft = addNode(draft, type, lane);
    selectedNodeId = draft[lane].find((node) => !priorIds.has(node.id))?.id || selectedNodeId;
    lastLane = lane === "post_merge" ? "chain_a" : lane;
    changed();
  } catch (error) {
    if (type === "master" && draft.post_merge.some((node) => node.type === "master")) {
      selectedNodeId = draft.post_merge.find((node) => node.type === "master").id;
      render();
      showToast("Master Volume already exists after Merge.");
    } else showToast(error.message);
  }
}

function updateControlMappingFromState(state) {
  if (!Array.isArray(state?.controls)) return;
  let changedByHardware = false;
  for (const control of state.controls) {
    if (!Number.isFinite(control.value)) continue;
    controlValues.set(control.id, control.value);
    if (!hardwareApplied) continue;
    const mapping = draft.mappings.find((item) => item.control_id === control.id);
    if (!mapping) continue;
    const nextValue = mapControlValue(mapping, control.value);
    const node = getNode(mapping.node_id);
    const parameter = node && NODE_DEFINITIONS[node.type]?.parameters[mapping.parameter_id];
    if (!parameter) continue;
    if (Math.abs(node.params[mapping.parameter_id] - nextValue) > 0.0005) {
      draft = setParameter(draft, mapping.node_id, mapping.parameter_id, nextValue);
      deviceClient?.setParameter(mapping.node_id, parameter.protocolParameterKey, nextValue).then(() => {
        const hardwareNode = [activeDeviceConfig?.source, ...(activeDeviceConfig?.parallel?.chain_a || []), ...(activeDeviceConfig?.parallel?.chain_b || []), ...(activeDeviceConfig?.post_merge || [])].find((item) => item?.id === mapping.node_id);
        if (hardwareNode) hardwareNode.params[parameter.protocolParameterKey] = nextValue;
      }).catch((error) => showToast(error.message));
      changedByHardware = true;
    }
  }
  if (changedByHardware) changed({ invalidateHardware: false });
  if (changedByHardware) setDraftStatus("APPLIED · NOT SAVED", true);
  else renderHardwareControls();
}

async function pollControlState() {
  if (!deviceClient || !deviceIdentity) return;
  try { updateControlMappingFromState(await deviceClient.getControlState()); }
  catch (error) { if (deviceIdentity) $("#hardwareValidation").textContent = `Control read failed: ${error.message}`; }
  finally { if (deviceClient && deviceIdentity) controlPollTimer = setTimeout(pollControlState, 250); }
}

async function disconnectGoho({ silent = false } = {}) {
  clearTimeout(controlPollTimer);
  const current = transport;
  transport = null;
  deviceClient = null;
  deviceIdentity = null;
  capabilities = null;
  activeDeviceConfig = null;
  pendingDeviceConfig = null;
  hardwareApplied = false;
  controlValues = new Map();
  if (current) await current.close();
  render();
  if (!silent) showToast("GOHO device disconnected. The Web Patch remains local.");
}

async function connectTransport(nextTransport) {
  transport = nextTransport;
  deviceClient = new GraphProtocolClient(transport);
  transport.onDisconnect = () => void disconnectGoho({ silent: true });
  try {
    deviceIdentity = await deviceClient.hello();
    capabilities = await deviceClient.capabilities();
    if (!Array.isArray(capabilities.nodes) || !Array.isArray(capabilities.parameters) || capabilities.sample_rate_hz !== HARDWARE_SCHEMA.sampleRateHz) {
      throw new Error("GOHO capabilities do not match the supported Graph Schema v1 contract.");
    }
    activeDeviceConfig = await deviceClient.getConfig();
    try {
      const localConfig = createHardwareConfig(draft, registry, capabilities);
      hardwareApplied = stableJSON(localConfig) === stableJSON(activeDeviceConfig);
    } catch { hardwareApplied = false; }
    updateControlMappingFromState(await deviceClient.getControlState());
    render();
    showToast("GOHO board verified. Hardware capabilities and active config loaded.");
    void pollControlState();
  } catch (error) {
    await disconnectGoho({ silent: true });
    throw error;
  }
}

async function connectByRequest() {
  const device = await WebUSBTransport.requestDevice();
  const nextTransport = await WebUSBTransport.open(device);
  await connectTransport(nextTransport);
}

async function restoreGrantedDevice() {
  try {
    const devices = await WebUSBTransport.getGrantedDevices();
    for (const device of devices) {
      try {
        await connectTransport(await WebUSBTransport.open(device));
        return;
      } catch (error) { $("#hardwareValidation").textContent = `Previously authorized USB device was not recognized as GOHO: ${error.message}`; }
    }
  } catch (error) { $("#hardwareValidation").textContent = `USB restore check failed: ${error.message}`; }
}

function downloadJSON(filename, content) {
  const blob = new Blob([JSON.stringify(content, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url; anchor.download = filename; anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

document.querySelectorAll(".unit-tile").forEach((tile) => {
  tile.addEventListener("click", () => addFromLibrary(tile.dataset.unit));
  tile.addEventListener("dragstart", (event) => {
    event.dataTransfer.setData("application/x-goho-unit", tile.dataset.unit);
    event.dataTransfer.effectAllowed = "copy";
  });
});

document.querySelectorAll("[data-add-lane]").forEach((button) => button.addEventListener("click", () => {
  const lane = button.dataset.addLane;
  const menu = $(`[data-quick-menu="${lane}"]`);
  menu.hidden = !menu.hidden;
  button.setAttribute("aria-expanded", String(!menu.hidden));
  lastLane = lane;
}));
document.querySelectorAll("[data-quick-menu]").forEach((menu) => menu.querySelectorAll("[data-quick-unit]").forEach((choice) => choice.addEventListener("click", () => {
  menu.hidden = true;
  $(`[data-add-lane="${menu.dataset.quickMenu}"]`).setAttribute("aria-expanded", "false");
  addFromLibrary(choice.dataset.quickUnit, menu.dataset.quickMenu);
})));

graph.addEventListener("click", (event) => {
  if (event.target.closest("[data-remove-node]")) return;
  const nodeCard = event.target.closest("[data-node-id]");
  const selectButton = event.target.closest("[data-select-node]");
  if (nodeCard || selectButton) {
    selectedNodeId = nodeCard?.dataset.nodeId || selectButton.dataset.selectNode;
    render();
  }
});

document.addEventListener("click", (event) => {
  const removeButton = event.target.closest("[data-remove-node]");
  if (removeButton) {
    const id = removeButton.dataset.removeNode;
    draft = removeNode(draft, id);
    if (selectedNodeId === id) selectedNodeId = draft.source.id;
    changed();
  }
  const remove = event.target.closest("[data-remove-mapping]");
  if (remove) { draft = removeMapping(draft, remove.dataset.removeMapping); changed(); }
  const paramRow = event.target.closest("[data-map-parameter]");
  if (paramRow && !event.target.matches("input")) {
    selectedMappingParameter = { nodeId: paramRow.dataset.paramNode, parameterId: paramRow.dataset.paramId };
    document.querySelectorAll("[data-map-parameter]").forEach((item) => item.classList.toggle("is-map-selected", item === paramRow));
    showToast("Now choose a registered GOHO potentiometer.");
  }
});

document.addEventListener("change", (event) => {
  const invert = event.target.closest("[data-invert-control]");
  if (invert) { draft = updateMapping(draft, invert.dataset.invertControl, { invert: invert.checked }); changed(); return; }
  const select = event.target.closest(".param-select");
  if (select) { draft = setParameter(draft, select.dataset.paramNode, select.dataset.paramId, select.value); changed(); }
});

graph.addEventListener("dragstart", (event) => {
  const card = event.target.closest(".unit-card");
  if (!card) return;
  event.dataTransfer.setData("application/x-goho-node", card.dataset.nodeId);
  event.dataTransfer.effectAllowed = "move";
  card.classList.add("dragging");
});
graph.addEventListener("dragend", (event) => event.target.closest(".unit-card")?.classList.remove("dragging"));

document.querySelectorAll("[data-drop-lane]").forEach((lane) => {
  lane.addEventListener("dragover", (event) => {
    const types = [...event.dataTransfer.types];
    if (types.includes("application/x-goho-node") || types.includes("application/x-goho-unit")) {
      event.preventDefault();
      lane.closest(".lane, .post-lane")?.classList.add("is-drop-target");
    }
  });
  lane.addEventListener("dragleave", (event) => { if (!lane.contains(event.relatedTarget)) lane.closest(".lane, .post-lane")?.classList.remove("is-drop-target"); });
  lane.addEventListener("drop", (event) => {
    event.preventDefault();
    lane.closest(".lane, .post-lane")?.classList.remove("is-drop-target");
    const destination = lane.dataset.dropLane;
    const movingId = event.dataTransfer.getData("application/x-goho-node");
    const unitType = event.dataTransfer.getData("application/x-goho-unit");
    try {
      if (movingId) {
        const beforeCard = event.target.closest(".unit-card");
        let index = beforeCard ? draft[destination].findIndex((node) => node.id === beforeCard.dataset.nodeId) : draft[destination].length;
        const oldLane = ["chain_a", "chain_b", "post_merge"].find((name) => draft[name].some((node) => node.id === movingId));
        const oldIndex = oldLane ? draft[oldLane].findIndex((node) => node.id === movingId) : -1;
        if (oldLane === destination && oldIndex >= 0 && oldIndex < index) index -= 1;
        draft = moveNode(draft, movingId, destination, index < 0 ? draft[destination].length : index);
        selectedNodeId = movingId;
      } else if (unitType) {
        const priorIds = new Set(draft[destination].map((node) => node.id));
        draft = addNode(draft, unitType, destination);
        selectedNodeId = draft[destination].find((node) => !priorIds.has(node.id))?.id || selectedNodeId;
      }
      lastLane = destination === "post_merge" ? "chain_a" : destination;
      changed();
    } catch (error) { showToast(error.message); }
  });
});

document.addEventListener("input", (event) => {
  const input = event.target.closest(".param-input");
  if (!input) return;
  const { paramNode: nodeId, paramId: parameterId } = input.dataset;
  const node = getNode(nodeId);
  const spec = NODE_DEFINITIONS[node.type].parameters[parameterId];
  const raw = spec.percent ? Number(input.value) / 100 : Number(input.value);
  draft = setParameter(draft, nodeId, parameterId, raw);
  const value = getNode(nodeId).params[parameterId];
  const output = $(`[data-param-value="${parameterId}"]`, $("#inspectorBody"));
  if (output) output.textContent = formatValue(spec, value);
  const activeMapping = draft.mappings.find((mapping) => mapping.node_id === nodeId && mapping.parameter_id === parameterId);
  const updateLiveHardware = Boolean(activeMapping && deviceClient && hardwareApplied && activeDeviceConfig);
  setDraftStatus(updateLiveHardware ? "APPLIED · NOT SAVED" : "LOCAL DRAFT", updateLiveHardware);
  if (!updateLiveHardware) hardwareApplied = false;
  pendingDeviceConfig = null;
  recordHistory();
  persist();
  renderGraph();
  renderJSON();
  renderValidation();
  if (audioHost.started) audioHost.setParameter(nodeId, spec.protocolParameterKey, value).catch((error) => showToast(error.message));
  if (updateLiveHardware) {
    deviceClient.setParameter(nodeId, spec.protocolParameterKey, value).then(() => {
      const hardwareNode = [activeDeviceConfig.source, ...activeDeviceConfig.parallel.chain_a, ...activeDeviceConfig.parallel.chain_b, ...activeDeviceConfig.post_merge].find((item) => item.id === nodeId);
      if (hardwareNode) hardwareNode.params[spec.protocolParameterKey] = value;
    }).catch((error) => { hardwareApplied = false; renderValidation(); showToast(error.message); });
  }
});

$("#validateDraft").addEventListener("click", () => {
  const result = validateLocalDraft(draft);
  $("#validationIcon").textContent = result.valid ? "✓" : "!";
  $("#validationIcon").style.color = result.valid ? "var(--green)" : "var(--red)";
  $("#validationMessage").textContent = result.valid ? "Local graph is valid. DSP runtime and hardware validation are separate." : result.errors.join(" ");
  if (result.valid) setDraftStatus("LOCAL VALIDATED", true); else setDraftStatus("LOCAL DRAFT");
});

$("#savePatch").addEventListener("click", () => { persist(); setDraftStatus("PATCH SAVED", true); showToast("Web Patch saved in this browser."); });
$("#undoPatch").addEventListener("click", () => restoreHistory(undoStack, redoStack));
$("#redoPatch").addEventListener("click", () => restoreHistory(redoStack, undoStack));
$("#exportPatch").addEventListener("click", () => downloadJSON("goho-web-patch.json", createWebPatch(draft)));
$("#importPatchButton").addEventListener("click", () => $("#importPatchFile").click());
$("#importPatchFile").addEventListener("change", async (event) => {
  const file = event.target.files?.[0];
  if (!file) return;
  try {
    const parsed = parseWebPatch(await file.text());
    draft = migrateDraft(restoreDraftFromWebPatch(parsed));
    selectedNodeId = draft.source.id;
    changed();
    showToast("Web Patch imported and stored locally.");
  } catch (error) { showToast(`Import failed: ${error.message}`); }
  finally { event.target.value = ""; }
});

$("#resetDraft").addEventListener("click", () => {
  draft = createDefaultDraft();
  selectedNodeId = draft.source.id;
  selectedMappingParameter = null;
  changed();
  showToast("New empty Web Patch created.");
});

document.querySelectorAll("[data-mode]").forEach((button) => button.addEventListener("click", async () => {
  mode = button.dataset.mode;
  if (mode === "hardware" && audioHost.started) {
    await audioHost.stop();
    showToast("Browser audio stopped for Hardware mode.");
  }
  render();
}));
$("#connectGoho").addEventListener("click", async () => {
  try { await connectByRequest(); }
  catch (error) { await disconnectGoho({ silent: true }); render(); showToast(error.message); }
});
$("#disconnectGoho").addEventListener("click", () => void disconnectGoho());
$("#refreshGoho").addEventListener("click", async () => {
  if (!deviceClient) return;
  try {
    deviceIdentity = await deviceClient.hello();
    capabilities = await deviceClient.capabilities();
    activeDeviceConfig = await deviceClient.getConfig();
    try {
      const localConfig = createHardwareConfig(draft, registry, capabilities);
      hardwareApplied = stableJSON(localConfig) === stableJSON(activeDeviceConfig);
    } catch { hardwareApplied = false; }
    updateControlMappingFromState(await deviceClient.getControlState());
    render(); showToast("GOHO identity, capabilities and active config refreshed.");
  } catch (error) { showToast(error.message); }
});

$("#prepareHardware").addEventListener("click", async () => {
  if (mode === "software") return showToast("Switch to Hardware or Hybrid mode before device validation.");
  if (!deviceClient || !deviceIdentity || !capabilities) return showToast("Connect and verify a GOHO-H743 device first.");
  pendingDeviceConfig = null;
  $("#applyHardware").disabled = true;
  try {
    const config = createHardwareConfig(draft, registry, capabilities);
    const localResult = await deviceClient.validateConfig(config);
    if (!localResult.valid) {
      $("#deviceValidationResult").textContent = `GOHO rejected this config (error code ${localResult.error_code}). No Apply was sent.`;
      $("#hardwareConfigPreview").textContent = JSON.stringify(config, null, 2);
      return;
    }
    $("#hardwareConfigPreview").textContent = JSON.stringify(config, null, 2);
    $("#deviceValidationResult").textContent = `Device VALIDATE_CONFIG passed (error code ${localResult.error_code}).`;
    pendingDeviceConfig = config;
    $("#applyHardware").disabled = false;
    $("#saveHardware").disabled = true;
    showToast("Hardware config passed device validation. Apply is now enabled.");
  } catch (error) { $("#deviceValidationResult").textContent = error.message; showToast(error.message); }
});

$("#applyHardware").addEventListener("click", async () => {
  if (mode === "software") return showToast("Switch to Hardware or Hybrid mode before applying.");
  if (!deviceClient || !pendingDeviceConfig) return;
  try {
    const result = await deviceClient.applyConfig(pendingDeviceConfig);
    if (result.applied !== true) throw new Error("GOHO did not confirm that the config was applied.");
    activeDeviceConfig = pendingDeviceConfig;
    pendingDeviceConfig = null;
    hardwareApplied = true;
    $("#deviceValidationResult").textContent = "Applied to running GOHO DSP. Not saved to Flash.";
    $("#saveHardware").disabled = false;
    setDraftStatus("APPLIED · NOT SAVED", true);
    renderIdentity();
    renderValidation();
    showToast("GOHO confirmed Apply. Use Save to GOHO separately to write Flash.");
  } catch (error) { $("#deviceValidationResult").textContent = error.message; showToast(error.message); }
});

$("#saveHardware").addEventListener("click", async () => {
  if (mode === "software") return showToast("Switch to Hardware or Hybrid mode before saving to GOHO.");
  if (!deviceClient || !hardwareApplied) return;
  try {
    const result = await deviceClient.saveConfig();
    if (result.saved !== true) throw new Error(`GOHO did not save the config (${result.status || "unknown status"}).`);
    setDraftStatus("SAVED ON GOHO", true);
    $("#deviceValidationResult").textContent = `Saved to GOHO Flash (${result.status}).`;
    renderValidation();
    showToast("GOHO confirmed the configuration was saved.");
  } catch (error) { $("#deviceValidationResult").textContent = error.message; showToast(error.message); }
});

$("#exportHardware").addEventListener("click", () => {
  try { downloadJSON("goho-hardware-config-v1.json", createHardwareConfig(draft, registry, capabilities)); }
  catch (error) { showToast(error.message); }
});

$("#startAudio").addEventListener("click", async () => {
  try { await audioHost.start({ patch: createGohoDspGraphV1(draft) }); }
  catch (error) {
    if (error instanceof AudioHandoffPendingError) { audioHandoff = { ready: false, reason: error.message }; renderAudioStatus({ state: "pending", reason: error.message }); }
    else renderAudioStatus({ state: "error", reason: error.message });
    showToast(error.message);
  }
});
$("#stopAudio").addEventListener("click", () => void audioHost.stop().catch((error) => showToast(error.message)));
$("#downloadAudioDiagnostics").addEventListener("click", () => {
  const context = audioHost.context;
  downloadJSON("goho-audio-diagnostics.json", {
    created_at: new Date().toISOString(),
    page: `${location.origin}${location.pathname}`,
    browser_user_agent: navigator.userAgent,
    browser_capabilities: {
      secure_context: Boolean(globalThis.isSecureContext),
      webassembly: Boolean(globalThis.WebAssembly),
      audio_context: Boolean(globalThis.AudioContext),
      audio_worklet_node: Boolean(globalThis.AudioWorkletNode),
      webusb: Boolean(navigator.usb)
    },
    handoff: {
      ready: audioHandoff.ready,
      local_test_only: Boolean(audioHandoff.localTest),
      source_commit: audioHandoff.manifest?.source?.source_commit || null,
      wasm_sha256: audioHandoff.manifest?.dsp?.sha256 || null,
      reason: audioHandoff.reason || null
    },
    audio: {
      started: audioHost.started,
      context_state: context?.state || latestAudioStatus.contextState || (latestAudioStatus.sampleRate ? "closed" : "not created"),
      ...latestAudioStatus
    },
    graph: {
      node_count: 1 + draft.chain_a.length + draft.chain_b.length + draft.post_merge.length,
      patch_valid: validateLocalDraft(draft).valid
    },
    webusb: {
      connected: Boolean(deviceIdentity),
      board_id: deviceIdentity?.board_id || null,
      protocol_version: deviceIdentity?.protocol_version || null
    },
    recent_events: audioDiagnosticEvents.slice()
  });
});

async function initialize() {
  try {
    const response = await fetch("./data/hardware_controls.json", { cache: "no-store" });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    registry = await response.json();
  } catch (error) { $("#hardwareValidation").textContent = `GOHO control registry failed to load: ${error.message}`; }
  moduleCatalogStatus = await loadGohoModuleCatalog();
  audioHandoff = await inspectAudioHandoff();
  if (moduleCatalogStatus.ready) {
    const runtimeVerified = Boolean(audioHandoff.ready
      && audioHandoff.manifest.module_catalog_version === moduleCatalogStatus.catalog.catalog_version);
    installModuleCatalog(moduleCatalogStatus.catalog, { runtimeVerified });
  }
  if (!audioHandoff.ready) renderAudioStatus({ state: "pending", reason: audioHandoff.reason });
  if (moduleCatalogStatus.ready) {
    $("#libraryRuntimeNotice").textContent = !audioHandoff.ready
      ? audioHandoff.reason
      : audioHandoff.localTest
        ? "Verified GOHO DSP is available for localhost testing only; public redistribution is not approved."
        : "Verified GOHO DSP is available in the browser runtime.";
  }
  const audioCatalogLabel = audioHandoff.ready
    ? (audioHandoff.localTest ? "localhost WASM test package" : "verified WASM handoff")
    : "WASM package pending";
  $("#libraryStatus").textContent = moduleCatalogStatus.ready
    ? `${moduleCatalogStatus.modules.length} catalog modules · ${moduleCatalogStatus.plannedModules.length} planned identities · ${audioCatalogLabel}`
    : `${MODULE_LIBRARY_STATUS.source} · ${moduleCatalogStatus.reason}`;
  render();
  await restoreGrantedDevice();
}

window.addEventListener("pagehide", () => { void audioHost.stop().catch(() => {}); });
void initialize();
