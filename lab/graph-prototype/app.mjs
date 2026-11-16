import {
  NODE_DEFINITIONS,
  DEFAULT_DEMO_CONTROLS,
  addNode,
  createDefaultDraft,
  createLocalConfigDraft,
  createOfflineMapping,
  moveNode,
  removeMapping,
  removeNode,
  setParameter,
  validateLocalDraft
} from "./graph-model.mjs";

const STORAGE_KEY = "goho.modular-graph.prototype.draft.v1";
const readDraft = () => {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    return saved ? JSON.parse(saved) : createDefaultDraft();
  } catch {
    return createDefaultDraft();
  }
};

let draft = readDraft();
let selectedNodeId = "osc-main";
let selectedMappingParameter = null;
let lastLane = "chain_a";
let toastTimer;

const $ = (selector, root = document) => root.querySelector(selector);
const graph = $("#graphCanvas");

function setStatus(label, valid = false) {
  $("#draftStatus").textContent = label;
  $("#draftStatus").classList.toggle("is-valid", valid);
}

function persist() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(draft)); } catch { showToast("Browser storage is unavailable; this draft stays in memory."); }
}

function changed() {
  setStatus("LOCAL DRAFT");
  $("#validationIcon").textContent = "—";
  $("#validationMessage").textContent = "Draft changed. Run the local structure check again.";
  persist();
  render();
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

function shortSummary(node) {
  const specs = NODE_DEFINITIONS[node.type].parameters;
  return Object.entries(specs).map(([key, spec]) => `${spec.label} ${formatValue(spec, node.params[key])}`).join("  ·  ");
}

function renderGraph() {
  $("#oscSummary").textContent = shortSummary(draft.source);
  for (const laneName of ["chain_a", "chain_b", "post_merge"]) {
    const container = $(`[data-drop-lane="${laneName}"]`);
    const nodes = draft[laneName];
    container.innerHTML = nodes.map((node) => {
      const def = NODE_DEFINITIONS[node.type];
      const selected = node.id === selectedNodeId ? " is-selected" : "";
      return `<article class="unit-card${selected}" draggable="true" data-node-id="${escapeAttr(node.id)}" tabindex="0" role="button" aria-label="Select ${escapeAttr(def.type)}">
        <div class="unit-card-head"><span class="node-icon">${node.type === "filter" ? "◒" : node.type === "reverb" ? "≋" : "◉"}</span><strong>${escapeHTML(def.type)}</strong><small>${escapeHTML(laneName === "post_merge" ? "POST-MERGE" : laneName.replace("chain_", "CHAIN ").toUpperCase())}</small><button class="node-delete" type="button" data-remove-node="${escapeAttr(node.id)}" aria-label="Remove ${escapeAttr(def.type)}">×</button></div>
        <div class="unit-card-summary">${escapeHTML(shortSummary(node))}</div>
      </article>`;
    }).join("");
    const count = $(`[data-count="${laneName}"]`);
    if (count) count.textContent = String(nodes.length);
    const addButton = $(`[data-add-lane="${laneName}"]`);
    if (addButton) addButton.hidden = laneName === "post_merge" && nodes.some((node) => node.type === "master");
  }
  $("#oscNode").classList.toggle("is-selected", selectedNodeId === "osc-main");
}

function renderInspector() {
  const body = $("#inspectorBody");
  const node = getNode(selectedNodeId);
  if (!node) {
    selectedNodeId = "osc-main";
    return renderInspector();
  }
  const definition = NODE_DEFINITIONS[node.type];
  $("#selectedType").textContent = definition.type.toUpperCase();
  const canRemove = node.id !== "osc-main";
  const controls = Object.entries(definition.parameters).map(([parameterId, spec]) => {
    const value = node.params[parameterId];
    const draggable = spec.kind === "number";
    const selected = selectedMappingParameter?.nodeId === node.id && selectedMappingParameter?.parameterId === parameterId;
    const mapHint = draggable ? `<small class="param-map-hint">${selected ? "Selected — choose a demo control" : "Drag to a local demo knob to map"}</small>` : "";
    if (spec.kind === "choice") {
      return `<label class="param-row"><span class="param-label">${escapeHTML(spec.label)}</span><span class="param-value">${escapeHTML(formatValue(spec, value))}</span><select class="param-select" data-param-node="${escapeAttr(node.id)}" data-param-id="${escapeAttr(parameterId)}">${spec.options.map((option) => `<option value="${escapeAttr(option)}" ${option === value ? "selected" : ""}>${escapeHTML(option.toUpperCase())}</option>`).join("")}</select></label>`;
    }
    const displayValue = spec.percent ? Math.round(value * 100) : value;
    const rangeMin = spec.percent ? 0 : spec.min;
    const rangeMax = spec.percent ? 100 : spec.max;
    const rangeStep = spec.percent ? 1 : spec.step;
    return `<div class="param-row" draggable="${draggable}" data-map-parameter="${draggable ? "true" : "false"}" data-param-node="${escapeAttr(node.id)}" data-param-id="${escapeAttr(parameterId)}" tabindex="0">
      <span class="param-label"><span class="param-drag" aria-hidden="true">⠿</span>${escapeHTML(spec.label)}</span><output class="param-value" data-param-value="${escapeAttr(parameterId)}">${escapeHTML(formatValue(spec, value))}</output>
      <input class="param-input" type="range" min="${rangeMin}" max="${rangeMax}" step="${rangeStep}" value="${displayValue}" data-param-node="${escapeAttr(node.id)}" data-param-id="${escapeAttr(parameterId)}" aria-label="${escapeAttr(spec.label)}" />${mapHint}
    </div>`;
  }).join("");
  body.innerHTML = `<div class="inspector-unit"><div><strong>${escapeHTML(definition.type)}</strong><small>${escapeHTML(definition.description)}</small></div>${canRemove ? `<button class="node-delete" type="button" data-remove-node="${escapeAttr(node.id)}">REMOVE</button>` : ""}</div>${controls}`;
  body.querySelectorAll("[data-map-parameter='true']").forEach((row) => {
    row.addEventListener("click", (event) => {
      if (event.target.matches("input")) return;
      selectedMappingParameter = { nodeId: row.dataset.paramNode, parameterId: row.dataset.paramId };
      renderInspector();
    });
    row.addEventListener("dragstart", (event) => {
      selectedMappingParameter = { nodeId: row.dataset.paramNode, parameterId: row.dataset.paramId };
      event.dataTransfer.setData("application/x-goho-parameter", JSON.stringify(selectedMappingParameter));
      event.dataTransfer.effectAllowed = "copy";
    });
  });
}

function renderDemoControls() {
  const parent = $("#demoControls");
  parent.innerHTML = DEFAULT_DEMO_CONTROLS.map((control, index) => {
    const mapping = draft.mappings.find((item) => item.control_id === control.id);
    return `<button class="demo-control${mapping ? " is-mapped" : ""}" type="button" data-demo-control="${control.id}" aria-label="Local simulation control ${index + 1}${mapping ? ` mapped to ${mapping.parameter_id}` : ""}">
      <span class="knob" style="--angle:${[-42, -15, 18, 44][index]}deg"></span><small>${control.label}</small>
    </button>`;
  }).join("");
  parent.querySelectorAll(".demo-control").forEach((target) => {
    target.addEventListener("click", () => {
      if (!selectedMappingParameter) return showToast("Select or drag a numeric parameter first.");
      try {
        draft = createOfflineMapping(draft, target.dataset.demoControl, selectedMappingParameter.nodeId, selectedMappingParameter.parameterId);
        selectedMappingParameter = null;
        changed();
        showToast("Local simulation mapping added. No hardware command was sent.");
      } catch (error) { showToast(error.message); }
    });
    target.addEventListener("dragover", (event) => {
      if ([...event.dataTransfer.types].includes("application/x-goho-parameter")) {
        event.preventDefault();
        target.classList.add("is-target");
      }
    });
    target.addEventListener("dragleave", () => target.classList.remove("is-target"));
    target.addEventListener("drop", (event) => {
      event.preventDefault();
      target.classList.remove("is-target");
      const raw = event.dataTransfer.getData("application/x-goho-parameter");
      if (!raw) return;
      try {
        const parameter = JSON.parse(raw);
        draft = createOfflineMapping(draft, target.dataset.demoControl, parameter.nodeId, parameter.parameterId);
        selectedMappingParameter = null;
        changed();
        showToast("Local simulation mapping added. No hardware command was sent.");
      } catch (error) { showToast(error.message); }
    });
  });
}

function renderMappings() {
  const list = $("#mappingList");
  if (!draft.mappings.length) {
    list.innerHTML = "<div class='no-mappings'>No local mappings</div>";
    return;
  }
  list.innerHTML = draft.mappings.map((mapping) => {
    const node = getNode(mapping.node_id);
    const label = node ? NODE_DEFINITIONS[node.type].parameters[mapping.parameter_id]?.label : mapping.parameter_id;
    return `<div class="mapping-item"><span>${escapeHTML(mapping.control_id.replace("offline-demo-", "DEMO "))} → ${escapeHTML(label || mapping.parameter_id)}</span><button type="button" data-remove-mapping="${escapeAttr(mapping.control_id)}" aria-label="Remove mapping">×</button></div>`;
  }).join("");
}

function renderJSON() {
  $("#jsonPreview").textContent = JSON.stringify(createLocalConfigDraft(draft), null, 2);
}

function render() {
  renderGraph();
  renderInspector();
  renderDemoControls();
  renderMappings();
  renderJSON();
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
  toastTimer = setTimeout(() => toast.classList.remove("is-visible"), 2800);
}

function addFromLibrary(type, destination = lastLane) {
  const def = NODE_DEFINITIONS[type];
  if (!def) return;
  const lane = def.group === "post_merge" ? "post_merge" : destination;
  try {
    draft = addNode(draft, type, lane);
    selectedNodeId = lane === "post_merge" ? draft.post_merge.at(-1)?.id : draft[lane].at(-1)?.id;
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

document.querySelectorAll(".unit-tile").forEach((tile) => {
  tile.addEventListener("click", () => addFromLibrary(tile.dataset.unit));
  tile.addEventListener("dragstart", (event) => {
    event.dataTransfer.setData("application/x-goho-unit", tile.dataset.unit);
    event.dataTransfer.effectAllowed = "copy";
  });
});

document.querySelectorAll("[data-add-lane]").forEach((button) => {
  button.addEventListener("click", () => {
    const lane = button.dataset.addLane;
    const menu = $(`[data-quick-menu="${lane}"]`);
    menu.hidden = !menu.hidden;
    button.setAttribute("aria-expanded", String(!menu.hidden));
    lastLane = lane;
  });
});
document.querySelectorAll("[data-quick-menu]").forEach((menu) => {
  menu.querySelectorAll("[data-quick-unit]").forEach((choice) => choice.addEventListener("click", () => {
    menu.hidden = true;
    $(`[data-add-lane="${menu.dataset.quickMenu}"]`).setAttribute("aria-expanded", "false");
    addFromLibrary(choice.dataset.quickUnit, menu.dataset.quickMenu);
  }));
});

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
  if (!removeButton) return;
  const id = removeButton.dataset.removeNode;
  draft = removeNode(draft, id);
  if (selectedNodeId === id) selectedNodeId = "osc-main";
  changed();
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
  lane.addEventListener("dragleave", (event) => {
    if (!lane.contains(event.relatedTarget)) lane.closest(".lane, .post-lane")?.classList.remove("is-drop-target");
  });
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
        draft = addNode(draft, unitType, destination);
        selectedNodeId = draft[destination].at(-1)?.id || selectedNodeId;
        lastLane = destination === "post_merge" ? "chain_a" : destination;
      }
      changed();
    } catch (error) { showToast(error.message); }
  });
});

document.addEventListener("input", (event) => {
  const input = event.target.closest(".param-input");
  if (!input) return;
  const nodeId = input.dataset.paramNode;
  const parameterId = input.dataset.paramId;
  const node = getNode(nodeId);
  const spec = NODE_DEFINITIONS[node.type].parameters[parameterId];
  const raw = spec.percent ? Number(input.value) / 100 : Number(input.value);
  draft = setParameter(draft, nodeId, parameterId, raw);
  const updatedNode = getNode(nodeId);
  setStatus("LOCAL DRAFT");
  $("#validationIcon").textContent = "—";
  $("#validationMessage").textContent = "Draft changed. Run the local structure check again.";
  const output = $(`[data-param-value="${parameterId}"]`, $("#inspectorBody"));
  if (output) output.textContent = formatValue(spec, updatedNode.params[parameterId]);
  renderGraph();
  renderJSON();
  persist();
});

document.addEventListener("change", (event) => {
  const input = event.target.closest(".param-input, .param-select");
  if (!input) return;
  const node = getNode(input.dataset.paramNode);
  const spec = NODE_DEFINITIONS[node.type].parameters[input.dataset.paramId];
  const value = spec.percent && input.matches(".param-input") ? Number(input.value) / 100 : input.matches(".param-input") ? Number(input.value) : input.value;
  draft = setParameter(draft, input.dataset.paramNode, input.dataset.paramId, value);
  changed();
});

document.addEventListener("click", (event) => {
  const remove = event.target.closest("[data-remove-mapping]");
  if (remove) {
    draft = removeMapping(draft, remove.dataset.removeMapping);
    changed();
  }
});

$("#validateDraft").addEventListener("click", () => {
  const result = validateLocalDraft(draft);
  $("#validationIcon").textContent = result.valid ? "✓" : "!";
  $("#validationIcon").style.color = result.valid ? "var(--green)" : "var(--red)";
  $("#validationMessage").textContent = result.valid ? "Local graph structure is valid. Device schema validation is still pending." : result.errors.join(" ");
  if (result.valid) setStatus("LOCAL VALIDATED", true);
  else setStatus("LOCAL DRAFT");
});

$("#exportDraft").addEventListener("click", () => {
  const blob = new Blob([JSON.stringify(createLocalConfigDraft(draft), null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = "goho-modular-graph-local-draft.json";
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});

$("#resetDraft").addEventListener("click", () => {
  draft = createDefaultDraft();
  selectedNodeId = "osc-main";
  selectedMappingParameter = null;
  changed();
  showToast("Local graph draft reset.");
});

render();
