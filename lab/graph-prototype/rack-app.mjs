import "./structured-clone-compat.mjs?v=goho-web-online-011-cv-marbles-r04";
import {
  RACK_MODULES,
  RACK_MODULE_SPECS,
  RACK_CASE,
  RACK_STORAGE_KEY,
  LEGACY_RACK_STORAGE_KEYS,
  CUSTOM_UNIT_DEFINITIONS,
  RACK_BOOLEAN_PARAMETERS,
  getRackParameterSpec,
  addCustomProcessor,
  customPorts,
  connectCustomPorts,
  connectRackPorts,
  addRackModule,
  createDefaultRackPatch,
  migrateCustomDefinition,
  migrateRackPatch,
  createStereoDemoPatch,
  disconnectCustomConnection,
  disconnectRackConnection,
  moveCustomNode,
  moveRackModule,
  removeRackModule,
  removeCustomProcessor,
  resolveMasterRouting,
  setCustomParameter,
  setRackParameter,
  updateCustomDefinition,
  validateCustomDefinition,
  validateRackPatch,
} from "./rack-model.mjs?v=goho-web-online-011-cv-marbles-r03";
import { migrateDraft } from "./graph-model.mjs?v=goho-web-online-007-hardware-acceptance";
import { NODE_DEFINITIONS } from "./module-catalog.mjs?v=goho-web-online-007-hardware-acceptance";
import { parseWebPatch, restoreDraftFromWebPatch } from "./web-patch.mjs?v=goho-web-online-007-hardware-acceptance";
import { customDefinitionFromLegacyDesigner } from "./custom-graph-migration.mjs?v=goho-web-online-009-unified-graph";
import { layoutCustomGraph } from "./custom-graph-layout.mjs?v=goho-web-online-009-unified-graph";
import { compileRack011Bundle, rackRuntimeParameterId } from "./rack-runtime-011-bridge.mjs?v=20261121-cv-marbles-r03";
import { GohoRackAudioHost011 } from "./rack-audio-host-011.mjs?v=20261121-cv-marbles-r03";
import { modulePanelControlLayout, modulePanelSvg } from "./module-panels.mjs?v=goho-web-online-011-cv-marbles-r03";

const CUSTOM_STORAGE_KEY = "goho.online-modular.custom-definition.v1";
const CUSTOM_LIBRARY_KEY = "goho.online-modular.custom-definition-library.v1";
const LEGACY_DESIGNER_KEYS = ["goho.online-modular.web-patch.v3", "goho.online-modular.web-patch.v2", "goho.modular-graph.prototype.draft.v1"];
const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const clone = (value) => structuredClone(value);
const esc = (value) => String(value).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);

let rackControlTooltipTarget = null;
let rackControlTooltipPinned = false;
let rackControlTooltipTimer = 0;

function rackControlTooltipText(target) {
  const label = target?.dataset?.controlLabel;
  if (!label) return "";
  const value = target.matches?.("[data-rack-knob]")
    ? target.querySelector("output")?.textContent
    : target.matches?.("[data-rack-param]")
      ? target.parentElement?.querySelector("output")?.textContent
      : "";
  return value ? `${label} · ${value}` : label;
}

function showRackControlTooltip(target, event) {
  if (!target?.dataset?.controlLabel) return;
  const tooltip = $("#rackControlTooltip");
  if (!tooltip) return;
  rackControlTooltipTarget = target;
  tooltip.textContent = rackControlTooltipText(target);
  tooltip.classList.add("is-visible");
  const rect = tooltip.getBoundingClientRect();
  const left = Math.max(8, Math.min(event.clientX + 12, window.innerWidth - rect.width - 8));
  const top = Math.max(8, Math.min(event.clientY + 14, window.innerHeight - rect.height - 8));
  tooltip.style.left = `${left}px`;
  tooltip.style.top = `${top}px`;
  clearTimeout(rackControlTooltipTimer);
}

function hideRackControlTooltip(delay = 120) {
  if (rackControlTooltipPinned) return;
  clearTimeout(rackControlTooltipTimer);
  rackControlTooltipTimer = setTimeout(() => {
    $("#rackControlTooltip")?.classList.remove("is-visible");
    rackControlTooltipTarget = null;
  }, delay);
}

function releaseRackControlTooltip(event) {
  if (!rackControlTooltipPinned) return;
  rackControlTooltipPinned = false;
  const target = document.elementFromPoint(event.clientX, event.clientY)?.closest?.("[data-control-label]");
  if (target) showRackControlTooltip(target, event);
  else hideRackControlTooltip();
}

function loadRackPatch() {
  try {
    let stored = localStorage.getItem(RACK_STORAGE_KEY);
    let legacyKey = null;
    if (!stored) {
      legacyKey = LEGACY_RACK_STORAGE_KEYS.find((key) => localStorage.getItem(key));
      stored = legacyKey ? localStorage.getItem(legacyKey) : null;
    }
    if (stored) {
      const value = migrateRackPatch(JSON.parse(stored));
      const validation = validateRackPatch(value);
      if (validation.valid) {
        if (legacyKey) {
          const backupKey = `${legacyKey}.pre-cv-marbles`;
          if (!localStorage.getItem(backupKey)) localStorage.setItem(backupKey, stored);
          localStorage.setItem(RACK_STORAGE_KEY, JSON.stringify(value));
        }
        return { patch: value, note: legacyKey ? "Previous Rack Patch migrated to typed CV/Gate routing. Original storage preserved." : "Saved Rack Patch restored." };
      }
      return { patch: createDefaultRackPatch(), note: `Saved Rack Patch was not loaded: ${validation.errors[0]}. Original storage preserved.` };
    }
    const patch = createDefaultRackPatch();
    const customStored = localStorage.getItem(CUSTOM_STORAGE_KEY);
    if (customStored) {
      const custom = migrateCustomDefinition(JSON.parse(customStored));
      if (validateCustomDefinition(custom).valid) patch.pending_custom_definition = custom;
      if (JSON.stringify(custom) !== customStored) {
        const backupKey = `${CUSTOM_STORAGE_KEY}.pre-online010`;
        if (!localStorage.getItem(backupKey)) localStorage.setItem(backupKey, customStored);
      }
    }
    return { patch, note: "Empty System ready. Drag a module from the library into a 3U row." };
  } catch (error) {
    return { patch: createDefaultRackPatch(), note: `Local Rack data could not be read: ${error.message}` };
  }
}

const loaded = loadRackPatch();
let patch = loaded.patch;
let customDraft = null;
let customLibrary = [];
let customEditorMode = "cable";
let customSelectedNodeId = null;
let customHardwareState = window.gohoHardwareControlState || { connected: false, controlValues: {}, registry: null };
let lastCustomHardwareRegistry = null;
let customUndoStack = [];
let customRedoStack = [];
let customParameterEditStart = null;
let customSavedSnapshot = null;
let customImportNotice = "";
let pendingCable = null;
let cableGesture = null;
let hoveredCableTarget = null;
let moduleGesture = null;
let moduleInstallGesture = null;
let suppressLibraryClick = false;
let rackKnobGesture = null;
let rackKnobApplyTimer = 0;
let rackKnobLatestUpdate = null;
let rackKnobLastApplyAt = 0;
let rackKnobApplyInFlight = false;
const marblesAuxOpenModules = new Set();
let activeCustomModuleId = RACK_MODULES.custom.id;
let rackZoom = 1;
let customNodeGesture = null;
let suppressPortClick = false;
let toastTimer;
const cablePalette = ["#60d9d3", "#e2b864", "#a995ff", "#ef8baf"];

function loadCustomLibrary() {
  try {
    const stored = JSON.parse(localStorage.getItem(CUSTOM_LIBRARY_KEY) || "null");
    if (stored?.format === "goho.custom-definition-library" && stored.version === 1 && Array.isArray(stored.definitions)) return stored.definitions;
  } catch { /* Keep legacy entries intact and start with an empty library. */ }
  return [];
}

function persistCustomLibrary() {
  localStorage.setItem(CUSTOM_LIBRARY_KEY, JSON.stringify({ format: "goho.custom-definition-library", version: 1, definitions: customLibrary }));
}

function importLegacyDesignerData() {
  const failures = [];
  let changed = false;
  for (const key of LEGACY_DESIGNER_KEYS) {
    const raw = localStorage.getItem(key);
    if (!raw) continue;
    const backupKey = `${key}.pre-online009`;
    try { if (!localStorage.getItem(backupKey)) localStorage.setItem(backupKey, raw); }
    catch (error) { failures.push(key + ' backup copy: ' + error.message); }
    if (customLibrary.some((entry) => entry.sourceStorageKeys?.includes(key))) continue;
    try {
      const parsed = JSON.parse(raw);
      if (parsed?.format !== "goho.web-patch" && (!parsed?.source || !Array.isArray(parsed?.chain_a) || !Array.isArray(parsed?.chain_b))) {
        throw new Error("Stored value is not a recognized Designer Patch; the original data was left untouched.");
      }
      const draft = parsed?.format === "goho.web-patch"
        ? restoreDraftFromWebPatch(parseWebPatch(parsed))
        : migrateDraft(parsed);
      const definition = customDefinitionFromLegacyDesigner(draft, { sourceStorageKey: key });
      const existing = customLibrary.find((entry) => JSON.stringify(entry.legacyDraft) === JSON.stringify(draft));
      if (existing) existing.sourceStorageKeys = [...new Set([...(existing.sourceStorageKeys || []), key])];
      else customLibrary.push({
        id: definition.module_id,
        label: definition.label,
        definition,
        sourceStorageKeys: [key],
        sourceFormat: parsed?.format === "goho.web-patch" ? `web-patch-v${parsed.format_version}` : `local-draft-v${draft.local_draft_version}`,
        legacyDraft: clone(draft),
        importedAt: new Date().toISOString(),
      });
      changed = true;
    } catch (error) {
      failures.push(`${key}: ${error.message}`);
    }
  }
  if (changed) {
    try { persistCustomLibrary(); }
    catch (error) { failures.push(`Custom library storage: ${error.message}`); }
  }
  customImportNotice = failures.length
    ? `Some older patches need review before importing: ${failures.join(" · ")}`
    : "";
}

function renderCustomDefinitionSelect() {
  const select = $("#customDefinitionSelect");
  if (!select) return;
  const selected = select.value;
  select.innerHTML = `<option value="">Saved Custom…</option>${customLibrary.map((entry) => `<option value="${esc(entry.id)}">${esc(entry.label || entry.definition?.label || entry.id)}</option>`).join("")}`;
  if (customLibrary.some((entry) => entry.id === selected)) select.value = selected;
}

function renderCustomHistoryButtons() {
  $("#undoCustomGraph").disabled = customUndoStack.length === 0;
  $("#redoCustomGraph").disabled = customRedoStack.length === 0;
}

function setCustomDraft(next, { history = true, render = true, preview = true } = {}) {
  if (!customDraft || JSON.stringify(next) === JSON.stringify(customDraft)) return;
  if (history) {
    customUndoStack.push(clone(customDraft));
    if (customUndoStack.length > 80) customUndoStack.shift();
    customRedoStack.length = 0;
  }
  customDraft = next;
  if (!customDraft.nodes.some((node) => node.id === customSelectedNodeId)) {
    customSelectedNodeId = customDraft.nodes.find((node) => !["audio.input", "audio.output"].includes(node.type))?.id
      || customDraft.nodes[0]?.id || null;
  }
  renderCustomHistoryButtons();
  if (render) renderCustomEditor();
  if (preview) previewCustomDraft();
}

function restoreCustomHistory(from, to) {
  if (!from.length) return;
  to.push(clone(customDraft));
  customDraft = from.pop();
  if (!customDraft.nodes.some((node) => node.id === customSelectedNodeId)) {
    customSelectedNodeId = customDraft.nodes.find((node) => !["audio.input", "audio.output"].includes(node.type))?.id || customDraft.nodes[0]?.id || null;
  }
  customParameterEditStart = null;
  renderCustomHistoryButtons();
  renderCustomEditor();
  previewCustomDraft();
}

function toast(message) {
  const node = $("#toast");
  if (!node) return;
  node.textContent = message;
  node.classList.add("is-visible");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => node.classList.remove("is-visible"), 2400);
}

function saveStatus(message, state = "saved") {
  const status = $("#rackSaveState");
  status.textContent = message;
  status.dataset.state = state;
}

function commitRack(next, { persist = false } = {}) {
  const validation = validateRackPatch(next);
  if (!validation.valid) throw new Error(validation.errors[0]);
  patch = next;
  if (persist) localStorage.setItem(RACK_STORAGE_KEY, JSON.stringify(patch));
  saveStatus(persist ? "SAVED LOCALLY" : "UNSAVED CHANGES", persist ? "saved" : "dirty");
  renderRack();
  applyRackIfRunning();
}

function modulePort(moduleId, portId, direction, label, { x = 50, y = 50, enabled = true, title = "", kind = "audio.mono" } = {}) {
  const controlLabel = title || `${label} · ${direction} · ${kind}`;
  return `<button class="rack-port ${direction} kind-${esc(kind.replace(".", "-"))}${enabled ? "" : " is-pending"}" type="button" data-kind="rack" data-module-id="${esc(moduleId)}" data-port-id="${esc(portId)}" data-direction="${direction}" data-port-type="${esc(kind)}" data-control-label="${esc(controlLabel)}" style="left:${x}%;top:${y}%" aria-label="${direction} ${esc(label)}" title="${esc(controlLabel)}" ${enabled ? "" : "disabled"}><span class="port-jack"></span><span class="port-label">${esc(label)}</span></button>`;
}

function parameterControl(moduleId, key, label, min, max, step, value, format = (number) => Number(number).toFixed(2)) {
  return `<label class="rack-control"><span>${label}<output data-rack-value="${key}">${format(value)}</output></span><input type="range" data-rack-module="${moduleId}" data-rack-param="${key}" min="${min}" max="${max}" step="${step}" value="${value}" aria-label="${label}" /></label>`;
}

function renderRackModules() {
  const finishedModules = patch.modules.filter((module) => ![RACK_MODULES.custom.type, RACK_MODULES.master.type].includes(module.type));
  const customModules = patch.modules.filter((module) => module.type === RACK_MODULES.custom.type);
  const master = patch.modules.find((module) => module.type === RACK_MODULES.master.type);
  const viewValue = (module, key) => {
    if (key === "pitch") return Number(module.params[key]).toFixed(1);
    if (key === "freq") return `${Number(module.params[key]).toFixed(1)} st`;
    if (key === "engine") return String(Math.round(module.params[key]));
    if (key === "media") return ["TAPE", "CLEAN", "VINTAGE", "DIGITAL"][Math.round(module.params[key])];
    if (["tone", "t1", "t2", "width"].includes(key)) {
      const value = Number(module.params[key]);
      return `${value > 0 ? "+" : ""}${Math.round(value * 100)}%`;
    }
    return `${Math.round(Number(module.params[key]) * 100)}%`;
  };
  const panelModuleMarkup = (module) => {
    const design = modulePanelControlLayout(module.type);
    const spec = RACK_MODULE_SPECS[module.type];
    const pending = spec.runtime !== "ready";
    const knobs = design.knobs.map((knob) => {
      const parameter = getRackParameterSpec(module.type, knob.key);
      if (!parameter) return `<span class="panel-static-knob ${knob.size}" style="left:${knob.x}%;top:${knob.y}%" title="${esc(knob.label)} · not exposed by this Rack runtime" aria-hidden="true"></span>`;
      const { min, max, defaultValue: fallback, step } = parameter;
      const value = Number(module.params[knob.key] ?? fallback);
      const angle = -135 + (value - min) / (max - min) * 270;
      const valueLabel = module.type === "mutable.beads" ? giftKnobValueLabel(knob.key, value) : viewValue(module, knob.key);
      const diameterStyle = Number.isFinite(knob.diameter) && Number.isFinite(design.assetWidth)
        ? `width:${(knob.diameter * .82 / design.assetWidth * 100).toFixed(3)}%;`
        : "";
      const giftClass = module.type === "mutable.beads" ? " gift-rack-knob" : "";
      return `<button class="panel-knob ${knob.size}${giftClass}" type="button" data-rack-knob="${esc(module.id)}:${esc(knob.key)}" data-rack-module="${esc(module.id)}" data-rack-param="${esc(knob.key)}" data-control-label="${esc(knob.label)}" data-min="${min}" data-max="${max}" data-step="${step}" style="left:${knob.x}%;top:${knob.y}%;${diameterStyle}--knob-angle:${angle}deg" role="slider" aria-valuemin="${min}" aria-valuemax="${max}" aria-valuenow="${value}" aria-valuetext="${esc(valueLabel)}" aria-label="${esc(knob.label)}" title="${pending ? `${spec.label} DSP handoff pending` : knob.label}" ${pending ? "disabled" : ""}><output>${esc(valueLabel)}</output></button>`;
    }).join("");
    const giftReadout = module.type === "mutable.beads"
      ? `<output class="gift-panel-readout" data-gift-readout="${esc(module.id)}" aria-live="polite">${esc(giftRackReadoutMarkup(module))}</output>`
      : "";
    const panelScrews = design.screws.map((screw) => `<span class="panel-screw-cover" style="left:${screw.x}%;top:${screw.y}%" aria-hidden="true"></span>`).join("");
    const staticKnobs = design.staticKnobs.map((knob) => `<span class="panel-static-knob ${knob.size}" style="left:${knob.x}%;top:${knob.y}%" data-control-label="${esc(knob.label)}" title="${esc(knob.label)}"></span>`).join("");
    const panelButtons = design.buttons.map((button) => {
      const action = button.action;
      if (pending || !action) return `<span class="panel-static-button ${button.size}" style="left:${button.x}%;top:${button.y}%" data-control-label="${esc(button.label)} · not exposed by this Rack runtime" title="${esc(button.label)} · not exposed by this Rack runtime"></span>`;
      const actionAttributes = action.type === "toggle"
        ? `data-rack-toggle="${esc(module.id)}:${esc(action.parameter)}"`
        : action.type === "cycle"
          ? `data-rack-cycle="${esc(module.id)}:${esc(action.parameter)}"`
          : action.type === "trigger"
            ? `data-rack-trigger="${esc(module.id)}"`
          : `data-rack-set="${esc(module.id)}:${esc(action.parameter)}:${action.value}"`;
      const active = action.type === "toggle" ? Boolean(module.params[action.parameter])
        : action.type === "set" ? Number(module.params[action.parameter]) === Number(action.value) : false;
      const colorClass = button.color ? ` tone-${button.color}` : "";
      return `<button class="panel-static-button panel-control-button ${button.size}${colorClass}${active ? " is-active" : ""}" type="button" style="left:${button.x}%;top:${button.y}%" ${actionAttributes} data-control-label="${esc(button.label)}" aria-label="${esc(button.label)}" title="${esc(button.label)}"></button>`;
    }).join("");
    const indicators = design.indicators.map((indicator, index) => {
      const active = indicator.parameter && module.type === "mutable.plaits" && indicator.parameter === "engine"
        ? Number(module.params.engine) % 16 === indicator.value
        : indicator.parameter && module.type === "mutable.marbles"
          ? Number(module.params[indicator.parameter]) === indicator.value
          : module.type === "mutable.clouds" && index >= 1 && index <= 4
            ? Number(module.params.mode) === index - 1
            : module.type === "mutable.rings" && index < 3
              ? Number(module.params.model) % 3 === index
              : module.type === "mutable.warps" && index === 0
                ? Number(module.params.carrier_shape) > 0 : false;
      const bankClass = module.type === "mutable.plaits" ? ` bank-${Math.floor(Number(module.params.engine) / 8) % 3}` : "";
      const controlLabel = indicator.label || `Status LED ${index + 1}`;
      const tag = indicator.selectable && indicator.parameter ? "button" : "span";
      const selectableAttributes = tag === "button"
        ? `type="button" data-rack-set="${esc(module.id)}:${esc(indicator.parameter)}:${indicator.value}" aria-pressed="${active}" aria-label="${esc(controlLabel)}" title="${esc(controlLabel)}"`
        : `role="img" aria-label="${esc(controlLabel)}"`;
      return `<${tag} class="panel-static-led ${indicator.size}${indicator.color ? ` tone-${indicator.color}` : ""}${bankClass}${active ? " is-active" : ""}" style="left:${indicator.x}%;top:${indicator.y}%" data-control-label="${esc(controlLabel)}" ${selectableAttributes}></${tag}>`;
    }).join("");
    const jacks = design.jacks.map((jack) => {
      const active = !pending;
      return modulePort(module.id, jack.id, jack.direction, jack.label, {
        x: jack.x, y: jack.y, enabled: active, kind: `${jack.kind === "audio" ? "audio.mono" : jack.kind}`,
        title: active ? `${jack.label} · ${jack.direction} · ${jack.kind === "audio" ? (module.type === "mutable.beads" ? "stereo channel" : "mono audio") : jack.kind.toUpperCase()}` : `${spec.label} DSP handoff pending`,
      });
    }).join("");
    const engine = module.type === RACK_MODULES.plaits.type ? `<div class="module-model-controls" aria-label="Plaits model selection"><button type="button" style="left:42.6%;top:13.7%" data-rack-step="${esc(module.id)}:engine:-1" data-control-label="Previous Plaits engine" aria-label="Previous Plaits engine" title="Previous Plaits engine">−</button><button type="button" style="left:57.4%;top:13.7%" data-rack-step="${esc(module.id)}:engine:1" data-control-label="Next Plaits engine" aria-label="Next Plaits engine" title="Next Plaits engine">+</button></div>` : "";
    const auxiliaryMarkup = design.auxiliaryKnobs?.length ? (() => {
      const controls = design.auxiliaryKnobs.map((control) => {
        const parameter = getRackParameterSpec(module.type, control.key);
        if (!parameter) return "";
        const { min, max, step } = parameter;
        const value = Number(module.params[control.key] ?? parameter.defaultValue);
        const valueLabel = viewValue(module, control.key);
        return `<label class="marbles-aux-control" data-control-label="${esc(control.label)}"><span>${esc(control.label)}<output>${esc(valueLabel)}</output></span><input type="range" min="${min}" max="${max}" step="${step}" value="${value}" data-rack-module="${esc(module.id)}" data-rack-param="${esc(control.key)}" aria-label="${esc(control.label)}" /></label>`;
      }).join("");
      const open = marblesAuxOpenModules.has(module.id);
      return `<button class="rack-module-aux-toggle${open ? " is-open" : ""}" type="button" data-toggle-marbles-aux="${esc(module.id)}" data-control-label="Additional Marbles parameters" aria-expanded="${open}" aria-label="Additional Marbles parameters" title="Additional Marbles parameters">ALT</button>${open ? `<section class="marbles-aux-panel" aria-label="Additional Marbles parameters">${controls}</section>` : ""}`;
    })() : "";
    const remove = `<button class="rack-module-remove" type="button" data-remove-rack-module="${esc(module.id)}" aria-label="Remove ${esc(spec.label)}">×</button>`;
    const drag = `<div class="rack-module-drag-handle" data-module-drag="${esc(module.id)}" aria-label="Move ${esc(spec.label)}" title="Drag to move"></div>`;
    const state = pending ? `<div class="rack-runtime-pending">DSP HANDOFF PENDING</div>` : "";
    return `<article class="rack-module ${spec.key}-module${pending ? " is-pending" : ""}" data-module-id="${esc(module.id)}" data-module-type="${esc(module.type)}" data-module-row="${esc(module.row)}" style="--module-hp-start:${module.hp_start};--module-hp:${spec.hp}" aria-label="${esc(spec.fullName)} ${spec.hp} HP">
      <div class="rack-module-panel">${modulePanelSvg(module.type, module.id)}${panelScrews}${staticKnobs}${panelButtons}${indicators}${engine}${knobs}${giftReadout}${jacks}</div>${drag}${remove}${auxiliaryMarkup}${state}
    </article>`;
  };
  const customMarkup = customModules.map((custom) => {
    const count = custom.custom_definition.nodes.filter((node) => !["audio.input", "audio.output"].includes(node.type)).length;
    return `<article class="rack-module custom-module" data-module-id="${esc(custom.id)}" data-module-type="${esc(custom.type)}" data-module-row="${esc(custom.row)}" style="--module-hp-start:${custom.hp_start};--module-hp:${RACK_MODULE_SPECS[custom.type].hp}" aria-label="GOHO Custom 16 HP">
      <div class="rack-module-panel rack-module-custom"><div class="custom-faceplate-title">GOHO</div><div class="custom-faceplate-sub">CUSTOM · ${count} DSP</div><button class="rack-module-edit" type="button" data-edit-custom-module="${esc(custom.id)}">EDIT</button>${modulePort(custom.id, "in", "input", "IN", { x: 26, y: 86 })}${modulePort(custom.id, "out", "output", "OUT", { x: 74, y: 86 })}<div class="custom-faceplate-foot">STEREO MASTER PATH</div></div>
      <div class="rack-module-drag-handle" data-module-drag="${esc(custom.id)}" aria-label="Move GOHO Custom" title="Drag to move"></div><button class="rack-module-remove" type="button" data-remove-rack-module="${esc(custom.id)}" aria-label="Remove GOHO Custom">×</button>
    </article>`;
  }).join("");
  const routing = resolveMasterRouting(patch);
  const masterMarkup = master ? `<article class="rack-module master-module" data-module-id="${esc(master.id)}" data-module-type="${esc(master.type)}" data-module-row="1u" style="--module-hp-start:${RACK_CASE.masterHpStart};--module-hp:${RACK_MODULE_SPECS[master.type].hp}" aria-label="Fixed Stereo Master output">
    <div class="rack-module-panel"><div class="master-faceplate"><b>MASTER</b><small id="masterOutputText">${routing.state === "silent" ? "SILENT" : routing.state === "stereo" ? "STEREO" : "MONO · L/R"}</small><div class="master-inputs">${modulePort(master.id, "left", "input", "L", { x: 58, y: 51 })}${modulePort(master.id, "right", "input", "R", { x: 84, y: 51 })}</div><input class="master-volume" type="range" min="0" max="2" step="0.01" value="${master.params.volume}" data-rack-module="${master.id}" data-rack-param="volume" aria-label="Master Volume" /><output class="master-volume-value" id="masterVolumeValue">${Math.round(master.params.volume * 100)}%</output></div></div>
  </article>` : "";
  $("#rackModules").innerHTML = [...finishedModules.map(panelModuleMarkup), customMarkup, masterMarkup].filter(Boolean).join("");
  for (const button of $$("[data-add-rack-module]")) {
    const type = button.dataset.addRackModule;
    const spec = RACK_MODULE_SPECS[type];
    button.disabled = !spec || spec.runtime !== "ready";
    button.title = button.disabled ? `${spec?.label || type} is unavailable.` : "Click to install, or drag into either 3U row";
  }
  rackZoom = Number(patch.case?.zoom || 1);
  const rackBoard = $("#rackBoard");
  const hpUnitPx = 8 * rackZoom;
  const caseHeightHp = (RACK_CASE.hpPer3u * 2) + RACK_CASE.hpPer1u + (RACK_CASE.gapHp * 2);
  rackBoard.style.setProperty("--rack-hp-unit", `${hpUnitPx}px`);
  rackBoard.style.setProperty("--rack-3u-height", `${RACK_CASE.hpPer3u * hpUnitPx}px`);
  rackBoard.style.setProperty("--rack-1u-height", `${RACK_CASE.hpPer1u * hpUnitPx}px`);
  rackBoard.style.setProperty("--rack-gap", `${RACK_CASE.gapHp * hpUnitPx}px`);
  rackBoard.style.setProperty("--rack-case-height", `${caseHeightHp * hpUnitPx}px`);
  $("#rackZoomValue").textContent = `${Math.round(rackZoom * 100)}%`;
  $("#rackZoomOut").disabled = rackZoom <= 0.55;
  $("#rackZoomIn").disabled = rackZoom >= 1.5;
}

function rackPortPosition(port) {
  const boardRect = $("#rackBoard").getBoundingClientRect();
  const portRect = (port.querySelector(".port-jack") || port).getBoundingClientRect();
  return { x: portRect.left + portRect.width / 2 - boardRect.left, y: portRect.top + portRect.height / 2 - boardRect.top };
}

function cablePath(a, b, boardHeight, extraSlack = 0) {
  const distance = Math.hypot(b.x - a.x, b.y - a.y);
  const slack = Math.min(boardHeight * 0.55, boardHeight * 0.12 + distance * 0.2 + extraSlack);
  const midpointX = (a.x + b.x) / 2;
  const midpointY = (a.y + b.y) / 2 + slack;
  return `M ${a.x} ${a.y} Q ${midpointX} ${midpointY} ${b.x} ${b.y}`;
}

function cableColor(id) {
  let hash = 0;
  for (const character of id) hash = (hash * 31 + character.charCodeAt(0)) | 0;
  return cablePalette[(hash >>> 0) % cablePalette.length];
}

function cableHitMarkup(path, connectionAttribute) {
  return `<path class="rack-cable-hit" d="${path}" ${connectionAttribute} tabindex="0" role="button" aria-label="Unplug the nearest cable end; Delete removes the cable" />`;
}

function cableVisualMarkup(path, shadowPath, id, className = "") {
  const color = cableColor(id);
  return `<path class="rack-cable-shadow" d="${shadowPath}" aria-hidden="true" /><path class="rack-cable ${className}" d="${path}" style="stroke:${color}" aria-hidden="true" />`;
}

function cableLeadMarkup(from, to, color) {
  if (Math.hypot(to.x - from.x, to.y - from.y) < 1) return "";
  return `<path class="rack-cable-lead" d="M ${from.x} ${from.y} L ${to.x} ${to.y}" style="stroke:${color}" aria-hidden="true" />`;
}

function cablePlugMarkup(kind, id, side, position, color) {
  const direction = side === "from" ? "output" : "input";
  return `<circle class="rack-cable-plug-hit" cx="${position.x}" cy="${position.y}" r="8" data-cable-kind="${kind}" data-cable-id="${esc(id)}" data-cable-end="${side}" tabindex="0" role="button" aria-label="Unplug cable at ${direction} end" /><circle class="rack-cable-plug" cx="${position.x}" cy="${position.y}" r="6" style="stroke:${color}" aria-hidden="true" /><circle class="rack-cable-plug-core" cx="${position.x}" cy="${position.y}" r="2.2" style="fill:${color}" aria-hidden="true" />`;
}

function freePlugMarkup(kind, position, color) {
  return `<circle class="rack-cable-free-plug-hit" cx="${position.x}" cy="${position.y}" r="11" data-free-cable-kind="${kind}" tabindex="0" role="button" aria-label="Move loose cable end" /><circle class="rack-cable-free-plug" cx="${position.x}" cy="${position.y}" r="6" style="stroke:${color}" aria-hidden="true" />`;
}

function endpointKey(kind, endpoint) {
  const owner = kind === "rack" ? endpoint.module_id : endpoint.node_id;
  return `${kind}:${endpoint.direction}:${owner}:${endpoint.port_id}`;
}

function offsetCablePlug(point, other, index, count) {
  const dx = other.x - point.x;
  const dy = other.y - point.y;
  const distance = Math.hypot(dx, dy) || 1;
  const offset = 12 + index * 16;
  return { x: point.x - (dy / distance) * offset, y: point.y + (dx / distance) * offset };
}

function refFromPort(port, kind) {
  return kind === "rack"
    ? { module_id: port.dataset.moduleId, port_id: port.dataset.portId, direction: port.dataset.direction }
    : { node_id: port.dataset.nodeId, port_id: port.dataset.portId, direction: port.dataset.direction };
}

function portElement(kind, endpoint) {
  return kind === "rack"
    ? $(`#rackModules [data-module-id="${CSS.escape(endpoint.module_id)}"] [data-port-id="${CSS.escape(endpoint.port_id)}"]`)
    : $(`#customNodes [data-node-id="${CSS.escape(endpoint.node_id)}"] [data-port-id="${CSS.escape(endpoint.port_id)}"]`);
}

function portPosition(kind, endpoint) {
  const port = portElement(kind, endpoint);
  return port ? (kind === "rack" ? rackPortPosition(port) : customPortPosition(port)) : null;
}

function resolveCableTarget(target, kind) {
  const marker = target?.closest?.(`.rack-cable-plug-hit[data-cable-kind="${kind}"]`);
  if (marker) {
    const edges = kind === "rack" ? patch.connections : customDraft?.connections || [];
    const edge = edges.find((entry) => entry.id === marker.dataset.cableId);
    if (edge) {
      const side = marker.dataset.cableEnd;
      return { ...(side === "from" ? edge.from : edge.to), direction: side === "from" ? "output" : "input" };
    }
  }
  const port = target?.closest?.(kind === "rack" ? ".rack-port" : ".custom-port");
  return port ? refFromPort(port, kind) : null;
}

function rackTargetAtPoint(clientX, clientY) {
  const stack = document.elementsFromPoint?.(clientX, clientY)
    || [document.elementFromPoint(clientX, clientY)].filter(Boolean);
  for (const element of stack) {
    const port = element.closest?.(".rack-port");
    if (port && !port.disabled) return refFromPort(port, "rack");
    const target = resolveCableTarget(element, "rack");
    if (target) return target;
  }
  return null;
}

function nearestCableEnd(kind, edgeId, point, maxDistance = 38) {
  const edges = kind === "rack" ? patch.connections : customDraft?.connections || [];
  const edge = edges.find((entry) => entry.id === edgeId);
  if (!edge) return null;
  const output = { ...edge.from, direction: "output" };
  const input = { ...edge.to, direction: "input" };
  const outputPosition = portPosition(kind, output);
  const inputPosition = portPosition(kind, input);
  if (!outputPosition || !inputPosition) return null;
  const outputDistance = Math.hypot(point.x - outputPosition.x, point.y - outputPosition.y);
  const inputDistance = Math.hypot(point.x - inputPosition.x, point.y - inputPosition.y);
  if (Math.min(outputDistance, inputDistance) > maxDistance) return null;
  return outputDistance <= inputDistance ? "from" : "to";
}

function cableAtInput(kind, target) {
  const edges = kind === "rack" ? patch.connections : customDraft?.connections || [];
  return edges.find((entry) => kind === "rack"
    ? entry.to.module_id === target.module_id && entry.to.port_id === target.port_id
    : entry.to.node_id === target.node_id && entry.to.port_id === target.port_id);
}

function detachCableAtInput(kind, target, point) {
  const edge = cableAtInput(kind, target);
  return edge ? detachCableEnd(kind, edge.id, "to", point) : false;
}

function clearPendingCable(kind, message = "Cable removed.") {
  if (!pendingCable || (kind && pendingCable.kind !== kind)) return;
  const oldKind = pendingCable.kind;
  pendingCable = null;
  hoveredCableTarget = null;
  cableGesture = null;
  if (oldKind === "rack") drawCables();
  else drawCustomCables();
  if (message) toast(message);
}

function suppressNextRackPortClick() {
  suppressPortClick = true;
  setTimeout(() => { suppressPortClick = false; }, 0);
}

function temporaryCableMarkup(path, shadowPath, id, className = "") {
  const color = cableColor(id);
  return `<path class="rack-cable-shadow temporary-shadow" d="${shadowPath}" aria-hidden="true" /><path class="rack-cable temporary ${className}" d="${path}" style="stroke:${color}" aria-hidden="true" />`;
}

function sizeCableLayers(board, ...layers) {
  const rect = board.getBoundingClientRect();
  const width = board.classList.contains("is-designer") ? Math.max(rect.width, board.scrollWidth) : rect.width;
  const height = board.classList.contains("is-designer") ? Math.max(rect.height, board.scrollHeight) : rect.height;
  for (const svg of layers) {
    svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
    svg.setAttribute("width", width);
    svg.setAttribute("height", height);
  }
  return { ...rect, width, height };
}

function boardPoint(board, event) {
  const rect = board.getBoundingClientRect();
  return { x: event.clientX - rect.left + board.scrollLeft, y: event.clientY - rect.top + board.scrollTop };
}

function syncCableFeedback(board, source = null, target = hoveredCableTarget) {
  const kind = board.id === "rackBoard" ? "rack" : "custom";
  const active = pendingCable?.kind === kind ? pendingCable.fixed : source;
  const targetRef = target instanceof Element ? resolveCableTarget(target, kind) : target;
  for (const port of board.querySelectorAll(".rack-port, .custom-port")) {
    const ref = refFromPort(port, kind);
    const matches = (candidate) => candidate && (kind === "rack"
      ? candidate.module_id === ref.module_id && candidate.port_id === ref.port_id
      : candidate.node_id === ref.node_id && candidate.port_id === ref.port_id);
    port.classList.toggle("is-armed", Boolean(matches(active)));
    port.classList.toggle("is-drop-target", Boolean(matches(targetRef)));
  }
}

function drawCables() {
  const board = $("#rackBoard");
  const hitLayer = $("#rackCables");
  const visualLayer = $("#rackCableVisuals");
  const plugLayer = $("#rackCablePlugs");
  if (!board || !hitLayer || !visualLayer || !plugLayer) return;
  const rect = sizeCableLayers(board, hitLayer, visualLayer, plugLayer);
  const hits = [];
  const visuals = [];
  const plugs = [];
  const records = patch.connections.map((edge) => {
    const from = { ...edge.from, direction: "output" };
    const to = { ...edge.to, direction: "input" };
    return { edge, from, to, fromPos: portPosition("rack", from), toPos: portPosition("rack", to) };
  }).filter((record) => record.fromPos && record.toPos);
  const counts = new Map();
  const indices = new Map();
  for (const record of records) {
    for (const endpoint of [record.from, record.to]) {
      const key = endpointKey("rack", endpoint);
      counts.set(key, (counts.get(key) || 0) + 1);
    }
  }
  for (const record of records) {
    const { edge, from, to, fromPos, toPos } = record;
    const fromKey = endpointKey("rack", from);
    const toKey = endpointKey("rack", to);
    const fromIndex = indices.get(fromKey) || 0;
    const toIndex = indices.get(toKey) || 0;
    indices.set(fromKey, fromIndex + 1);
    indices.set(toKey, toIndex + 1);
    const fromPlug = offsetCablePlug(fromPos, toPos, fromIndex, counts.get(fromKey));
    const toPlug = offsetCablePlug(toPos, fromPos, toIndex, counts.get(toKey));
    const path = cablePath(fromPlug, toPlug, rect.height);
    const color = cableColor(edge.id);
    hits.push(cableHitMarkup(path, `data-rack-connection="${esc(edge.id)}"`));
    visuals.push(cableVisualMarkup(path, cablePath(fromPlug, toPlug, rect.height, 18), edge.id, edge.to.module_id === RACK_MODULES.master.id ? "to-master" : ""));
    visuals.push(cableLeadMarkup(fromPos, fromPlug, color), cableLeadMarkup(toPos, toPlug, color));
    plugs.push(cablePlugMarkup("rack", edge.id, "from", fromPlug, color), cablePlugMarkup("rack", edge.id, "to", toPlug, color));
  }
  if (pendingCable?.kind === "rack") {
    const fixed = portPosition("rack", pendingCable.fixed);
    const cursor = pendingCable.point || fixed;
    if (fixed && cursor) {
      const from = pendingCable.fixed.direction === "output" ? fixed : cursor;
      const to = pendingCable.fixed.direction === "output" ? cursor : fixed;
      const color = cableColor(pendingCable.id);
      visuals.push(temporaryCableMarkup(cablePath(from, to, rect.height), cablePath(from, to, rect.height, 18), pendingCable.id));
      plugs.push(freePlugMarkup("rack", cursor, color));
    }
  }
  hitLayer.innerHTML = hits.join("");
  visualLayer.innerHTML = visuals.join("");
  plugLayer.innerHTML = plugs.join("");
  syncCableFeedback(board);
}

function renderConnections() {
  const routing = resolveMasterRouting(patch);
  const stateLabel = { silent: "SILENT", "mono-copy": "MONO · COPIED TO L/R", stereo: "STEREO · INDEPENDENT L/R" }[routing.state];
  $("#masterRouteState").textContent = stateLabel;
  if ($("#masterOutputText")) $("#masterOutputText").textContent = stateLabel;
  $("#rackConnectionList").innerHTML = patch.connections.length ? patch.connections.map((edge) => {
    const fromModule = patch.modules.find((module) => module.id === edge.from.module_id);
    const toModule = patch.modules.find((module) => module.id === edge.to.module_id);
    const fromLabel = `${RACK_MODULE_SPECS[fromModule.type]?.label || fromModule.type} ${edge.from.port_id.toUpperCase()}`;
    const toLabel = `${RACK_MODULE_SPECS[toModule.type]?.label || toModule.type} ${edge.to.port_id.toUpperCase()}`;
    return `<div class="rack-connection-row"><span>${esc(fromLabel)} <b>→</b> ${esc(toLabel)}</span><button type="button" data-remove-rack-cable="${esc(edge.id)}" aria-label="Remove ${esc(fromLabel)} to ${esc(toLabel)}">×</button></div>`;
  }).join("") : `<div class="empty-route">No connected audio path.</div>`;
  $("#rackPatchPreview").textContent = JSON.stringify(patch, null, 2);
}

function renderRack() {
  renderRackModules();
  renderConnections();
  const status = $("#rackAudioState");
  const routing = resolveMasterRouting(patch);
  const playable = patch.modules.some((module) => module.type !== RACK_MODULES.master.type)
    && routing.state !== "silent";
  $("#rackStartAudio").disabled = status?.dataset.ready !== "true" || status?.dataset.started === "true" || !playable;
  updateRackAudioDetails();
  requestAnimationFrame(() => drawCables());
}

function updateRackAudioDetails() {
  const status = $("#rackAudioState");
  const details = $("#rackAudioDetails");
  const routing = resolveMasterRouting(patch);
  const playable = patch.modules.some((module) => module.type !== RACK_MODULES.master.type)
    && routing.state !== "silent";
  if (!playable) {
    details.textContent = "Empty or unpatched System · install a module and connect audio to Master.";
    return;
  }
  if (status.dataset.started === "true") {
    details.textContent = status.dataset.contextState
      ? `${status.dataset.details} · AudioContext ${status.dataset.contextState}`
      : status.dataset.details;
    return;
  }
  details.textContent = status.dataset.ready === "true"
    ? "Patch connected · click Start Audio."
    : `Patch connected · ${status.dataset.details || "Checking Rack DSP…"}`;
}

function rackRowAt(clientY) {
  for (const row of ["top", "1u", "bottom"]) {
    const rect = $(`[data-rack-row="${row}"]`).getBoundingClientRect();
    if (clientY >= rect.top && clientY <= rect.bottom) return row;
  }
  return null;
}

function rackHpAt(clientX, widthHp) {
  const rect = $("#rackBoard").getBoundingClientRect();
  const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
  return Math.max(0, Math.min(RACK_CASE.hp - widthHp, Math.round(ratio * RACK_CASE.hp - widthHp / 2)));
}

function installRackModule(type, row = "top", hpStart = 0) {
  try {
    const next = addRackModule(patch, type, { row, hpStart });
    if (type === RACK_MODULES.custom.type && patch.pending_custom_definition) {
      next.modules.find((module) => module.type === type).custom_definition = migrateCustomDefinition(patch.pending_custom_definition);
      delete next.pending_custom_definition;
    }
    commitRack(next);
    saveStatus("UNSAVED CHANGES", "dirty");
    return true;
  } catch (error) {
    toast(error.message);
    return false;
  }
}

function setRackZoom(value) {
  const next = clone(patch);
  next.case.zoom = Math.max(0.55, Math.min(1.5, Math.round(Number(value) * 100) / 100));
  patch = next;
  rackZoom = next.case.zoom;
  saveStatus("UNSAVED CHANGES", "dirty");
  renderRack();
}

function fitRackZoom() {
  const available = $("#rackBoardViewport").clientWidth - 8;
  setRackZoom(Math.min(1.5, available / (RACK_CASE.hp * 8)));
}

function knobValueLabel(parameter, value) {
  return parameter === "pitch" ? Number(value).toFixed(1) : parameter === "engine" ? String(Math.round(value)) : `${Math.round(Number(value) * 100)}%`;
}

const GIFT_KNOB_LABELS = Object.freeze({
  freq: "FREQ",
  tone: "TONE",
  env: "ENV",
  position: "POS",
  size: "SIZE",
  density: "DENS",
  t1: "T1",
  wet_dry: "W/D",
  width: "WIDTH",
  t2: "T2",
  feedback: "FB",
  reverb: "REVB",
});

let giftRackReadoutState = null;

function giftKnobValueLabel(parameter, value) {
  const number = Number(value);
  if (parameter === "freq") return `${number >= 0 ? "+" : ""}${number.toFixed(1)} ST`;
  if (["tone", "t1", "width", "t2"].includes(parameter)) return `${number >= 0 ? "+" : ""}${Math.round(number * 100)}%`;
  return `${Math.round(number * 100)}%`;
}

function giftKnobReadoutText(parameter, value) {
  return `${GIFT_KNOB_LABELS[parameter] || parameter.toUpperCase()}  ${giftKnobValueLabel(parameter, value)}`;
}

function giftRackReadoutMarkup(module) {
  return giftRackReadoutState?.moduleId === module.id
    ? giftKnobReadoutText(giftRackReadoutState.parameter, giftRackReadoutState.value)
    : "GIFT · READY";
}

function setGiftRackReadout(moduleId, parameter, value) {
  giftRackReadoutState = { moduleId, parameter, value };
  const readout = $(`[data-gift-readout="${CSS.escape(moduleId)}"]`);
  if (readout) readout.textContent = giftKnobReadoutText(parameter, value);
}

function setVisibleRackKnob(moduleId, parameter, value) {
  const knob = $(`[data-rack-knob="${CSS.escape(moduleId)}:${CSS.escape(parameter)}"]`);
  if (!knob) return;
  const min = Number(knob.dataset.min);
  const max = Number(knob.dataset.max);
  knob.style.setProperty("--knob-angle", `${-135 + (value - min) / (max - min) * 270}deg`);
  knob.setAttribute("aria-valuenow", String(value));
  const isGift = Boolean(knob.closest(".gift-module"));
  const valueLabel = isGift ? giftKnobValueLabel(parameter, value) : knobValueLabel(parameter, value);
  knob.setAttribute("aria-valuetext", valueLabel);
  knob.querySelector("output").textContent = valueLabel;
  if (isGift) setGiftRackReadout(moduleId, parameter, value);
}

function editRackKnob(moduleId, parameter, value) {
  try {
    patch = setRackParameter(patch, moduleId, parameter, value);
    const normalized = patch.modules.find((module) => module.id === moduleId).params[parameter];
    setVisibleRackKnob(moduleId, parameter, normalized);
    saveStatus("UNSAVED CHANGES", "dirty");
    renderConnections();
    queueLiveRackKnobApply(moduleId, parameter, normalized);
  } catch (error) { toast(error.message); }
}

function customPort(node, direction, portId, label = portId.toUpperCase()) {
  return `<button class="custom-port ${direction}" type="button" data-kind="custom" data-node-id="${esc(node.id)}" data-port-id="${esc(portId)}" data-direction="${direction}" aria-label="${direction} ${esc(label)}"><span class="port-jack"></span><span class="port-label">${esc(label)}</span></button>`;
}

function customControls(node) {
  const control = (key, label, min, max, step, value, format) => `<label class="custom-parameter"><span>${label}<output data-custom-value="${esc(node.id)}:${key}">${format(value)}</output></span><input type="range" min="${min}" max="${max}" step="${step}" value="${value}" data-custom-node="${esc(node.id)}" data-custom-param="${key}" aria-label="${label}" /></label>`;
  if (node.type === "oscillator.basic") return `<div class="custom-control">${control("frequency_hz", "FREQUENCY", 20, 2000, 1, node.params.frequency_hz, (value) => `${Math.round(value)} Hz`)}<label class="custom-parameter"><span>WAVEFORM</span><select data-custom-node="${esc(node.id)}" data-custom-param="waveform" aria-label="Oscillator waveform"><option value="sine" ${node.params.waveform === "sine" ? "selected" : ""}>Sine</option></select></label></div>`;
  if (node.type === "filter.lowpass") return `<div class="custom-control">${control("cutoff_hz", "CUTOFF", 20, 20000, 1, node.params.cutoff_hz, (value) => `${Math.round(value)} Hz`)}${control("resonance", "RESONANCE", 0, 1, 0.01, node.params.resonance, (value) => Number(value).toFixed(2))}</div>`;
  if (node.type === "reverb.goho") return `<div class="custom-control">${control("mix", "MIX", 0, 1, 0.01, node.params.mix, (value) => `${Math.round(value * 100)}%`)}${control("decay", "DECAY", 0, 1, 0.01, node.params.decay, (value) => Number(value).toFixed(2))}</div>`;
  if (node.type === "gain.volume") return `<div class="custom-control">${control("gain", "GAIN", 0, 4, 0.01, node.params.gain, (value) => `${Number(value).toFixed(2)}×`)}</div>`;
  if (node.type === "mixer.average") return `<div class="custom-control">${control("inputs", "INPUTS", 2, 8, 1, node.params.inputs, (value) => String(value))}<small class="mixer-note">AVERAGE · MONO</small></div>`;
  return "";
}

function customNodeSummary(node) {
  if (node.type === "filter.lowpass") return `${Math.round(node.params.cutoff_hz)} Hz · RES ${Number(node.params.resonance).toFixed(2)}`;
  if (node.type === "reverb.goho") return `MIX ${Math.round(node.params.mix * 100)}% · DECAY ${Number(node.params.decay).toFixed(2)}`;
  if (node.type === "gain.volume") return `${Number(node.params.gain).toFixed(2)}× GAIN`;
  if (node.type === "oscillator.basic") return `${Math.round(node.params.frequency_hz)} Hz · ${String(node.params.waveform).toUpperCase()}`;
  if (node.type === "mixer.average") return `${Number(node.params.inputs)} INPUT · AVERAGE`;
  return node.type === "audio.input" ? "FROM RACK INPUT" : "TO RACK OUTPUT";
}

function customIncomingEdge(definition, nodeId, portId = "in") {
  return definition.connections.find((edge) => edge.to.node_id === nodeId && edge.to.port_id === portId) || null;
}

function traceCustomUpstream(definition, targetNodeId, targetPortId) {
  const nodeById = new Map(definition.nodes.map((node) => [node.id, node]));
  const nodes = [];
  const edgeIds = [];
  let edge = customIncomingEdge(definition, targetNodeId, targetPortId);
  let sourceId = null;
  for (let steps = 0; edge && steps < definition.nodes.length; steps++) {
    edgeIds.push(edge.id);
    const parent = nodeById.get(edge.from.node_id);
    if (!parent) break;
    if (["audio.input", "oscillator.basic"].includes(parent.type)) {
      sourceId = parent.id;
      break;
    }
    nodes.push(parent);
    edge = customIncomingEdge(definition, parent.id);
  }
  return { sourceId, nodes: nodes.reverse(), edgeIds: edgeIds.reverse() };
}

function traceCustomForward(definition, startNodeId) {
  const nodeById = new Map(definition.nodes.map((node) => [node.id, node]));
  const nodes = [];
  const edgeIds = [];
  let currentId = startNodeId;
  let reachedOutput = false;
  for (let steps = 0; steps < definition.nodes.length; steps++) {
    const outgoing = definition.connections.filter((edge) => edge.from.node_id === currentId && edge.from.port_id === "out");
    if (outgoing.length !== 1) break;
    const edge = outgoing[0];
    edgeIds.push(edge.id);
    const next = nodeById.get(edge.to.node_id);
    if (!next) break;
    if (next.type === "audio.output") { reachedOutput = true; break; }
    if (next.type === "mixer.average") return { nodes, edgeIds, mixer: next, reachedOutput: false };
    nodes.push(next);
    currentId = next.id;
  }
  return { nodes, edgeIds, mixer: null, reachedOutput };
}

function customDesignerTopology(definition) {
  const mixers = definition.nodes.filter((node) => node.type === "mixer.average");
  if (mixers.length === 1) {
    const mixer = mixers[0];
    const branches = ["in1", "in2"].map((portId) => traceCustomUpstream(definition, mixer.id, portId));
    const sourceId = branches.find((branch) => branch.sourceId)?.sourceId || null;
    const post = traceCustomForward(definition, mixer.id);
    return { sourceId, lanes: branches.map((branch) => branch.nodes), branchEdges: branches.map((branch) => branch.edgeIds), post: post.nodes, postEdges: post.edgeIds, mixer, linearEdges: [], valid: Boolean(sourceId && post.reachedOutput) };
  }
  if (mixers.length > 1) return { sourceId: null, lanes: [[], []], branchEdges: [[], []], post: [], postEdges: [], mixer: null, linearEdges: [], valid: false };
  const sources = definition.nodes.filter((node) => ["audio.input", "oscillator.basic"].includes(node.type));
  for (const source of sources) {
    const path = traceCustomForward(definition, source.id);
    if (path.reachedOutput) return { sourceId: source.id, lanes: [path.nodes, []], branchEdges: [path.edgeIds, []], post: [], postEdges: [], mixer: null, linearEdges: path.edgeIds, valid: true };
  }
  return { sourceId: sources[0]?.id || null, lanes: [[], []], branchEdges: [[], []], post: [], postEdges: [], mixer: null, linearEdges: [], valid: false };
}

function rackOscillatorOptions() {
  const options = [];
  for (const module of patch.modules) {
    if ([RACK_MODULES.custom.type, RACK_MODULES.master.type].includes(module.type)) continue;
    const spec = RACK_MODULE_SPECS[module.type];
    if (spec?.runtime !== "ready") continue;
    for (const [portId, signalType] of Object.entries(spec?.outputs || {})) {
      if (signalType === "audio.mono") options.push({ module, portId, label: `${spec.label} · ${portId.toUpperCase()}` });
    }
  }
  return options;
}

function renderCustomDesignerLayout() {
  const layout = customDesignerTopology(customDraft);
  const sourceNode = customDraft.nodes.find((node) => node.id === layout.sourceId);
  const inputEdge = patch.connections.find((edge) => edge.to.module_id === activeCustomModuleId && edge.to.port_id === "in");
  const options = rackOscillatorOptions();
  const sourceSelect = $("#customOscSource");
  sourceSelect.innerHTML = `<option value="">Select OSC source</option>${options.map((option) => {
    const value = JSON.stringify([option.module.id, option.portId]);
    const selected = inputEdge?.from.module_id === option.module.id && inputEdge?.from.port_id === option.portId;
    return `<option value="${esc(value)}" ${selected ? "selected" : ""}>${esc(option.label)}</option>`;
  }).join("")}`;
  sourceSelect.disabled = !sourceNode || sourceNode.type !== "audio.input" || !options.length;
  const selectedOption = options.find((option) => option.module.id === inputEdge?.from.module_id && option.portId === inputEdge?.from.port_id);
  $("#customDesignerSourceName").textContent = sourceNode?.type === "oscillator.basic"
    ? "INTERNAL GOHO OSC"
    : selectedOption?.label || "RACK INPUT NOT CONNECTED";

  const renderLane = (lane, name) => {
    const container = $(`[data-custom-effects="${name}"]`);
    const nodes = lane || [];
    container.innerHTML = nodes.length ? nodes.map((node) => `<article class="custom-designer-effect${node.id === customSelectedNodeId ? " is-selected" : ""}" data-select-custom-node="${esc(node.id)}" tabindex="0">
      <span class="custom-effect-symbol">${node.type === "filter.lowpass" ? "F" : node.type === "reverb.goho" ? "R" : node.type === "gain.volume" ? "G" : node.type === "mixer.average" ? "Σ" : "∿"}</span>
      <span class="custom-effect-info"><b>${esc(node.label)}</b><small>${esc(customNodeSummary(node))}</small></span>
      <button type="button" class="custom-node-remove" data-remove-custom-node="${esc(node.id)}" aria-label="Remove ${esc(node.label)}">×</button>
    </article>`).join("") : `<div class="custom-lane-empty">EMPTY EFFECT CHAIN</div>`;
    const count = $(`[data-custom-lane-count="${name}"]`);
    if (count) count.textContent = String(nodes.length);
  };
  renderLane(layout.lanes[0], "a");
  renderLane(layout.lanes[1], "b");
  renderLane(layout.post, "post");
  $(".custom-designer-post").hidden = !layout.mixer;
  $(".custom-designer-merge").dataset.active = String(Boolean(layout.mixer));
  $(".custom-designer-merge b").textContent = layout.mixer ? "MERGE · AVERAGE" : "MERGE · STANDBY";
  $(".custom-designer-output").textContent = layout.valid ? "CUSTOM AUDIO OUT" : "USE CABLE VIEW TO REPAIR ROUTING";
  $(".custom-designer-layout").dataset.valid = String(layout.valid);
}

function connectCustomRoute(definition, sourceId, processors, target) {
  let next = definition;
  let from = { node_id: sourceId, port_id: "out" };
  for (const node of processors) {
    next = connectCustomPorts(next, from, { node_id: node.id, port_id: "in" });
    from = { node_id: node.id, port_id: "out" };
  }
  return connectCustomPorts(next, from, target);
}

function addCustomDesignerEffect(laneName, type) {
  if (!customDraft || !["filter.lowpass", "reverb.goho", "gain.volume"].includes(type)) return;
  const topology = customDesignerTopology(customDraft);
  if (!topology.valid || !topology.sourceId) return toast("This graph needs repair in Cable View before using the two-lane layout.");
  if (laneName === "post" && !topology.mixer) return toast("Add an effect to Chain B first to activate the merge and post-effects row.");

  try {
    const before = topology;
    let next = addCustomProcessor(customDraft, type);
    const addedNode = next.nodes.find((node) => !customDraft.nodes.some((existing) => existing.id === node.id));
    if (!addedNode) throw new Error("Could not create the effect module.");

    if (!before.mixer && laneName === "b") {
      next = addCustomProcessor(next, "mixer.average");
      const mixer = next.nodes.find((node) => node.type === "mixer.average");
      next.connections = next.connections.filter((edge) => !before.linearEdges.includes(edge.id));
      next = connectCustomRoute(next, before.sourceId, before.lanes[0], { node_id: mixer.id, port_id: "in1" });
      next = connectCustomRoute(next, before.sourceId, [addedNode], { node_id: mixer.id, port_id: "in2" });
      next = connectCustomPorts(next, { node_id: mixer.id, port_id: "out" }, { node_id: "audio-out", port_id: "in" });
    } else if (before.mixer && (laneName === "a" || laneName === "b")) {
      const index = laneName === "a" ? 0 : 1;
      next.connections = next.connections.filter((edge) => !before.branchEdges[index].includes(edge.id));
      next = connectCustomRoute(next, before.sourceId, [...before.lanes[index], addedNode], { node_id: before.mixer.id, port_id: index === 0 ? "in1" : "in2" });
    } else if (before.mixer && laneName === "post") {
      next.connections = next.connections.filter((edge) => !before.postEdges.includes(edge.id));
      next = connectCustomRoute(next, before.mixer.id, [...before.post, addedNode], { node_id: "audio-out", port_id: "in" });
    } else if (!before.mixer && laneName === "a") {
      next.connections = next.connections.filter((edge) => !before.linearEdges.includes(edge.id));
      next = connectCustomRoute(next, before.sourceId, [...before.lanes[0], addedNode], { node_id: "audio-out", port_id: "in" });
    }

    customSelectedNodeId = addedNode.id;
    setCustomDraft(next);
  } catch (error) {
    toast(`Could not add effect: ${error.message}`);
  }
}

function renderCustomNodes() {
  const board = $("#customBoard");
  const container = $("#customNodes");
  const inDesigner = customEditorMode === "designer";
  const layout = inDesigner ? layoutCustomGraph(customDraft, { direction: "vertical" }) : null;
  board.classList.toggle("is-designer", Boolean(layout));
  board.dataset.view = customEditorMode;
  const layoutOffsetX = layout ? Math.max(0, (board.clientWidth - layout.width) / 2) : 0;
  if (layout) {
    container.style.width = `${Math.max(layout.width, board.clientWidth)}px`;
    container.style.height = `${layout.height}px`;
    board.style.setProperty("--designer-columns", layout.columns);
    board.style.setProperty("--designer-rows", layout.rows);
  } else {
    container.style.removeProperty("width");
    container.style.removeProperty("height");
  }
  container.innerHTML = customDraft.nodes.map((node) => {
    const fixed = node.type === "audio.input" || node.type === "audio.output";
    const selected = inDesigner && node.id === customSelectedNodeId ? " is-selected" : "";
    const inputs = customPorts(node, "inputs").map((port) => port.id);
    const outputs = customPorts(node, "outputs").map((port) => port.id);
    const portLabel = (id) => id === "in" && node.type === "audio.output" ? "AUDIO OUT" : id === "out" && node.type === "audio.input" ? "AUDIO IN" : id;
    const ports = `<div class="custom-port-list inputs">${inputs.map((id) => customPort(node, "input", id, portLabel(id))).join("")}</div><div class="custom-port-list outputs">${outputs.map((id) => customPort(node, "output", id, portLabel(id))).join("")}</div>`;
    const remove = fixed ? "" : `<button class="custom-node-remove" type="button" data-remove-custom-node="${esc(node.id)}" aria-label="Remove ${esc(node.label)}">×</button>`;
    const position = layout?.positions.get(node.id) || node.position;
    const displayPosition = layout ? { x: position.x + layoutOffsetX, y: position.y } : position;
    return `<article class="custom-node${fixed ? " fixed-boundary" : ""}${selected}" data-node-id="${esc(node.id)}" ${inDesigner ? `data-select-custom-node="${esc(node.id)}" tabindex="0"` : ""} style="--node-x:${layout ? `${displayPosition.x}px` : `${position.x}%`};--node-y:${layout ? `${displayPosition.y}px` : `${position.y}%`}">
      <header class="custom-node-head" ${fixed || layout ? "" : `data-custom-node-drag="${esc(node.id)}"`}><span class="module-grip">${fixed ? "◎" : "⠿"}</span><b>${esc(node.label)}</b>${remove}</header>
      ${inDesigner ? `<div class="designer-node-summary">${esc(customNodeSummary(node))}</div>` : customControls(node)}
      <footer>${ports}</footer>
    </article>`;
  }).join("");
}

function renderCustomDesignerPanels() {
  const inDesigner = customEditorMode === "designer";
  const library = $("#customModuleLibrary");
  const inspector = $("#customNodeInspector");
  library.hidden = true;
  inspector.hidden = !inDesigner;
  $("#customBoard").hidden = inDesigner;
  $("#customDesignerLayout").hidden = !inDesigner;
  $("#customWorkbench").classList.toggle("is-designer", inDesigner);
  $("#customEditorView").dataset.mode = customEditorMode;
  if (!inDesigner) return;
  renderCustomDesignerLayout();
  renderCustomHardwareControls();
  const node = customDraft.nodes.find((entry) => entry.id === customSelectedNodeId);
  if (!node) {
    $("#customSelectedType").textContent = "—";
    $("#customInspectorBody").innerHTML = "<p>Select a DSP unit to edit its parameters.</p>";
    return;
  }
  $("#customSelectedType").textContent = node.label.toUpperCase();
  if (["audio.input", "audio.output"].includes(node.type)) {
    $("#customInspectorBody").innerHTML = `<div class="custom-inspector-boundary"><b>${esc(node.label)}</b><p>${esc(customNodeSummary(node))}. This boundary stays fixed in the Custom module.</p></div>`;
  } else {
    $("#customInspectorBody").innerHTML = `<div class="inspector-unit"><div><strong>${esc(node.label)}</strong><small>${esc(customNodeSummary(node))}</small></div><button class="node-delete" type="button" data-remove-custom-node="${esc(node.id)}" aria-label="Remove ${esc(node.label)}">×</button></div>${customControls(node)}`;
  }
}

function customHardwareTargets() {
  const targets = [];
  for (const node of customDraft?.nodes || []) {
    for (const [parameterId, range] of Object.entries(CUSTOM_UNIT_DEFINITIONS[node.type]?.params || {})) {
      if (Array.isArray(range) && typeof range[0] === "number" && typeof range[1] === "number") {
        targets.push({ node, parameterId, min: range[0], max: range[1] });
      }
    }
  }
  return targets;
}

function renderCustomHardwareControls() {
  const state = customHardwareState || {};
  const controls = (state.registry || lastCustomHardwareRegistry)?.potentiometers || [];
  const values = state.controlValues || {};
  const mappings = customDraft?.hardware_mappings || [];
  const connected = Boolean(state.connected);
  $("#customHardwareState").textContent = connected ? String(state.identity?.board_id || "GOHO CONNECTED").toUpperCase() : "DISCONNECTED";
  $("#connectCustomHardware").hidden = connected;
  $("#disconnectCustomHardware").hidden = !connected;
  const options = customHardwareTargets().map(({ node, parameterId }) => {
    const key = JSON.stringify([node.id, parameterId]);
    return { key, label: node.label + " · " + parameterId.replaceAll("_", " ").toUpperCase() };
  });
  if (!controls.length) {
    $("#customHardwareControls").innerHTML = "<p class=\"custom-hardware-empty\">Physical control registry unavailable.</p>";
    return;
  }
  $("#customHardwareControls").innerHTML = controls.map((control) => {
    const raw = Number(values[control.control_id]);
    const normalized = Number.isFinite(raw) ? Math.max(0, Math.min(1, raw)) : null;
    const mapping = mappings.find((entry) => entry.control_id === control.control_id);
    const selectedKey = mapping ? JSON.stringify([mapping.node_id, mapping.parameter_id]) : "";
    const valueText = connected && normalized !== null ? Math.round(normalized * 100) + "%" : "—";
    const dialAngle = normalized === null ? -135 : -135 + normalized * 270;
    const selectOptions = options.map((option) => "<option value=\"" + esc(option.key) + "\"" + (option.key === selectedKey ? " selected" : "") + ">" + esc(option.label) + "</option>").join("");
    return "<article class=\"custom-hardware-knob\"><div class=\"custom-hardware-knob-top\"><span class=\"custom-hardware-dial\" style=\"--dial-angle:" + dialAngle + "deg\"><i></i></span><span><b>" + esc(control.physical_label) + "</b><small>" + valueText + "</small></span></div><select data-custom-hardware-map=\"" + esc(control.control_id) + "\" aria-label=\"Map " + esc(control.physical_label) + " to a Custom DSP parameter\"><option value=\"\">UNMAPPED</option>" + selectOptions + "</select></article>";
  }).join("");
}

function normalizedHardwareParameter(node, parameterId, normalized) {
  const range = CUSTOM_UNIT_DEFINITIONS[node.type]?.params?.[parameterId];
  if (!Array.isArray(range) || typeof range[0] !== "number" || typeof range[1] !== "number") return null;
  const t = Math.max(0, Math.min(1, Number(normalized)));
  const min = range[0];
  const max = range[1];
  if ((parameterId === "cutoff_hz" || parameterId === "frequency_hz") && min > 0 && max > min) return min * (max / min) ** t;
  const value = min + (max - min) * t;
  return parameterId === "inputs" ? Math.round(value) : value;
}

function applyPhysicalControlsToCustom(state) {
  customHardwareState = state || { connected: false, controlValues: {}, registry: null };
  if (customHardwareState.registry) lastCustomHardwareRegistry = customHardwareState.registry;
  if (customDraft && customHardwareState.connected) {
    let next = customDraft;
    let changed = false;
    for (const mapping of customDraft.hardware_mappings || []) {
      const value = customHardwareState.controlValues?.[mapping.control_id];
      const node = next.nodes.find((entry) => entry.id === mapping.node_id);
      if (!node || !Number.isFinite(Number(value))) continue;
      const mapped = normalizedHardwareParameter(node, mapping.parameter_id, Number(value));
      if (!Number.isFinite(mapped) || Math.abs(Number(node.params[mapping.parameter_id]) - mapped) < 0.0005) continue;
      next = setCustomParameter(next, mapping.node_id, mapping.parameter_id, mapped);
      changed = true;
    }
    if (changed) {
      customDraft = next;
      if (customEditorMode === "designer" && !$("#customEditorView").hidden) renderCustomEditor();
      previewCustomDraft();
    }
  }
  if (customDraft && customEditorMode === "designer" && !$("#customEditorView").hidden) renderCustomHardwareControls();
}

window.addEventListener("goho:hardware-control-state", (event) => {
  applyPhysicalControlsToCustom(event.detail);
});

function customPortPosition(port) {
  const boardRect = $("#customBoard").getBoundingClientRect();
  const portRect = (port.querySelector(".port-jack") || port).getBoundingClientRect();
  const board = $("#customBoard");
  return { x: portRect.left + portRect.width / 2 - boardRect.left + board.scrollLeft, y: portRect.top + portRect.height / 2 - boardRect.top + board.scrollTop };
}

function drawCustomCables() {
  const board = $("#customBoard");
  const hitLayer = $("#customCables");
  const visualLayer = $("#customCableVisuals");
  const plugLayer = $("#customCablePlugs");
  if (!board || !hitLayer || !visualLayer || !plugLayer || !customDraft) return;
  const rect = sizeCableLayers(board, hitLayer, visualLayer, plugLayer);
  const hits = [];
  const visuals = [];
  const plugs = [];
  const records = customDraft.connections.map((edge) => {
    const from = { ...edge.from, direction: "output" };
    const to = { ...edge.to, direction: "input" };
    return { edge, from, to, fromPos: portPosition("custom", from), toPos: portPosition("custom", to) };
  }).filter((record) => record.fromPos && record.toPos);
  const counts = new Map();
  const indices = new Map();
  for (const record of records) {
    for (const endpoint of [record.from, record.to]) {
      const key = endpointKey("custom", endpoint);
      counts.set(key, (counts.get(key) || 0) + 1);
    }
  }
  for (const record of records) {
    const { edge, from, to, fromPos, toPos } = record;
    const fromKey = endpointKey("custom", from);
    const toKey = endpointKey("custom", to);
    const fromIndex = indices.get(fromKey) || 0;
    const toIndex = indices.get(toKey) || 0;
    indices.set(fromKey, fromIndex + 1);
    indices.set(toKey, toIndex + 1);
    const fromPlug = offsetCablePlug(fromPos, toPos, fromIndex, counts.get(fromKey));
    const toPlug = offsetCablePlug(toPos, fromPos, toIndex, counts.get(toKey));
    const path = cablePath(fromPlug, toPlug, rect.height);
    const color = cableColor(edge.id);
    hits.push(cableHitMarkup(path, `data-custom-connection="${esc(edge.id)}"`));
    visuals.push(cableVisualMarkup(path, cablePath(fromPlug, toPlug, rect.height, 18), edge.id, "custom-cable"));
    visuals.push(cableLeadMarkup(fromPos, fromPlug, color), cableLeadMarkup(toPos, toPlug, color));
    plugs.push(cablePlugMarkup("custom", edge.id, "from", fromPlug, color), cablePlugMarkup("custom", edge.id, "to", toPlug, color));
  }
  if (pendingCable?.kind === "custom") {
    const fixed = portPosition("custom", pendingCable.fixed);
    const cursor = pendingCable.point || fixed;
    if (fixed && cursor) {
      const from = pendingCable.fixed.direction === "output" ? fixed : cursor;
      const to = pendingCable.fixed.direction === "output" ? cursor : fixed;
      const color = cableColor(pendingCable.id);
      visuals.push(temporaryCableMarkup(cablePath(from, to, rect.height), cablePath(from, to, rect.height, 18), pendingCable.id, "custom-cable"));
      plugs.push(freePlugMarkup("custom", cursor, color));
    }
  }
  hitLayer.innerHTML = hits.join("");
  visualLayer.innerHTML = visuals.join("");
  plugLayer.innerHTML = plugs.join("");
  syncCableFeedback(board);
}

function showCustomValidation(message, valid = false) {
  const node = $("#customValidation");
  node.textContent = message;
  node.dataset.valid = String(valid);
}

function renderCustomEditor() {
  renderCustomNodes();
  renderCustomDesignerPanels();
  for (const button of $$("[data-custom-view]")) button.setAttribute("aria-pressed", String(button.dataset.customView === customEditorMode));
  renderCustomDefinitionSelect();
  renderCustomHistoryButtons();
  const notice = $("#customMigrationNotice");
  if (notice) {
    notice.textContent = customImportNotice;
    notice.hidden = !customImportNotice;
  }
  const result = validateCustomDefinition(customDraft);
  if (!result.valid) showCustomValidation(result.errors[0], false);
  else {
    try {
      compileRack011Bundle(updateCustomDefinition(patch, customDraft, activeCustomModuleId));
      showCustomValidation("Graph valid · RACK-011 DSP preview available.", true);
    } catch (error) {
      showCustomValidation(`Graph valid · editable; live DSP awaits the unified Runtime: ${error.message}`, false);
    }
  }
  if (customEditorMode === "cable") requestAnimationFrame(() => drawCustomCables());
}

function openCustomEditor({ mode = "cable", definition = null, moduleId = null } = {}) {
  if (pendingCable) { toast("Reconnect or remove the loose cable first."); return; }
  const target = patch.modules.find((module) => module.id === moduleId) || patch.modules.find((module) => module.type === RACK_MODULES.custom.type);
  if (!target) return toast("Install GOHO Custom before opening its editor.");
  activeCustomModuleId = target.id;
  customDraft = clone(definition || target.custom_definition);
  customEditorMode = mode;
  customSelectedNodeId = customDraft.nodes.find((node) => !["audio.input", "audio.output"].includes(node.type))?.id
    || customDraft.nodes[0]?.id || null;
  customUndoStack = [];
  customRedoStack = [];
  customParameterEditStart = null;
  customSavedSnapshot = JSON.stringify(customDraft);
  cableGesture = null;
  $("#rackView").hidden = true;
  $("#customEditorView").hidden = false;
  renderCustomEditor();
}

function closeCustomEditor() {
  if (pendingCable?.kind === "custom") { toast("Reconnect or remove the loose cable first."); return; }
  applyRackIfRunning(patch);
  customDraft = null;
  $("#customEditorView").hidden = true;
  $("#rackView").hidden = false;
  cableGesture = null;
  renderRack();
}

function connectRack(from, to) {
  try {
    const same = patch.connections.find((edge) => edge.to.module_id === to.module_id && edge.to.port_id === to.port_id
      && edge.from.module_id === from.module_id && edge.from.port_id === from.port_id);
    if (same) {
      pendingCable = null;
      hoveredCableTarget = null;
      drawCables();
      return true;
    }
    const replacedInput = patch.connections.some((edge) => edge.to.module_id === to.module_id && edge.to.port_id === to.port_id);
    const next = connectRackPorts(patch, from, to, { replaceInput: true });
    pendingCable = null;
    hoveredCableTarget = null;
    commitRack(next);
    toast(replacedInput ? "Input cable replaced." : "Audio cable connected.");
    return true;
  } catch (error) { toast(error.message); return false; }
}

function connectCustom(from, to) {
  try {
    const next = connectCustomPorts(customDraft, from, to, { replaceInput: true });
    setCustomDraft(next, { preview: false });
    pendingCable = null;
    hoveredCableTarget = null;
    previewCustomDraft();
    toast("Audio cable connected.");
    return true;
  } catch (error) { toast(error.message); return false; }
}

function connectPendingCable(kind, target) {
  if (!pendingCable || pendingCable.kind !== kind || !target) return false;
  if (target.direction !== pendingCable.freeDirection) {
    toast("Connect one output to one input.");
    return false;
  }
  const from = pendingCable.fixed.direction === "output" ? pendingCable.fixed : target;
  const to = pendingCable.fixed.direction === "input" ? pendingCable.fixed : target;
  const modelFrom = kind === "rack" ? { module_id: from.module_id, port_id: from.port_id } : { node_id: from.node_id, port_id: from.port_id };
  const modelTo = kind === "rack" ? { module_id: to.module_id, port_id: to.port_id } : { node_id: to.node_id, port_id: to.port_id };
  return kind === "rack" ? connectRack(modelFrom, modelTo) : connectCustom(modelFrom, modelTo);
}

function startNewCable(kind, source, point) {
  if (source.direction !== "output") return false;
  pendingCable = { kind, fixed: source, freeDirection: "input", id: `pending-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`, point };
  hoveredCableTarget = null;
  if (kind === "rack") drawCables();
  else drawCustomCables();
  return true;
}

function detachCableEnd(kind, edgeId, side, point) {
  const edges = kind === "rack" ? patch.connections : customDraft?.connections || [];
  const edge = edges.find((entry) => entry.id === edgeId);
  if (!edge) return false;
  const detachedFrom = side === "from";
  const fixed = detachedFrom
    ? { ...edge.to, direction: "input" }
    : { ...edge.from, direction: "output" };
  pendingCable = {
    kind,
    fixed,
    freeDirection: detachedFrom ? "output" : "input",
    id: edge.id,
    point,
  };
  hoveredCableTarget = null;
  if (kind === "rack") {
    commitRack(disconnectRackConnection(patch, edgeId));
    toast("Cable unplugged.");
  }
  else {
    setCustomDraft(disconnectCustomConnection(customDraft, edgeId));
    toast("Cable unplugged.");
  }
  return true;
}

function updateRackControl(input) {
  try {
    const next = setRackParameter(patch, input.dataset.rackModule, input.dataset.rackParam, Number(input.value));
    patch = next;
    const out = input.parentElement?.querySelector("output") || $(`[data-rack-value="${CSS.escape(input.dataset.rackParam)}"]`);
    if (out) out.textContent = input.dataset.rackParam === "pitch" ? Number(input.value).toFixed(1) : Number(input.value).toFixed(2);
    if (input.dataset.rackParam === "volume") $("#masterVolumeValue").textContent = `${Math.round(Number(input.value) * 100)}%`;
    saveStatus("UNSAVED CHANGES", "dirty");
    renderConnections();
    if (input.closest(".marbles-aux-panel")) queueLiveRackKnobApply(input.dataset.rackModule, input.dataset.rackParam, next.modules.find((module) => module.id === input.dataset.rackModule).params[input.dataset.rackParam]);
    else applyRackIfRunning(next);
  } catch (error) { toast(error.message); }
}

function openHardwareLab() {
  if (pendingCable) { toast("Reconnect or remove the loose cable first."); return; }
  $("#rackShell").hidden = true;
  $(".shell").hidden = false;
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function openRackView() {
  if (pendingCable) { toast("Reconnect or remove the loose cable first."); return; }
  $(".shell").hidden = true;
  $("#rackShell").hidden = false;
  customDraft = null;
  $("#customEditorView").hidden = true;
  $("#rackView").hidden = false;
  renderRack();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

customLibrary = loadCustomLibrary();
importLegacyDesignerData();
renderCustomDefinitionSelect();
$("#rackValidation").textContent = loaded.note;
renderRack();

function renderRackAudioStatus({ state, details, ready, started, contextState }) {
  const status = $("#rackAudioState");
  status.dataset.state = state;
  status.dataset.ready = String(Boolean(ready));
  status.dataset.started = String(Boolean(started));
  status.dataset.details = details;
  status.dataset.contextState = contextState || "";
  $(".runtime-indicator").dataset.state = state;
  status.textContent = ({
    checking: "CHECKING RACK DSP",
    unavailable: "RACK DSP UNAVAILABLE",
    ready: "RACK DSP READY",
    starting: "STARTING RACK AUDIO",
    running: "RACK AUDIO RUNNING",
    error: "RACK AUDIO ERROR",
  })[state] || "RACK AUDIO";
  updateRackAudioDetails();
  const routing = resolveMasterRouting(patch);
  const hasPlayablePath = patch.modules.some((module) => module.type !== RACK_MODULES.master.type)
    && routing.state !== "silent";
  $("#rackStartAudio").disabled = !ready || started || state === "starting" || !hasPlayablePath;
  $("#rackStopAudio").disabled = !started;
}

const rackAudioHost = new GohoRackAudioHost011({ onStatus: renderRackAudioStatus });

function applyRackIfRunning(candidatePatch = patch) {
  if (!rackAudioHost?.started) return;
  if (!candidatePatch.modules.some((module) => module.type !== RACK_MODULES.master.type)) {
    rackAudioHost.stop().then(() => toast("The Rack is empty. Audio stopped."));
    return;
  }
  try { compileRack011Bundle(candidatePatch); }
  catch (error) {
    showCustomValidation("Graph saved · current Rack Runtime cannot run this topology: " + error.message, false);
    return;
  }
  rackAudioHost.applyPatch(candidatePatch).catch((error) => toast(`Rack DSP update failed: ${error.message}`));
}

function flushLiveRackKnobApply() {
  clearTimeout(rackKnobApplyTimer);
  rackKnobApplyTimer = 0;
  if (!rackKnobLatestUpdate || !rackAudioHost?.started || !rackAudioHost.controller) return;
  if (rackKnobApplyInFlight) return;
  const update = rackKnobLatestUpdate;
  rackKnobLatestUpdate = null;
  rackKnobApplyInFlight = true;
  rackKnobLastApplyAt = performance.now();
  rackAudioHost.controller.setParameter(update.moduleId,
    rackRuntimeParameterId(update.moduleType, update.parameter), update.value)
    .catch((error) => {
      if (/BUSY/i.test(error.message || "")) {
        if (!rackKnobLatestUpdate) rackKnobLatestUpdate = update;
      } else {
        toast(`Rack DSP parameter update failed: ${error.message}`);
      }
    })
    .finally(() => {
      rackKnobApplyInFlight = false;
      if (rackKnobLatestUpdate && rackAudioHost?.started) {
        rackKnobApplyTimer = setTimeout(flushLiveRackKnobApply, 12);
      }
    });
}

function queueLiveRackKnobApply(moduleId, parameter, value) {
  if (!rackAudioHost?.started) return;
  const moduleType = patch.modules.find((module) => module.id === moduleId)?.type;
  rackKnobLatestUpdate = { moduleId, moduleType, parameter, value };
  const remaining = Math.max(0, 16 - (performance.now() - rackKnobLastApplyAt));
  if (remaining === 0) {
    flushLiveRackKnobApply();
  } else if (!rackKnobApplyTimer) {
    rackKnobApplyTimer = setTimeout(flushLiveRackKnobApply, remaining);
  }
}

function previewCustomDraft() {
  if (!customDraft || !validateCustomDefinition(customDraft).valid) return;
  try {
    const candidate = updateCustomDefinition(patch, customDraft, activeCustomModuleId);
    compileRack011Bundle(candidate);
    if (rackAudioHost?.started) {
      showCustomValidation("Valid Graph · applying to the running Rack Runtime…", true);
      rackAudioHost.applyPatch(candidate).then(() => showCustomValidation("Valid Graph · DSP update acknowledged.", true))
        .catch((error) => showCustomValidation("DSP update was rejected; previous audio remains active. " + error.message, false));
    }
  } catch (error) { showCustomValidation("Graph remains an editable draft; current Runtime cannot play it. " + error.message, false); }
}

$("#rackStartAudio").addEventListener("click", async () => {
  try {
    await rackAudioHost.start(patch);
  } catch (error) {
    toast(`Could not start Rack audio: ${error.message}`);
  }
});

$("#rackStopAudio").addEventListener("click", async () => {
  await rackAudioHost.stop();
});

renderRackAudioStatus({ state: "checking", details: "Verifying GOHO Rack 011 runtime assets…", ready: false, started: false });
void rackAudioHost.inspect();

$("#saveRack").addEventListener("click", () => {
  if (pendingCable?.kind === "rack") { toast("Reconnect or remove the loose cable before saving."); return; }
  const validation = validateRackPatch(patch);
  if (!validation.valid) { toast(validation.errors[0]); return; }
  try {
    localStorage.setItem(RACK_STORAGE_KEY, JSON.stringify(patch));
    saveStatus("SAVED LOCALLY", "saved");
    $("#rackValidation").textContent = "Rack Patch and Custom snapshot saved in this browser.";
    toast("Rack Patch saved.");
  } catch (error) { toast(`Could not save Rack Patch: ${error.message}`); }
});

$("#loadStereoDemo").addEventListener("click", () => {
  if (pendingCable?.kind === "rack") clearPendingCable("rack", null);
  try {
    commitRack(createStereoDemoPatch(patch));
    toast("Stereo Demo loaded. Plaits AUX is connected to Master R.");
  } catch (error) {
    toast(`Could not load Stereo Demo: ${error.message}`);
  }
});
$("#openHardwareLab").addEventListener("click", openHardwareLab);
$("#returnRackView").addEventListener("click", openRackView);
$("#backToRack").addEventListener("click", closeCustomEditor);
$("#rackZoomOut").addEventListener("click", () => setRackZoom(rackZoom - 0.1));
$("#rackZoomIn").addEventListener("click", () => setRackZoom(rackZoom + 0.1));
$("#rackZoomFit").addEventListener("click", fitRackZoom);

$("#rackView").addEventListener("pointerdown", (event) => {
  const item = event.target.closest("[data-add-rack-module]");
  if (!item || event.button !== 0) return;
  moduleInstallGesture = { pointerId: event.pointerId, type: item.dataset.addRackModule, startX: event.clientX, startY: event.clientY, moved: false, item };
  item.classList.add("is-dragging");
  try { item.setPointerCapture(event.pointerId); } catch { /* Document handlers continue the drag. */ }
});

document.addEventListener("pointermove", (event) => {
  if (!moduleInstallGesture || moduleInstallGesture.pointerId !== event.pointerId) return;
  moduleInstallGesture.moved ||= Math.hypot(event.clientX - moduleInstallGesture.startX, event.clientY - moduleInstallGesture.startY) > 10;
  const row = moduleInstallGesture.moved ? rackRowAt(event.clientY) : null;
  for (const zone of $$(".rack-row")) zone.classList.toggle("is-drop-hover", zone.dataset.rackRow === row && row !== "1u");
});

document.addEventListener("pointerup", (event) => {
  if (!moduleInstallGesture || moduleInstallGesture.pointerId !== event.pointerId) return;
  const gesture = moduleInstallGesture;
  moduleInstallGesture = null;
  gesture.item.classList.remove("is-dragging");
  for (const zone of $$(".rack-row")) zone.classList.remove("is-drop-hover");
  const releaseTarget = document.elementFromPoint(event.clientX, event.clientY);
  const releasedOnItem = releaseTarget && (releaseTarget === gesture.item || gesture.item.contains(releaseTarget));
  if (!gesture.moved || releasedOnItem) return;
  suppressLibraryClick = true;
  setTimeout(() => { suppressLibraryClick = false; }, 0);
  const row = rackRowAt(event.clientY);
  if (row === "1u") { toast("3U modules cannot be installed in the 1U row."); return; }
  if (!row) { toast("Drop the module into the upper or lower 3U row."); return; }
  const spec = RACK_MODULE_SPECS[gesture.type];
  if (!spec) return;
  const hpStart = rackHpAt(event.clientX, spec.hp);
  installRackModule(gesture.type, row, hpStart);
});

document.addEventListener("pointercancel", (event) => {
  if (!moduleInstallGesture || moduleInstallGesture.pointerId !== event.pointerId) return;
  moduleInstallGesture.item.classList.remove("is-dragging");
  moduleInstallGesture = null;
  for (const zone of $$(".rack-row")) zone.classList.remove("is-drop-hover");
});

$("#rackModules").addEventListener("input", (event) => {
  if (event.target.matches("[data-rack-param]")) updateRackControl(event.target);
});
$("#rackView").addEventListener("click", (event) => {
  const item = event.target.closest("[data-add-rack-module]");
  if (!item) return;
  if (suppressLibraryClick) {
    suppressLibraryClick = false;
    event.preventDefault();
    return;
  }
  installRackModule(item.dataset.addRackModule, "top", 0);
});
$("#rackModules").addEventListener("click", (event) => {
  const auxiliaryToggle = event.target.closest("[data-toggle-marbles-aux]");
  if (auxiliaryToggle) {
    const moduleId = auxiliaryToggle.dataset.toggleMarblesAux;
    if (marblesAuxOpenModules.has(moduleId)) marblesAuxOpenModules.delete(moduleId);
    else marblesAuxOpenModules.add(moduleId);
    renderRack();
    return;
  }
  const toggle = event.target.closest("[data-rack-toggle]");
  if (toggle) {
    const [moduleId, parameter] = toggle.dataset.rackToggle.split(":");
    const module = patch.modules.find((entry) => entry.id === moduleId);
    if (module && (RACK_BOOLEAN_PARAMETERS[module.type] || []).includes(parameter)) {
      commitRack(setRackParameter(patch, moduleId, parameter, !module.params[parameter]));
    }
    return;
  }
  const trigger = event.target.closest("[data-rack-trigger]");
  if (trigger) {
    const moduleId = trigger.dataset.rackTrigger;
    if (!rackAudioHost.started || !rackAudioHost.controller) {
      toast("Start Rack Audio before triggering GIFT.");
    } else {
      rackAudioHost.controller.triggerModule(moduleId).catch((error) => toast(error.message));
    }
    return;
  }
  const cycle = event.target.closest("[data-rack-cycle]");
  if (cycle) {
    const [moduleId, parameter] = cycle.dataset.rackCycle.split(":");
    const module = patch.modules.find((entry) => entry.id === moduleId);
    const range = module && getRackParameterSpec(module.type, parameter);
    if (module && range) {
      const { min: minimum, max: maximum } = range;
      const nextValue = Number(module.params[parameter]) >= maximum ? minimum : Number(module.params[parameter]) + 1;
      commitRack(setRackParameter(patch, moduleId, parameter, nextValue));
    }
    return;
  }
  const set = event.target.closest("[data-rack-set]");
  if (set) {
    const [moduleId, parameter, rawValue] = set.dataset.rackSet.split(":");
    commitRack(setRackParameter(patch, moduleId, parameter, Number(rawValue)));
    return;
  }
  const step = event.target.closest("[data-rack-step]");
  if (step) {
    const [moduleId, parameter, rawDelta] = step.dataset.rackStep.split(":");
    const module = patch.modules.find((entry) => entry.id === moduleId);
    if (module) {
      const range = getRackParameterSpec(module.type, parameter);
      const delta = Number(rawDelta);
      const nextValue = range
        ? range.min + ((Number(module.params[parameter]) - range.min + delta % (range.max - range.min + 1) + (range.max - range.min + 1)) % (range.max - range.min + 1))
        : module.params[parameter] + delta;
      commitRack(setRackParameter(patch, moduleId, parameter, nextValue));
      return;
    }
  }
  const remove = event.target.closest("[data-remove-rack-module]");
  if (remove) {
    if (pendingCable?.kind === "rack") clearPendingCable("rack");
    try { commitRack(removeRackModule(patch, remove.dataset.removeRackModule)); }
    catch (error) { toast(error.message); }
    return;
  }
  const edit = event.target.closest("[data-edit-custom-module]");
  if (edit) openCustomEditor({ moduleId: edit.dataset.editCustomModule });
});
$("#rackModules").addEventListener("change", (event) => {
  if (!event.target.matches("[data-rack-param]")) return;
  updateRackControl(event.target);
  if (event.target.closest(".marbles-aux-panel")) flushLiveRackKnobApply();
  renderRack();
});

$("#rackBoard").addEventListener("click", (event) => {
  if (suppressPortClick) { suppressPortClick = false; return; }
  const port = event.target.closest(".rack-port");
  if (port) {
    const target = refFromPort(port, "rack");
    if (pendingCable?.kind === "rack") {
      const sameFixed = pendingCable.fixed.module_id === target.module_id && pendingCable.fixed.port_id === target.port_id && pendingCable.fixed.direction === target.direction;
      if (!sameFixed) connectPendingCable("rack", target);
    } else if (target.direction === "output") startNewCable("rack", target, boardPoint($("#rackBoard"), event));
    else if (!detachCableAtInput("rack", target, boardPoint($("#rackBoard"), event))) toast("Start from an output jack.");
    drawCables();
    return;
  }
  if (pendingCable?.kind === "rack" && !event.target.closest(".rack-module,button,input")) clearPendingCable("rack", "Loose cable removed.");
});
$("#rackBoard").addEventListener("keydown", (event) => {
  const knob = event.target.closest("[data-rack-knob]");
  if (knob && ["ArrowUp", "ArrowRight", "ArrowDown", "ArrowLeft", "Home", "End"].includes(event.key)) {
    const [moduleId, parameter] = knob.dataset.rackKnob.split(":");
    const module = patch.modules.find((entry) => entry.id === moduleId);
    if (!module) return;
    const min = Number(knob.dataset.min);
    const max = Number(knob.dataset.max);
    const step = Number(knob.dataset.step);
    const multiplier = event.shiftKey ? 10 : 1;
    const nextValue = event.key === "Home" ? min : event.key === "End" ? max
      : module.params[parameter] + ((["ArrowUp", "ArrowRight"].includes(event.key) ? 1 : -1) * step * multiplier);
    editRackKnob(moduleId, parameter, Math.max(min, Math.min(max, nextValue)));
    applyRackIfRunning();
    event.preventDefault();
    return;
  }
  const plug = event.target.closest('.rack-cable-plug-hit[data-cable-kind="rack"]');
  if (plug && ["Enter", " "].includes(event.key)) {
    const edge = patch.connections.find((entry) => entry.id === plug.dataset.cableId);
    const endpoint = edge && (plug.dataset.cableEnd === "from" ? { ...edge.from, direction: "output" } : { ...edge.to, direction: "input" });
    detachCableEnd("rack", plug.dataset.cableId, plug.dataset.cableEnd, endpoint ? portPosition("rack", endpoint) : { x: 0, y: 0 });
    event.preventDefault();
    return;
  }
  const cable = event.target.closest("[data-rack-connection]");
  if (cable && ["Delete", "Backspace", "Enter"].includes(event.key)) {
    commitRack(disconnectRackConnection(patch, cable.dataset.rackConnection));
    event.preventDefault();
  }
});
$("#rackConnectionList").addEventListener("click", (event) => {
  const button = event.target.closest("[data-remove-rack-cable]");
  if (button) commitRack(disconnectRackConnection(patch, button.dataset.removeRackCable));
});

$("#rackBoard").addEventListener("pointerover", (event) => {
  const target = event.target.closest?.("[data-control-label]");
  if (target && !rackControlTooltipPinned) showRackControlTooltip(target, event);
});
$("#rackBoard").addEventListener("pointerout", (event) => {
  const from = event.target.closest?.("[data-control-label]");
  const to = event.relatedTarget?.closest?.("[data-control-label]");
  if (from && from !== to) hideRackControlTooltip();
});
$("#rackBoard").addEventListener("pointermove", (event) => {
  if (rackControlTooltipPinned && rackControlTooltipTarget) {
    showRackControlTooltip(rackControlTooltipTarget, event);
    return;
  }
  const target = event.target.closest?.("[data-control-label]");
  if (target) showRackControlTooltip(target, event);
  else hideRackControlTooltip();
});
$("#rackBoard").addEventListener("pointerdown", (event) => {
  const target = event.target.closest?.("[data-control-label]");
  if (!target) return;
  rackControlTooltipPinned = true;
  showRackControlTooltip(target, event);
}, true);
document.addEventListener("pointerup", releaseRackControlTooltip, true);
document.addEventListener("pointercancel", () => {
  rackControlTooltipPinned = false;
  hideRackControlTooltip(0);
}, true);

$("#rackBoard").addEventListener("pointerdown", (event) => {
  if (event.button !== 0) return;
  const board = $("#rackBoard");
  const point = boardPoint(board, event);
  const loosePlug = event.target.closest('[data-free-cable-kind="rack"]');
  const plug = event.target.closest('.rack-cable-plug-hit[data-cable-kind="rack"]');
  const cable = event.target.closest("[data-rack-connection]");
  const port = event.target.closest(".rack-port");
  if (loosePlug && pendingCable?.kind === "rack") {
    const underPointer = rackTargetAtPoint(event.clientX, event.clientY);
    if (underPointer?.direction === pendingCable.freeDirection) {
      connectPendingCable("rack", underPointer);
      suppressNextRackPortClick();
      return;
    }
    board.setPointerCapture(event.pointerId);
    cableGesture = { kind: "rack", mode: "move-free", pointerId: event.pointerId, start: { x: event.clientX, y: event.clientY }, moved: false };
    event.preventDefault();
    return;
  }
  if (plug) {
    board.setPointerCapture(event.pointerId);
    event.preventDefault();
    if (pendingCable?.kind === "rack") {
      cableGesture = { kind: "rack", mode: "attach", pointerId: event.pointerId, start: { x: event.clientX, y: event.clientY }, moved: false };
    } else {
      detachCableEnd("rack", plug.dataset.cableId, plug.dataset.cableEnd, point);
      cableGesture = { kind: "rack", mode: "detach", pointerId: event.pointerId, start: { x: event.clientX, y: event.clientY }, moved: false };
    }
    return;
  }
  if (cable) {
    if (pendingCable?.kind === "rack") { clearPendingCable("rack", "Loose cable removed."); return; }
    const side = nearestCableEnd("rack", cable.dataset.rackConnection, point);
    if (!side) return;
    board.setPointerCapture(event.pointerId);
    detachCableEnd("rack", cable.dataset.rackConnection, side, point);
    cableGesture = { kind: "rack", mode: "detach", pointerId: event.pointerId, start: { x: event.clientX, y: event.clientY }, moved: false };
    event.preventDefault();
    return;
  }
  if (port) {
    const target = refFromPort(port, "rack");
    if (pendingCable?.kind === "rack") {
      if (target.direction === pendingCable.freeDirection) connectPendingCable("rack", target);
      else toast("Connect one output to one input.");
      suppressNextRackPortClick();
    } else if (target.direction === "output") {
      startNewCable("rack", target, point);
      board.setPointerCapture(event.pointerId);
      cableGesture = { kind: "rack", mode: "new", pointerId: event.pointerId, start: { x: event.clientX, y: event.clientY }, moved: false };
      event.preventDefault();
    } else if (cableAtInput("rack", target)) {
      board.setPointerCapture(event.pointerId);
      detachCableAtInput("rack", target, point);
      cableGesture = { kind: "rack", mode: "detach", pointerId: event.pointerId, start: { x: event.clientX, y: event.clientY }, moved: false };
      event.preventDefault();
    }
    return;
  }
  if (pendingCable?.kind === "rack") {
    if (!event.target.closest(".rack-module,button,input")) clearPendingCable("rack");
    return;
  }
  const knob = event.target.closest("[data-rack-knob]");
  if (knob && !knob.disabled) {
    const [moduleId, parameter] = knob.dataset.rackKnob.split(":");
    const module = patch.modules.find((entry) => entry.id === moduleId);
    if (!module) return;
    if (module.type === "mutable.beads") setGiftRackReadout(moduleId, parameter, module.params[parameter]);
    board.setPointerCapture(event.pointerId);
    rackKnobGesture = { pointerId: event.pointerId, moduleId, parameter, startY: event.clientY, startValue: Number(module.params[parameter]), min: Number(knob.dataset.min), max: Number(knob.dataset.max), step: Number(knob.dataset.step) };
    event.preventDefault();
    return;
  }
  const handle = event.target.closest("[data-module-drag]");
  if (!handle || event.target.closest("button,input,.rack-port,.panel-knob,.rack-module-remove,.rack-module-edit")) return;
  const card = handle.closest(".rack-module");
  const module = patch.modules.find((entry) => entry.id === handle.dataset.moduleDrag);
  if (!module || module.type === RACK_MODULES.master.type) return;
  moduleGesture = { pointerId: event.pointerId, moduleId: module.id, card, startX: event.clientX, startY: event.clientY, original: { row: module.row, hp_start: module.hp_start }, moved: false };
  card.classList.add("is-dragging");
  board.setPointerCapture(event.pointerId);
  event.preventDefault();
});
$("#rackBoard").addEventListener("pointermove", (event) => {
  const board = $("#rackBoard");
  const point = boardPoint(board, event);
  if (cableGesture?.kind === "rack" && cableGesture.pointerId === event.pointerId) {
    cableGesture.moved ||= Math.hypot(event.clientX - cableGesture.start.x, event.clientY - cableGesture.start.y) > 5;
  }
  if (pendingCable?.kind === "rack") {
    pendingCable.point = point;
    const target = rackTargetAtPoint(event.clientX, event.clientY);
    hoveredCableTarget = target?.direction === pendingCable.freeDirection ? target : null;
    drawCables();
  }
  if (rackKnobGesture?.pointerId === event.pointerId) {
    const gesture = rackKnobGesture;
    const range = gesture.max - gesture.min;
    const rawValue = gesture.startValue + (gesture.startY - event.clientY) * range / 150;
    const stepped = Math.round(rawValue / gesture.step) * gesture.step;
    editRackKnob(gesture.moduleId, gesture.parameter, Math.max(gesture.min, Math.min(gesture.max, stepped)));
  }
  if (moduleGesture?.pointerId === event.pointerId) {
    moduleGesture.moved ||= Math.hypot(event.clientX - moduleGesture.startX, event.clientY - moduleGesture.startY) > 5;
    if (!moduleGesture.moved) return;
    const row = rackRowAt(event.clientY);
    const module = patch.modules.find((entry) => entry.id === moduleGesture.moduleId);
    const spec = RACK_MODULE_SPECS[module.type];
    if (row === "top" || row === "bottom") {
      moduleGesture.preview = { row, hp_start: rackHpAt(event.clientX, spec.hp) };
      moduleGesture.card.dataset.moduleRow = row;
      moduleGesture.card.style.setProperty("--module-hp-start", moduleGesture.preview.hp_start);
      moduleGesture.card.classList.remove("is-invalid-drop");
    } else {
      moduleGesture.preview = null;
      moduleGesture.card.classList.add("is-invalid-drop");
    }
    drawCables();
  }
});
$("#rackBoard").addEventListener("pointerup", (event) => {
  if (cableGesture?.kind === "rack" && cableGesture.pointerId === event.pointerId) {
    const gesture = cableGesture;
    const target = rackTargetAtPoint(event.clientX, event.clientY)
      || resolveCableTarget(document.elementFromPoint(event.clientX, event.clientY), "rack")
      || hoveredCableTarget;
    const sameFixed = target && pendingCable?.kind === "rack"
      && target.module_id === pendingCable.fixed.module_id
      && target.port_id === pendingCable.fixed.port_id
      && target.direction === pendingCable.fixed.direction;
    if (gesture.mode === "new" && !gesture.moved) {
      // A click leaves the loose end ready for the next input click.
    } else if ((gesture.mode === "detach" || gesture.mode === "move-free") && !gesture.moved) {
      // Clicking a cable head unplugs it and leaves its loose end on the board.
    } else if (target && !sameFixed) connectPendingCable("rack", target);
    else if (gesture.moved) clearPendingCable("rack", "Loose cable removed.");
    cableGesture = null;
    hoveredCableTarget = null;
    suppressNextRackPortClick();
    drawCables();
  }
  if (moduleGesture?.pointerId === event.pointerId) {
    const gesture = moduleGesture;
    moduleGesture = null;
    gesture.card.classList.remove("is-dragging", "is-invalid-drop");
    if (!gesture.moved) { renderRack(); return; }
    if (!gesture.preview) {
      toast("Drop 3U modules into the upper or lower 3U row.");
      renderRack();
      return;
    }
    try {
      commitRack(moveRackModule(patch, gesture.moduleId, gesture.preview));
      saveStatus("UNSAVED CHANGES", "dirty");
    } catch (error) {
      toast(error.message);
      renderRack();
    }
  }
  if (rackKnobGesture?.pointerId === event.pointerId) {
    rackKnobGesture = null;
    saveStatus("UNSAVED CHANGES", "dirty");
    flushLiveRackKnobApply();
    renderRack();
  }
});
$("#rackBoard").addEventListener("pointercancel", () => {
  cableGesture = null;
  rackKnobGesture = null;
  flushLiveRackKnobApply();
  moduleGesture?.card.classList.remove("is-dragging", "is-invalid-drop");
  moduleGesture = null;
  hoveredCableTarget = null;
  drawCables();
});

$("#customEditorView").addEventListener("pointerdown", (event) => {
  if (event.target.closest("[data-custom-param]") && !customParameterEditStart) customParameterEditStart = clone(customDraft);
});
$("#customEditorView").addEventListener("input", (event) => {
  const input = event.target.closest("[data-custom-param]");
  if (!input) return;
  if (!customParameterEditStart) customParameterEditStart = clone(customDraft);
  const value = input.matches("input[type=range]") ? Number(input.value) : input.value;
  try { customDraft = setCustomParameter(customDraft, input.dataset.customNode, input.dataset.customParam, value); }
  catch (error) { toast(error.message); renderCustomEditor(); return; }
  const output = input.closest(".custom-parameter")?.querySelector("output");
  if (output) {
    const numeric = Number(input.value);
    output.textContent = input.dataset.customParam === "cutoff_hz" || input.dataset.customParam === "frequency_hz" ? Math.round(numeric) + " Hz"
      : input.dataset.customParam === "mix" ? Math.round(numeric * 100) + "%"
        : input.dataset.customParam === "gain" ? numeric.toFixed(2) + "×"
          : input.dataset.customParam === "inputs" ? String(Math.round(numeric)) : numeric.toFixed(2);
  }
  const validation = validateCustomDefinition(customDraft);
  showCustomValidation(validation.errors[0] || "Valid edit · Save Custom to keep this definition.", validation.valid);
  previewCustomDraft();
});
$("#customEditorView").addEventListener("change", () => {
  if (!customParameterEditStart) return;
  if (JSON.stringify(customParameterEditStart) !== JSON.stringify(customDraft)) {
    customUndoStack.push(customParameterEditStart);
    if (customUndoStack.length > 80) customUndoStack.shift();
    customRedoStack.length = 0;
    renderCustomHistoryButtons();
  }
  customParameterEditStart = null;
  renderCustomEditor();
});

$("#customEditorView").addEventListener("change", (event) => {
  const select = event.target.closest("[data-custom-hardware-map]");
  if (!select || !customDraft) return;
  const controlId = select.dataset.customHardwareMap;
  const next = clone(customDraft);
  next.hardware_mappings = (next.hardware_mappings || []).filter((mapping) => mapping.control_id !== controlId);
  if (select.value) {
    try {
      const [nodeId, parameterId] = JSON.parse(select.value);
      const node = next.nodes.find((entry) => entry.id === nodeId);
      const range = node && CUSTOM_UNIT_DEFINITIONS[node.type]?.params?.[parameterId];
      if (!Array.isArray(range) || typeof range[0] !== "number" || typeof range[1] !== "number") {
        throw new Error("Choose a numeric Custom parameter.");
      }
      next.hardware_mappings.push({ control_id: controlId, node_id: nodeId, parameter_id: parameterId });
    } catch (error) {
      toast(error.message || "Invalid hardware mapping.");
      renderCustomHardwareControls();
      return;
    }
  }
  setCustomDraft(next);
});

$("#customDesignerLayout").addEventListener("click", (event) => {
  const add = event.target.closest("[data-add-custom-lane]");
  if (add) addCustomDesignerEffect(add.dataset.addCustomLane, add.dataset.unit);
});

$("#customEditorView").addEventListener("change", (event) => {
  const source = event.target.closest("#customOscSource");
  if (!source?.value) return;
  try {
    const [moduleId, portId] = JSON.parse(source.value);
    const next = connectRackPorts(patch, { module_id: moduleId, port_id: portId },
      { module_id: activeCustomModuleId, port_id: "in" }, { replaceInput: true });
    commitRack(next);
    renderCustomDesignerLayout();
  } catch (error) {
    toast(`Could not select OSC source: ${error.message}`);
    renderCustomDesignerLayout();
  }
});

$("#connectCustomHardware").addEventListener("click", async () => {
  const connect = window.gohoHardwareApi?.connect;
  if (!connect) return toast("GOHO WebUSB connection is unavailable.");
  await connect();
  renderCustomHardwareControls();
});

$("#disconnectCustomHardware").addEventListener("click", async () => {
  const disconnect = window.gohoHardwareApi?.disconnect;
  if (!disconnect) return toast("GOHO WebUSB connection is unavailable.");
  await disconnect();
  renderCustomHardwareControls();
});

$("#customEditorView").addEventListener("click", (event) => {
  const remove = event.target.closest("[data-remove-custom-node]");
  if (remove) {
    if (pendingCable?.kind === "custom") { toast("Reconnect or remove the loose cable first."); return; }
    try { setCustomDraft(removeCustomProcessor(customDraft, remove.dataset.removeCustomNode)); }
    catch (error) { toast(error.message); }
    return;
  }
  const selected = event.target.closest("[data-select-custom-node]");
  if (selected && customEditorMode === "designer" && !event.target.closest("button,input,.custom-port")) {
    customSelectedNodeId = selected.dataset.selectCustomNode;
    renderCustomEditor();
  }
});
$("#customBoard").addEventListener("click", (event) => {
  if (suppressPortClick) { suppressPortClick = false; return; }
  const target = resolveCableTarget(event.target, "custom");
  if (target) {
    if (pendingCable?.kind === "custom") {
      const sameFixed = pendingCable.fixed.node_id === target.node_id && pendingCable.fixed.port_id === target.port_id && pendingCable.fixed.direction === target.direction;
      if (!sameFixed) connectPendingCable("custom", target);
    } else if (target.direction === "output") startNewCable("custom", target, boardPoint($("#customBoard"), event));
    else if (!detachCableAtInput("custom", target, boardPoint($("#customBoard"), event))) toast("Start from an output jack.");
    drawCustomCables();
    return;
  }
  if (pendingCable?.kind === "custom" && !event.target.closest(".custom-node,button,input")) clearPendingCable("custom", "Loose cable removed.");
});
$("#customBoard").addEventListener("keydown", (event) => {
  const plug = event.target.closest('.rack-cable-plug-hit[data-cable-kind="custom"]');
  if (plug && ["Enter", " "].includes(event.key)) {
    const edge = customDraft.connections.find((entry) => entry.id === plug.dataset.cableId);
    const endpoint = edge && (plug.dataset.cableEnd === "from" ? { ...edge.from, direction: "output" } : { ...edge.to, direction: "input" });
    detachCableEnd("custom", plug.dataset.cableId, plug.dataset.cableEnd, endpoint ? portPosition("custom", endpoint) : { x: 0, y: 0 });
    event.preventDefault();
    return;
  }
  const cable = event.target.closest("[data-custom-connection]");
  if (cable && ["Delete", "Backspace", "Enter"].includes(event.key)) {
    setCustomDraft(disconnectCustomConnection(customDraft, cable.dataset.customConnection));
    event.preventDefault();
  }
});
$("#customBoard").addEventListener("pointerdown", (event) => {
  if (event.button !== 0) return;
  const board = $("#customBoard");
  const point = boardPoint(board, event);
  const loosePlug = event.target.closest('[data-free-cable-kind="custom"]');
  const plug = event.target.closest('.rack-cable-plug-hit[data-cable-kind="custom"]');
  const cable = event.target.closest("[data-custom-connection]");
  const port = event.target.closest(".custom-port");
  if (loosePlug && pendingCable?.kind === "custom") {
    board.setPointerCapture(event.pointerId);
    cableGesture = { kind: "custom", mode: "move-free", pointerId: event.pointerId, start: { x: event.clientX, y: event.clientY }, moved: false };
    event.preventDefault();
    return;
  }
  if (plug) {
    board.setPointerCapture(event.pointerId);
    event.preventDefault();
    if (pendingCable?.kind === "custom") {
      cableGesture = { kind: "custom", mode: "attach", pointerId: event.pointerId, start: { x: event.clientX, y: event.clientY }, moved: false };
    } else {
      detachCableEnd("custom", plug.dataset.cableId, plug.dataset.cableEnd, point);
      cableGesture = { kind: "custom", mode: "detach", pointerId: event.pointerId, start: { x: event.clientX, y: event.clientY }, moved: false };
    }
    return;
  }
  if (cable) {
    if (pendingCable?.kind === "custom") { clearPendingCable("custom", "Loose cable removed."); return; }
    const side = nearestCableEnd("custom", cable.dataset.customConnection, point);
    if (!side) return;
    board.setPointerCapture(event.pointerId);
    detachCableEnd("custom", cable.dataset.customConnection, side, point);
    cableGesture = { kind: "custom", mode: "detach", pointerId: event.pointerId, start: { x: event.clientX, y: event.clientY }, moved: false };
    event.preventDefault();
    return;
  }
  if (port) {
    const target = refFromPort(port, "custom");
    if (pendingCable?.kind === "custom") {
      board.setPointerCapture(event.pointerId);
      cableGesture = { kind: "custom", mode: "attach", pointerId: event.pointerId, start: { x: event.clientX, y: event.clientY }, moved: false };
      event.preventDefault();
    } else if (target.direction === "output") {
      startNewCable("custom", target, point);
      cableGesture = { kind: "custom", mode: "new", pointerId: event.pointerId, start: { x: event.clientX, y: event.clientY }, moved: false };
      board.setPointerCapture(event.pointerId);
      event.preventDefault();
    } else if (cableAtInput("custom", target)) {
      board.setPointerCapture(event.pointerId);
      detachCableAtInput("custom", target, point);
      cableGesture = { kind: "custom", mode: "detach", pointerId: event.pointerId, start: { x: event.clientX, y: event.clientY }, moved: false };
      event.preventDefault();
    }
    return;
  }
  if (pendingCable?.kind === "custom") {
    if (!event.target.closest(".custom-node,button,input")) clearPendingCable("custom");
    return;
  }
  const handle = event.target.closest("[data-custom-node-drag]");
  if (!handle || event.target.closest("button,input")) return;
  const node = handle.closest(".custom-node");
  const model = customDraft.nodes.find((entry) => entry.id === handle.dataset.customNodeDrag);
  customNodeGesture = { pointerId: event.pointerId, nodeId: model.id, node, startX: event.clientX, startY: event.clientY, original: clone(model.position) };
  $("#customBoard").setPointerCapture(event.pointerId);
  event.preventDefault();
});
$("#customBoard").addEventListener("pointermove", (event) => {
  const board = $("#customBoard");
  const bounds = board.getBoundingClientRect();
  if (cableGesture?.kind === "custom" && cableGesture.pointerId === event.pointerId) {
    cableGesture.moved ||= Math.hypot(event.clientX - cableGesture.start.x, event.clientY - cableGesture.start.y) > 5;
  }
  if (pendingCable?.kind === "custom") {
    pendingCable.point = boardPoint(board, event);
    const target = resolveCableTarget(document.elementFromPoint(event.clientX, event.clientY), "custom");
    hoveredCableTarget = target?.direction === pendingCable.freeDirection ? target : null;
    drawCustomCables();
  }
  if (customNodeGesture?.pointerId === event.pointerId) {
    const maxX = Math.max(0, 100 - customNodeGesture.node.offsetWidth / bounds.width * 100);
    const maxY = Math.max(0, 100 - customNodeGesture.node.offsetHeight / bounds.height * 100);
    const x = Math.max(0, Math.min(maxX, customNodeGesture.original.x + (event.clientX - customNodeGesture.startX) / bounds.width * 100));
    const y = Math.max(0, Math.min(maxY, customNodeGesture.original.y + (event.clientY - customNodeGesture.startY) / bounds.height * 100));
    customNodeGesture.node.style.setProperty("--node-x", `${x}%`);
    customNodeGesture.node.style.setProperty("--node-y", `${y}%`);
    drawCustomCables();
  }
});
$("#customBoard").addEventListener("pointerup", (event) => {
  if (cableGesture?.kind === "custom" && cableGesture.pointerId === event.pointerId) {
    const gesture = cableGesture;
    const target = resolveCableTarget(document.elementFromPoint(event.clientX, event.clientY), "custom");
    const sameFixed = target && pendingCable?.kind === "custom"
      && target.node_id === pendingCable.fixed.node_id
      && target.port_id === pendingCable.fixed.port_id
      && target.direction === pendingCable.fixed.direction;
    if (gesture.mode === "new" && !gesture.moved) {
      // A click leaves the loose end ready for the next input click.
    } else if ((gesture.mode === "detach" || gesture.mode === "move-free") && !gesture.moved) {
      // Clicking a cable head unplugs it and leaves its loose end on the board.
    } else if (target && !sameFixed) connectPendingCable("custom", target);
    else if (gesture.moved) clearPendingCable("custom", "Loose cable removed.");
    cableGesture = null;
    hoveredCableTarget = null;
    suppressPortClick = true;
    setTimeout(() => { suppressPortClick = false; }, 0);
    drawCustomCables();
  }
  if (customNodeGesture?.pointerId === event.pointerId) {
    const bounds = $("#customBoard").getBoundingClientRect();
    const x = parseFloat(customNodeGesture.node.style.getPropertyValue("--node-x"));
    const y = parseFloat(customNodeGesture.node.style.getPropertyValue("--node-y"));
    setCustomDraft(moveCustomNode(customDraft, customNodeGesture.nodeId, { x, y }), { preview: false });
    customNodeGesture = null;
  }
});
$("#customBoard").addEventListener("pointercancel", () => {
  cableGesture = null;
  customNodeGesture = null;
  hoveredCableTarget = null;
  drawCustomCables();
});

const customProcessorButtons = [
  ["addCustomOscillator", "oscillator.basic"],
  ["addCustomFilter", "filter.lowpass"],
  ["addCustomReverb", "reverb.goho"],
  ["addCustomGain", "gain.volume"],
  ["addCustomMixer", "mixer.average"],
];
function addCustomUnit(type) {
  if (pendingCable?.kind === "custom") { toast("Reconnect or remove the loose cable first."); return; }
  try {
    const oldIds = new Set(customDraft.nodes.map((node) => node.id));
    const next = addCustomProcessor(customDraft, type);
    customSelectedNodeId = next.nodes.find((node) => !oldIds.has(node.id))?.id || customSelectedNodeId;
    setCustomDraft(next);
  } catch (error) { toast(error.message); }
}
for (const [buttonId, type] of customProcessorButtons) {
  $("#" + buttonId).addEventListener("click", () => {
    addCustomUnit(type);
  });
}
$("#customModuleLibrary").addEventListener("click", (event) => {
  const button = event.target.closest("[data-add-custom-unit]");
  if (button) addCustomUnit(button.dataset.addCustomUnit);
});

$("#undoCustomGraph").addEventListener("click", () => restoreCustomHistory(customUndoStack, customRedoStack));
$("#redoCustomGraph").addEventListener("click", () => restoreCustomHistory(customRedoStack, customUndoStack));
$$("#customEditorView [data-custom-view]").forEach((button) => button.addEventListener("click", () => {
  if (pendingCable?.kind === "custom") { toast("Reconnect or remove the loose cable before switching views."); return; }
  customEditorMode = button.dataset.customView;
  renderCustomEditor();
}));

function saveDefinitionToLibrary(definition, extra = {}) {
  const index = customLibrary.findIndex((entry) => entry.id === definition.module_id);
  const saved = {
    ...(index >= 0 ? customLibrary[index] : {}),
    ...extra,
    id: definition.module_id,
    label: definition.label || "GOHO Custom",
    definition: clone(definition),
    savedAt: new Date().toISOString(),
  };
  if (index >= 0) customLibrary[index] = saved;
  else customLibrary.push(saved);
  try { persistCustomLibrary(); }
  catch (error) { toast('Current Patch saved, but Custom library storage failed: ' + error.message); }
  renderCustomDefinitionSelect();
  $("#customDefinitionSelect").value = saved.id;
}

$("#loadCustomDefinition").addEventListener("click", () => {
  if (pendingCable?.kind === "custom") { toast("Reconnect or remove the loose cable before loading."); return; }
  const entry = customLibrary.find((item) => item.id === $("#customDefinitionSelect").value);
  if (!entry?.definition) { toast("Choose a saved Custom definition."); return; }
  if (customSavedSnapshot && customSavedSnapshot !== JSON.stringify(customDraft)
    && !window.confirm("Discard the unsaved edits in this Custom module?")) return;
  try {
    const definition = migrateCustomDefinition(entry.definition);
    const validation = validateCustomDefinition(definition);
    if (!validation.valid) throw new Error(validation.errors[0]);
    customDraft = clone(definition);
    customUndoStack = [];
    customRedoStack = [];
    customParameterEditStart = null;
    customSavedSnapshot = JSON.stringify(customDraft);
    renderCustomEditor();
    previewCustomDraft();
    toast("Custom definition loaded.");
  } catch (error) { toast("Could not load this Custom definition: " + error.message); }
});

$("#saveCustomAs").addEventListener("click", () => {
  if (pendingCable?.kind === "custom") { toast("Reconnect or remove the loose cable before saving."); return; }
  const name = $("#customDefinitionName").value.trim();
  if (!name) { toast("Enter a name for the new Custom module."); return; }
  const validation = validateCustomDefinition(customDraft);
  if (!validation.valid) { showCustomValidation(validation.errors[0], false); toast("Fix the graph before saving a copy."); return; }
  try {
    const slug = name.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 32) || "custom";
    let id = "goho.custom." + slug;
    let suffix = 2;
    while (customLibrary.some((entry) => entry.id === id)) id = "goho.custom." + slug + "-" + suffix++;
    const definition = clone(customDraft);
    definition.module_id = id;
    definition.label = name;
    const next = updateCustomDefinition(patch, definition, activeCustomModuleId);
    saveDefinitionToLibrary(definition);
    localStorage.setItem(CUSTOM_STORAGE_KEY, JSON.stringify(definition));
    localStorage.setItem(RACK_STORAGE_KEY, JSON.stringify(next));
    patch = next;
    customDraft = definition;
    customSavedSnapshot = JSON.stringify(customDraft);
    customUndoStack = [];
    customRedoStack = [];
    renderCustomEditor();
    saveStatus("SAVED LOCALLY", "saved");
    try {
      compileRack011Bundle(patch);
      applyRackIfRunning(patch);
      showCustomValidation("New Custom copy saved. RACK-011 serializer supports this topology.", true);
    } catch (error) {
      showCustomValidation("New Custom copy saved locally. Live DSP awaits Runtime support: " + error.message, false);
    }
    renderRack();
    toast("Saved as a separate Custom module.");
  } catch (error) { toast("Could not save a copy: " + error.message); }
});

$("#saveCustomModule").addEventListener("click", async () => {
  if (pendingCable?.kind === "custom") { toast("Reconnect or remove the loose cable before saving."); return; }
  const validation = validateCustomDefinition(customDraft);
  if (!validation.valid) { showCustomValidation(validation.errors[0], false); toast("Connect a valid source route to Audio OUT before saving."); return; }
  try {
    const next = updateCustomDefinition(patch, customDraft, activeCustomModuleId);
    localStorage.setItem(CUSTOM_STORAGE_KEY, JSON.stringify(customDraft));
    localStorage.setItem(RACK_STORAGE_KEY, JSON.stringify(next));
    saveDefinitionToLibrary(customDraft);
    patch = next;
    customSavedSnapshot = JSON.stringify(customDraft);
    saveStatus("SAVED LOCALLY", "saved");
    try {
      compileRack011Bundle(patch);
      if (rackAudioHost?.started) await rackAudioHost.applyPatch(patch);
      showCustomValidation("Custom Graph saved. RACK-011 serializer supports this topology.", true);
    } catch (error) {
      showCustomValidation("Custom Graph saved locally; current Runtime cannot play it yet. " + error.message, false);
    }
    renderRack();
    toast("GOHO Custom saved.");
  } catch (error) { toast("Could not save Custom module: " + error.message); }
});
window.addEventListener("resize", () => {
  requestAnimationFrame(() => { drawCables(); drawCustomCables(); });
});
window.addEventListener("keydown", (event) => {
  if (event.key !== "Escape") return;
  if (pendingCable) {
    clearPendingCable(pendingCable.kind, "Loose cable removed.");
    return;
  }
  if (!$("#customEditorView").hidden) closeCustomEditor();
});

