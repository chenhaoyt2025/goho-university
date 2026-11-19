import {
  CUSTOM_NODE_REGISTRY,
  createCustomNode,
  refreshExposedParameters,
} from "./patch_adapter.mjs";

const nodeLabels = {
  "audio.input": "Audio Input",
  "filter.lowpass": "Lowpass Filter",
  gain: "Gain",
  "audio.output": "Audio Output",
  "oscillator.sine": "Sine Oscillator",
  mixer: "Mixer",
  reverb: "GOHO Reverb",
};

const controlsFor = (node) => {
  switch (node.type) {
    case "filter.lowpass":
      return [["cutoff_hz", "Cutoff (Hz)", 20, 20000, 1], ["resonance", "Resonance", 0, 1, 0.001]];
    case "gain": return [["gain", "Gain", 0, 4, 0.01]];
    case "oscillator.sine":
      return [["frequency_hz", "Frequency (Hz)", 1, 20000, 1], ["amplitude", "Amplitude", 0, 1, 0.001]];
    case "mixer": return node.parameters.input_gains.map((value, index) =>
      [`input_gains.${index}`, `Input ${index + 1}`, 0, 4, 0.01]);
    case "reverb":
      return [["mix", "Mix", 0, 1, 0.001], ["time", "Time", 0, 1, 0.001],
        ["density", "Density", 0, 0.8, 0.001], ["diffusion", "Diffusion", 0, 0.8, 0.001]];
    default: return [];
  }
};

function readPath(object, path) {
  return path.split(".").reduce((value, key) => value[key], object);
}

function writePath(object, path, value) {
  const parts = path.split(".");
  const key = parts.pop();
  const target = parts.reduce((current, part) => current[part], object);
  target[key] = value;
}

/** Two renderings of the same definition object; view layout never changes DSP edges. */
export class CustomModuleEditor {
  constructor(root, definition, onChange = () => {}) {
    this.root = root;
    this.definition = definition;
    this.onChange = onChange;
    this.view = "cable";
    this.pendingSource = null;
    this.root.innerHTML = `
      <div class="custom-toolbar">
        <button type="button" data-view="cable">Cable View</button>
        <button type="button" data-view="designer">Designer View</button>
        <select aria-label="DSP node type"></select>
        <button type="button" data-action="add">Add node</button>
        <span class="graph-hint">Connect an output dot to an input dot. Both views edit the same patch.</span>
      </div>
      <div class="graph-workspace">
        <div class="graph-stage"></div>
        <div class="graph-connections"></div>
      </div>
      <p class="graph-status" role="status"></p>`;
    this.stage = this.root.querySelector(".graph-stage");
    this.connections = this.root.querySelector(".graph-connections");
    this.status = this.root.querySelector(".graph-status");
    this.typeSelect = this.root.querySelector("select");
    for (const type of Object.keys(CUSTOM_NODE_REGISTRY)) {
      if (type === "audio.input" || type === "audio.output") continue;
      const option = document.createElement("option");
      option.value = type;
      option.textContent = nodeLabels[type];
      this.typeSelect.append(option);
    }
    this.root.querySelectorAll("[data-view]").forEach((button) =>
      button.addEventListener("click", () => this.setView(button.dataset.view)));
    this.root.querySelector('[data-action="add"]')
      .addEventListener("click", () => this.addNode(this.typeSelect.value));
    this.render();
  }

  setDefinition(definition) {
    this.definition = definition;
    this.pendingSource = null;
    this.render();
  }

  setView(view) {
    if (view !== "cable" && view !== "designer") throw new Error(`Unknown editor view ${view}`);
    this.view = view;
    this.render();
  }

  addNode(type) {
    const idBase = type.replaceAll(".", "-");
    let index = 1;
    let id = `${idBase}-${index}`;
    const ids = new Set(this.definition.nodes.map((node) => node.id));
    while (ids.has(id)) id = `${idBase}-${++index}`;
    const node = createCustomNode(type, id);
    this.definition.nodes.push(node);
    const positions = this.definition.view_layout.cable.positions;
    positions.push({ node_id: id, x: 60 + ((this.definition.nodes.length - 1) % 4) * 255,
      y: 50 + Math.floor((this.definition.nodes.length - 1) / 4) * 230 });
    this.#refresh();
    this.status.textContent = `${nodeLabels[type]} added; connect its ports to complete a path.`;
  }

  render() {
    const definition = this.definition;
    const positions = this.#positionsForCurrentView();
    this.stage.className = `graph-stage ${this.view}`;
    this.stage.replaceChildren();
    this.stage.style.width = `${Math.max(1240, ...[...positions.values()].map((p) => p.x + 250))}px`;
    this.stage.style.height = `${Math.max(610, ...[...positions.values()].map((p) => p.y + 240))}px`;

    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.classList.add("graph-cables");
    svg.setAttribute("width", this.stage.style.width);
    svg.setAttribute("height", this.stage.style.height);
    svg.setAttribute("viewBox", `0 0 ${parseFloat(this.stage.style.width)} ${parseFloat(this.stage.style.height)}`);
    for (const [index, edge] of definition.connections.entries()) {
      const from = positions.get(edge.source_node_id);
      const to = positions.get(edge.destination_node_id);
      if (!from || !to) continue;
      const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
      const x1 = from.x + 218;
      const y1 = from.y + 78;
      const x2 = to.x;
      const y2 = to.y + 78 + this.#inputPortIndex(edge) * 22;
      const bend = Math.max(35, (x2 - x1) * 0.45);
      path.setAttribute("d", `M ${x1} ${y1} C ${x1 + bend} ${y1}, ${x2 - bend} ${y2}, ${x2} ${y2}`);
      path.setAttribute("class", "graph-cable");
      svg.append(path);
    }
    this.stage.append(svg);

    for (const node of definition.nodes) {
      const position = positions.get(node.id);
      const card = document.createElement("article");
      card.className = "dsp-node";
      card.dataset.nodeId = node.id;
      card.style.left = `${position.x}px`;
      card.style.top = `${position.y}px`;
      const header = document.createElement("header");
      header.innerHTML = `<strong>${nodeLabels[node.type]}</strong><small>${node.id}</small>`;
      card.append(header);

      const inputs = node.ports.inputs.map((port) => this.#portButton(node, port, "input"));
      const outputs = node.ports.outputs.map((port) => this.#portButton(node, port, "output"));
      const portRow = document.createElement("div");
      portRow.className = "node-ports";
      const inputBox = document.createElement("div");
      inputBox.className = "node-inputs";
      inputs.forEach((button) => inputBox.append(button));
      const outputBox = document.createElement("div");
      outputBox.className = "node-outputs";
      outputs.forEach((button) => outputBox.append(button));
      portRow.append(inputBox, outputBox);
      card.append(portRow);

      const controls = document.createElement("div");
      controls.className = "node-controls";
      for (const [path, label, minimum, maximum, step] of controlsFor(node)) {
        const wrap = document.createElement("label");
        const input = document.createElement("input");
        input.type = "range";
        input.min = String(minimum);
        input.max = String(maximum);
        input.step = String(step);
        input.value = String(readPath(node.parameters, path));
        const value = document.createElement("output");
        value.textContent = Number(input.value).toPrecision(3);
        input.addEventListener("input", () => {
          const next = Number(input.value);
          const currentNode = this.definition.nodes.find((entry) => entry.id === node.id);
          writePath(currentNode.parameters, path, next);
          value.textContent = String(next);
          this.#refresh(false);
        });
        wrap.append(document.createTextNode(label), input, value);
        controls.append(wrap);
      }
      if (controls.childElementCount) card.append(controls);
      if (node.type !== "audio.input" && node.type !== "audio.output") {
        const remove = document.createElement("button");
        remove.type = "button";
        remove.className = "remove-node";
        remove.textContent = "Remove node";
        remove.addEventListener("click", () => this.removeNode(node.id));
        card.append(remove);
      }
      if (this.view === "cable") this.#enableDrag(header, node.id);
      this.stage.append(card);
    }
    this.#renderConnectionList();
  }

  removeNode(nodeId) {
    const node = this.definition.nodes.find((entry) => entry.id === nodeId);
    if (!node || node.type === "audio.input" || node.type === "audio.output") return;
    this.definition.nodes = this.definition.nodes.filter((entry) => entry.id !== nodeId);
    this.definition.connections = this.definition.connections.filter((edge) =>
      edge.source_node_id !== nodeId && edge.destination_node_id !== nodeId);
    this.definition.view_layout.cable.positions =
      this.definition.view_layout.cable.positions.filter((item) => item.node_id !== nodeId);
    this.#refresh();
  }

  #portButton(node, port, direction) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = `port ${direction}`;
    button.textContent = `${direction === "input" ? "●" : "●"} ${port.id}`;
    button.title = `${node.id}.${port.id} (${direction})`;
    button.addEventListener("click", () => this.#selectPort(node, port, direction));
    return button;
  }

  #selectPort(node, port, direction) {
    if (direction === "output") {
      this.pendingSource = { node, port };
      this.status.textContent = `Source selected: ${node.id}.${port.id}. Choose a destination input.`;
      return;
    }
    if (!this.pendingSource) {
      this.status.textContent = "Choose an output first.";
      return;
    }
    const edge = {
      source_node_id: this.pendingSource.node.id,
      source_port_id: this.pendingSource.port.id,
      destination_node_id: node.id,
      destination_port_id: port.id,
    };
    if (this.definition.connections.some((item) =>
      item.destination_node_id === node.id && item.destination_port_id === port.id)) {
      this.status.textContent = "That input already has a cable. Remove its current cable first.";
      return;
    }
    this.definition.connections.push(edge);
    this.status.textContent = `Connected ${edge.source_node_id}.${edge.source_port_id} to ${node.id}.${port.id}. Apply validates the complete graph.`;
    this.pendingSource = null;
    this.#refresh();
  }

  #renderConnectionList() {
    this.connections.replaceChildren();
    const title = document.createElement("strong");
    title.textContent = `Connections (${this.definition.connections.length})`;
    this.connections.append(title);
    this.definition.connections.forEach((edge, index) => {
      const row = document.createElement("div");
      row.className = "connection-row";
      const text = document.createElement("span");
      text.textContent = `${edge.source_node_id}.${edge.source_port_id} → ${edge.destination_node_id}.${edge.destination_port_id}`;
      const remove = document.createElement("button");
      remove.type = "button";
      remove.textContent = "Remove";
      remove.addEventListener("click", () => {
        this.definition.connections.splice(index, 1);
        this.#refresh();
      });
      row.append(text, remove);
      this.connections.append(row);
    });
  }

  #inputPortIndex(edge) {
    if (edge.destination_port_id.startsWith("in."))
      return Number(edge.destination_port_id.slice(3));
    return 0;
  }

  #positionsForCurrentView() {
    if (this.view === "cable") {
      const positions = new Map(this.definition.view_layout.cable.positions.map((item) =>
        [item.node_id, { x: item.x, y: item.y }]));
      this.definition.nodes.forEach((node, index) => {
        if (!positions.has(node.id)) {
          const position = { x: 40 + index * 230, y: 40 };
          positions.set(node.id, position);
          this.definition.view_layout.cable.positions.push({ node_id: node.id, ...position });
        }
      });
      return positions;
    }
    const incoming = new Map(this.definition.nodes.map((node) => [node.id, 0]));
    const outgoing = new Map(this.definition.nodes.map((node) => [node.id, []]));
    for (const edge of this.definition.connections) {
      incoming.set(edge.destination_node_id, incoming.get(edge.destination_node_id) + 1);
      outgoing.get(edge.source_node_id).push(edge.destination_node_id);
    }
    const queue = this.definition.nodes.filter((node) => incoming.get(node.id) === 0)
      .map((node) => node.id);
    const degree = new Map(incoming);
    const level = new Map(queue.map((id) => [id, 0]));
    for (let index = 0; index < queue.length; index++) {
      const id = queue[index];
      for (const destination of outgoing.get(id)) {
        level.set(destination, Math.max(level.get(destination) ?? 0, level.get(id) + 1));
        degree.set(destination, degree.get(destination) - 1);
        if (degree.get(destination) === 0) queue.push(destination);
      }
    }
    const rows = new Map();
    return new Map(this.definition.nodes.map((node) => {
      const column = level.get(node.id) ?? 0;
      const row = rows.get(column) ?? 0;
      rows.set(column, row + 1);
      return [node.id, { x: 30 + column * 255, y: 35 + row * 220 }];
    }));
  }

  #enableDrag(handle, nodeId) {
    let start = null;
    handle.addEventListener("pointerdown", (event) => {
      if (event.target.closest("button")) return;
      const position = this.definition.view_layout.cable.positions.find((item) => item.node_id === nodeId);
      if (!position) return;
      start = { x: event.clientX, y: event.clientY, baseX: position.x, baseY: position.y };
      handle.setPointerCapture(event.pointerId);
    });
    handle.addEventListener("pointermove", (event) => {
      if (!start) return;
      const position = this.definition.view_layout.cable.positions.find((item) => item.node_id === nodeId);
      position.x = Math.max(0, start.baseX + event.clientX - start.x);
      position.y = Math.max(0, start.baseY + event.clientY - start.y);
      const card = this.stage.querySelector(`[data-node-id="${CSS.escape(nodeId)}"]`);
      card.style.left = `${position.x}px`;
      card.style.top = `${position.y}px`;
    });
    handle.addEventListener("pointerup", () => {
      if (!start) return;
      start = null;
      this.#refresh(false);
    });
  }

  #refresh(render = true) {
    this.definition = refreshExposedParameters(this.definition);
    this.onChange(this.definition);
    if (render) this.render();
  }
}
