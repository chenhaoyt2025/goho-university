import * as THREE from 'three';

const BAND_COUNT = 72;
const HISTORY_FRAMES = 30;
const MESH_ROWS = HISTORY_FRAMES;
const MIN_HZ = 22;
const MAX_HZ = 20000;

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export class AudioScopeWaterfall {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: false,
      alpha: false,
      powerPreference: 'low-power',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.setClearColor(0x050b13, 1);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x050b13);
    this.camera = new THREE.PerspectiveCamera(42, 1, 0.1, 40);
    this.view = 'perspective';
    this.setView(this.view);

    this.grid = new THREE.GridHelper(5.3, 20, 0x315d72, 0x173246);
    this.grid.position.y = 0.015;
    for (const material of Array.isArray(this.grid.material) ? this.grid.material : [this.grid.material]) {
      material.transparent = true;
      material.opacity = 0.22;
    }
    this.scene.add(this.grid);
    this.channelMeshes = [
      this.createChannelMesh(-1),
      this.createChannelMesh(1),
    ];
    this.scene.add(...this.channelMeshes.map((item) => item.mesh));

    this.history = Array.from({ length: 2 }, () =>
      Array.from({ length: HISTORY_FRAMES }, () => new Float32Array(BAND_COUNT)));
    this.historyHead = 0;
    this.historyCount = 0;
    this.nextRowAt = 0;
    this.config = { scale: 'log', style: 'surface', gain: 1 };
    this.lastSize = [0, 0];
    this.drag = null;
    this.bindOrbit();
  }

  createChannelMesh(side) {
    const geometry = new THREE.BufferGeometry();
    const positions = new Float32Array(BAND_COUNT * MESH_ROWS * 3);
    const colors = new Float32Array(BAND_COUNT * MESH_ROWS * 3);
    const indices = new Uint32Array((BAND_COUNT - 1) * (MESH_ROWS - 1) * 6);
    let write = 0;
    for (let row = 0; row < MESH_ROWS - 1; row += 1) {
      for (let band = 0; band < BAND_COUNT - 1; band += 1) {
        const a = row * BAND_COUNT + band;
        const b = a + 1;
        const c = a + BAND_COUNT;
        const d = c + 1;
        indices.set([a, c, b, b, c, d], write);
        write += 6;
      }
    }
    geometry.setIndex(new THREE.BufferAttribute(indices, 1));
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3).setUsage(THREE.DynamicDrawUsage));
    geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.8, 0), 5);
    const material = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      vertexColors: true,
      side: THREE.DoubleSide,
      wireframe: false,
      transparent: true,
      opacity: 0.74,
      depthWrite: false,
    });
    return { geometry, material, mesh: new THREE.Mesh(geometry, material), side };
  }

  bindOrbit() {
    this.canvas.addEventListener('pointerdown', (event) => {
      if (!event.isPrimary || (event.pointerType === 'mouse' && event.button !== 0)) return;
      this.drag = { x: event.clientX, y: event.clientY };
      this.canvas.setPointerCapture(event.pointerId);
    });
    this.canvas.addEventListener('pointermove', (event) => {
      if (!this.drag) return;
      const dx = event.clientX - this.drag.x;
      const dy = event.clientY - this.drag.y;
      this.drag = { x: event.clientX, y: event.clientY };
      const spherical = new THREE.Spherical().setFromVector3(this.camera.position.clone().sub(new THREE.Vector3(0, 0.8, 0)));
      spherical.theta -= dx * 0.008;
      spherical.phi = clamp(spherical.phi + dy * 0.008, 0.12, Math.PI - 0.12);
      this.camera.position.setFromSpherical(spherical).add(new THREE.Vector3(0, 0.8, 0));
      this.camera.lookAt(0, 0.8, 0);
    });
    const stop = () => { this.drag = null; };
    this.canvas.addEventListener('pointerup', stop);
    this.canvas.addEventListener('pointercancel', stop);
    this.canvas.addEventListener('wheel', (event) => {
      event.preventDefault();
      const distance = this.camera.position.length();
      this.camera.position.multiplyScalar(clamp(1 + event.deltaY * 0.001, 0.88, 1.12));
      const nextDistance = this.camera.position.length();
      if (nextDistance < 3 || nextDistance > 14) this.camera.position.setLength(distance);
      this.camera.lookAt(0, 0.8, 0);
    }, { passive: false });
  }

  setView(view) {
    this.view = view;
    this.camera.up.set(0, 1, 0);
    if (view === 'front') this.camera.position.set(0, 1.8, 8.2);
    else if (view === 'top') {
      this.camera.position.set(0, 9.2, 0.001);
      this.camera.up.set(0, 0, -1);
    } else this.camera.position.set(0, 3.5, 6.7);
    this.camera.lookAt(0, 0.8, 0);
    this.camera.updateProjectionMatrix();
  }

  setConfig(config) {
    if (config.scale && config.scale !== this.config.scale) {
      this.historyHead = 0;
      this.historyCount = 0;
      for (const channel of this.history) {
        for (const row of channel) row.fill(0);
      }
    }
    const viewChanged = config.view && config.view !== this.view;
    const styleChanged = config.style && config.style !== this.config.style;
    this.config = { ...this.config, ...config };
    if (styleChanged) {
      for (const item of this.channelMeshes) {
        item.material.wireframe = this.config.style === 'mesh';
        item.material.needsUpdate = true;
      }
    }
    this.grid.visible = this.config.style === 'mesh';
    if (viewChanged) this.setView(config.view);
  }

  resize() {
    const width = Math.max(1, this.canvas.clientWidth);
    const height = Math.max(1, this.canvas.clientHeight);
    if (this.lastSize[0] === width && this.lastSize[1] === height) return;
    this.lastSize = [width, height];
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  makeBandRow(spectrum, sampleRate) {
    const row = new Float32Array(BAND_COUNT);
    const nyquist = sampleRate / 2;
    for (let band = 0; band < BAND_COUNT; band += 1) {
      const t = band / (BAND_COUNT - 1);
      const hz = this.config.scale === 'log'
        ? MIN_HZ * (MAX_HZ / MIN_HZ) ** t
        : MIN_HZ + (nyquist - MIN_HZ) * t;
      const bin = clamp(Math.round((hz / nyquist) * spectrum.length), 0, spectrum.length - 1);
      const db = Number.isFinite(spectrum[bin]) ? spectrum[bin] : -120;
      row[band] = clamp(((db + 90) / 90) * this.config.gain, 0, 1);
    }
    return row;
  }

  pushRow(left, right, sampleRate, now) {
    const interval = 1000 / 60;
    if (now < this.nextRowAt) return;
    this.nextRowAt = now + interval;
    this.history[0][this.historyHead].set(this.makeBandRow(left, sampleRate));
    this.history[1][this.historyHead].set(this.makeBandRow(right, sampleRate));
    this.historyHead = (this.historyHead + 1) % HISTORY_FRAMES;
    this.historyCount = Math.min(this.historyCount + 1, HISTORY_FRAMES);
  }

  updateMesh(channelIndex) {
    const item = this.channelMeshes[channelIndex];
    const positions = item.geometry.attributes.position.array;
    const colors = item.geometry.attributes.color.array;
    const span = 2.55;
    const startX = item.side < 0 ? -2.72 : 0.17;
    let vertex = 0;
    for (let row = 0; row < MESH_ROWS; row += 1) {
      const age = (row / (MESH_ROWS - 1)) * Math.max(0, this.historyCount - 1);
      const age0 = Math.floor(age);
      const age1 = Math.min(age0 + 1, Math.max(this.historyCount - 1, 0));
      const mix = age - age0;
      const historyIndex0 = (this.historyHead - 1 - age0 + HISTORY_FRAMES) % HISTORY_FRAMES;
      const historyIndex1 = (this.historyHead - 1 - age1 + HISTORY_FRAMES) % HISTORY_FRAMES;
      const older = this.history[channelIndex][historyIndex0];
      const newer = this.history[channelIndex][historyIndex1];
      const z = 1.65 - (row / (MESH_ROWS - 1)) * 3.35;
      for (let band = 0; band < BAND_COUNT; band += 1) {
        const level = older[band] + (newer[band] - older[band]) * mix;
        const x = startX + (band / (BAND_COUNT - 1)) * span;
        positions[vertex * 3] = x;
        positions[vertex * 3 + 1] = 0.08 + level * 2.15;
        positions[vertex * 3 + 2] = z;
        const timeFade = 1 - 0.65 * (row / (MESH_ROWS - 1));
        const glow = (0.16 + level * 0.84) * timeFade;
        colors[vertex * 3] = item.side < 0 ? 0.27 * glow : 0.56 * glow;
        colors[vertex * 3 + 1] = item.side < 0 ? 0.68 * glow : 0.76 * glow;
        colors[vertex * 3 + 2] = item.side < 0 ? 0.92 * glow : 0.88 * glow;
        vertex += 1;
      }
    }
    item.geometry.attributes.position.needsUpdate = true;
    item.geometry.attributes.color.needsUpdate = true;
  }

  render(left, right, sampleRate, now) {
    this.resize();
    if (left && right) this.pushRow(left, right, sampleRate, now);
    this.updateMesh(0);
    this.updateMesh(1);
    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    for (const item of this.channelMeshes) {
      item.geometry.dispose();
      item.material.dispose();
    }
    this.grid.geometry.dispose();
    this.grid.material.dispose();
    this.renderer.dispose();
  }
}
