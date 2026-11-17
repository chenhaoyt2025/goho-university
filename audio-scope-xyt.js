import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const POINTS = 192;
const ROWS = 32;
const clamp = (v, lo = -1, hi = 1) => Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : 0));
const smooth = (v) => v * v * (3 - 2 * v);

function decayValue(age, mode, curve) {
  const t = clamp(age, 0, 1);
  switch (mode) {
    case 'linear': return t;
    case 'ease-in': return t ** curve;
    case 'ease-out': return 1 - (1 - t) ** curve;
    case 'smooth': return smooth(t) ** Math.max(0.35, curve * 0.5);
    default: return (1 - Math.exp(-curve * t)) / (1 - Math.exp(-curve));
  }
}

function oscillatorAt(index, time, config) {
  const phase = (index / (POINTS - 1) * Math.PI * 2 * (config.oscillatorCycles || 2)) + time * config.oscillatorRate;
  const sine = Math.sin(phase);
  switch (config.oscillator) {
    case 'triangle': return 2 / Math.PI * Math.asin(sine);
    case 'saw': return 2 * ((phase / (Math.PI * 2)) % 1 + 1) % 1 - 1;
    case 'square': return Math.sign(sine);
    case 'complex': return clamp((Math.sin(phase) + 0.52 * Math.sin(phase * 2.31) + 0.28 * Math.sin(phase * 3.73)) / 1.8);
    case 'pm': return Math.sin(phase + 1.4 * Math.sin(phase * 0.37));
    case 'fm': return Math.sin(phase + 3.2 * Math.sin(phase * 0.19));
    case 'harmonic': return clamp((Math.sin(phase) + Math.sin(phase * 2) / 2 + Math.sin(phase * 3) / 3) / 1.83);
    default: return sine;
  }
}

function valueAt(source, frame, index, age, time, config) {
  const l = frame.left[index] || 0;
  const r = frame.right[index] || 0;
  switch (source) {
    case 'right': return r;
    case 'mono': return frame.aux?.[index] ?? (l + r) * 0.5;
    case 'time': return index / (POINTS - 1) * 2 - 1;
    case 'envelope': return frame.envelope * 2 - 1;
    case 'spectrum': return (frame.spectrum[index] ?? 0) * 2 - 1;
    case 'phase': return Math.atan2(r, l) / Math.PI;
    case 'oscillator': return oscillatorAt(index, time, config);
    case 'curvature': {
      const before = frame.left[Math.max(0, index - 1)] || 0;
      const after = frame.left[Math.min(POINTS - 1, index + 1)] || 0;
      return clamp((after - 2 * l + before) * 7);
    }
    default: return l;
  }
}

const DEFAULTS = {
  preset: 'cone', x: 'left', y: 'right', z: 'time', symmetry: 'rotation', symmetryCount: 4,
  depthSpread: -90, curvature: 8, decayMode: 'exponential', decayCurve: 1.4,
  oscillator: 'sine', oscillatorRate: 1.3, oscillatorCycles: 2, auxChannel: -1,
  centerX: 0, centerY: 0, rotation: 0, mirror: true, sector: false, spatial: true,
  style: 'surface', mono: false, gain: 1,
};

export class AudioScopeXyt {
  constructor(canvas) {
    this.canvas = canvas;
    this.config = { ...DEFAULTS };
    this.history = [];
    this.lastCapture = 0;
    this.captureInterval = 1000 / 30;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#050608');
    this.camera = new THREE.PerspectiveCamera(38, 1, 0.05, 80);
    this.camera.position.set(2.3, 1.5, 3.5);
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.scene.add(new THREE.AmbientLight(0xffffff, 1.6));
    const key = new THREE.DirectionalLight(0xffffff, 2.4);
    key.position.set(-2.5, 3.5, 4);
    this.scene.add(key);
    const rim = new THREE.DirectionalLight(0xbfc9d2, 1.25);
    rim.position.set(2, -1, -3);
    this.scene.add(rim);
    this.geometry = this.createGeometry();
    this.material = new THREE.MeshStandardMaterial({
      color: 0xc9cdd1, vertexColors: true, roughness: 0.72, metalness: 0.04,
      side: THREE.DoubleSide, wireframe: false, flatShading: false,
    });
    this.mesh = new THREE.Mesh(this.geometry, this.material);
    this.mesh.frustumCulled = false;
    this.scene.add(this.mesh);
    this.grid = new THREE.GridHelper(3.4, 28, 0x34383c, 0x1b1e22);
    this.grid.material.transparent = true;
    this.grid.material.opacity = 0.22;
    this.scene.add(this.grid);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.065;
    this.controls.minDistance = 1.2;
    this.controls.maxDistance = 8;
    this.controls.target.set(0, 0, 0);
    this.controls.update();
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(canvas);
    this.resize();
  }

  createGeometry() {
    this.maxCopies = 6;
    this.vertexCount = ROWS * POINTS * this.maxCopies;
    const positions = new Float32Array(this.vertexCount * 3);
    const colors = new Float32Array(this.vertexCount * 3);
    const indices = new Uint16Array(this.maxCopies * (ROWS - 1) * (POINTS - 1) * 6);
    let indexOffset = 0;
    for (let copy = 0; copy < this.maxCopies; copy++) {
      const base = copy * ROWS * POINTS;
      for (let row = 0; row < ROWS - 1; row++) {
        for (let point = 0; point < POINTS - 1; point++) {
          const a = base + row * POINTS + point;
          const b = a + POINTS;
          indices[indexOffset] = a;
          indices[indexOffset + 1] = b;
          indices[indexOffset + 2] = a + 1;
          indices[indexOffset + 3] = a + 1;
          indices[indexOffset + 4] = b;
          indices[indexOffset + 5] = b + 1;
          indexOffset += 6;
        }
      }
    }
    this.fullIndices = indices;
    this.activeIndices = new Uint16Array(indices.length);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3).setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(this.vertexCount * 3), 3).setUsage(THREE.DynamicDrawUsage));
    geometry.setIndex(new THREE.BufferAttribute(indices, 1));
    return geometry;
  }

  setConfig(config) {
    const styleChanged = config.style !== undefined && config.style !== this.config.style;
    this.config = { ...this.config, ...config };
    this.config.symmetryCount = Math.max(2, Math.min(6, Number(this.config.symmetryCount) || 4));
    if (styleChanged) {
      this.material.wireframe = this.config.style === 'mesh';
      this.material.needsUpdate = true;
    }
  }

  resize() {
    const width = Math.max(1, this.canvas.clientWidth);
    const height = Math.max(1, this.canvas.clientHeight);
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  capture(left, right, frequencyLeft, frequencyRight, aux, now) {
    const leftPoints = new Float32Array(POINTS);
    const rightPoints = new Float32Array(POINTS);
    const auxPoints = aux ? new Float32Array(POINTS) : null;
    let square = 0;
    for (let i = 0; i < POINTS; i++) {
      const sourceIndex = Math.floor(i / (POINTS - 1) * (left.length - 1));
      leftPoints[i] = clamp((left[sourceIndex] || 0) * this.config.gain);
      rightPoints[i] = clamp((right[sourceIndex] || 0) * this.config.gain);
      if (auxPoints) auxPoints[i] = aux[sourceIndex] || 0;
      square += leftPoints[i] ** 2 + rightPoints[i] ** 2;
    }
    const sourceSpectrum = this.config.mono ? frequencyLeft : combineSpectrum(frequencyLeft, frequencyRight);
    const spectrum = new Float32Array(POINTS);
    for (let i = 0; i < POINTS; i++) {
      const index = Math.min(sourceSpectrum.length - 1, Math.floor(i / (POINTS - 1) * (sourceSpectrum.length - 1)));
      spectrum[i] = clamp((sourceSpectrum[index] + 100) / 100, 0, 1);
    }
    this.history.push({ left: leftPoints, right: rightPoints, aux: auxPoints, spectrum, envelope: Math.min(1, Math.sqrt(square / (POINTS * 2)) * 3) });
    if (this.history.length > ROWS) this.history.shift();
    this.lastCapture = now;
  }

  render({ left, right, frequencyLeft, frequencyRight, aux, time = 0, config = {} }) {
    this.setConfig({ ...config, mono: Boolean(config.mono) });
    if (!left?.length || !right?.length || !frequencyLeft?.length) return;
    const now = performance.now();
    if (now - this.lastCapture >= this.captureInterval) this.capture(left, right, frequencyLeft, frequencyRight || frequencyLeft, aux, now);
    this.updateGeometry(time);
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }

  updateGeometry(time) {
    const position = this.geometry.attributes.position.array;
    const color = this.geometry.attributes.color.array;
    position.fill(0);
    color.fill(0);
    const count = this.history.length;
    const symmetryCount = this.config.symmetry === 'rotation' || this.config.symmetry === 'kaleidoscope' || this.config.symmetry === 'tile'
      ? this.config.symmetryCount : this.config.symmetry === 'center' ? 2 : this.config.symmetry === 'mirror' ? (this.config.mirror ? 2 : 1) : 1;
    const angle = Number(this.config.rotation) * Math.PI / 180;
    const centerX = Number(this.config.centerX) / 100;
    const centerY = Number(this.config.centerY) / 100;
    const spread = Number(this.config.depthSpread);
    const curve = Number(this.config.curvature) / 100;
    const depth = 2.6;
    const availableCopies = Math.min(this.maxCopies, symmetryCount);
    const activeRows = Math.max(1, count);
    let activeIndexCount = 0;
    for (let copy = 0; copy < availableCopies; copy++) {
      const copyAngle = this.config.symmetry === 'rotation' || this.config.symmetry === 'kaleidoscope' || this.config.symmetry === 'tile'
        ? copy * Math.PI * 2 / symmetryCount + angle
        : angle;
      for (let rowIndex = 0; rowIndex < count; rowIndex++) {
        const frame = this.history[rowIndex];
        const age = count <= 1 ? 0 : 1 - rowIndex / (count - 1);
        const shapedAge = decayValue(age, this.config.decayMode, Number(this.config.decayCurve));
        const radius = 1 + spread / 100 * age;
        const zAge = depth / 2 - age * depth;
        const brightness = 0.08 + (1 - shapedAge) * 0.72;
        for (let point = 0; point < POINTS; point++) {
          let x = valueAt(this.config.x, frame, point, age, time, this.config);
          let y = valueAt(this.config.y, frame, point, age, time, this.config);
          let zMap = valueAt(this.config.z, frame, point, age, time, this.config);
          x = (x + centerX) * radius;
          y = (y + centerY) * radius;
          const curvatureBend = curve * Math.sin((zAge + 1.3) * Math.PI) * (0.25 + Math.abs(x) * 0.18);
          x += curvatureBend;
          y += curve * Math.sin((zAge + x) * Math.PI * 0.7) * 0.25;
          if (this.config.sector && this.config.symmetry === 'kaleidoscope') {
            const sectorAngle = Math.PI * 2 / symmetryCount;
            const a = Math.atan2(y, x);
            const folded = ((a % sectorAngle) + sectorAngle) % sectorAngle;
            const half = sectorAngle / 2;
            const mirroredAngle = folded > half ? sectorAngle - folded : folded;
            const r = Math.hypot(x, y);
            x = Math.cos(mirroredAngle) * r;
            y = Math.sin(mirroredAngle) * r;
          }
          let sx;
          let sy;
          if (this.config.symmetry === 'tile') {
            const tile = (copy - (symmetryCount - 1) / 2) * 0.72;
            sx = x + tile;
            sy = y;
          } else if (this.config.symmetry === 'center' && copy === 1) {
            sx = -x; sy = -y;
          } else if (this.config.symmetry === 'mirror' && copy === 1 && this.config.mirror) {
            sx = -x; sy = y;
          } else if (this.config.spatial && (this.config.symmetry === 'rotation' || this.config.symmetry === 'kaleidoscope')) {
            sx = x; sy = y;
          } else {
            sx = x * Math.cos(copyAngle) - y * Math.sin(copyAngle);
            sy = x * Math.sin(copyAngle) + y * Math.cos(copyAngle);
          }
          if (!this.config.mirror && this.config.symmetry === 'mirror' && copy === 1) { sx = x; sy = y; }
          let z = zAge + (this.config.spatial ? zMap * 0.36 : 0);
          if (this.config.spatial && (this.config.symmetry === 'rotation' || this.config.symmetry === 'kaleidoscope')) {
            const rotate = copyAngle;
            const ax = 0.24, ay = 0.94, az = 0.24;
            const cos = Math.cos(rotate), sin = Math.sin(rotate);
            const dot = ax * sx + ay * sy + az * z;
            const crossX = ay * z - az * sy;
            const crossY = az * sx - ax * z;
            const crossZ = ax * sy - ay * sx;
            const rotatedX = sx * cos + crossX * sin + ax * dot * (1 - cos);
            const rotatedY = sy * cos + crossY * sin + ay * dot * (1 - cos);
            const rotatedZ = z * cos + crossZ * sin + az * dot * (1 - cos);
            sx = rotatedX;
            sy = rotatedY;
            z = rotatedZ;
          }
          const vertex = (copy * ROWS * POINTS + rowIndex * POINTS + point) * 3;
          position[vertex] = sx;
          position[vertex + 1] = sy;
          position[vertex + 2] = z;
          const audio = (Math.abs(frame.left[point]) + Math.abs(frame.right[point])) * 0.5;
          const light = clamp(brightness * (0.55 + audio * 2.2), 0.025, 0.92);
          color[vertex] = light;
          color[vertex + 1] = light;
          color[vertex + 2] = light;
        }
      }
    }
    this.geometry.attributes.position.needsUpdate = true;
    this.geometry.attributes.color.needsUpdate = true;
    for (let copy = 0; copy < availableCopies; copy++) {
      const copyBase = copy * ROWS * POINTS;
      for (let row = 0; row < activeRows - 1; row++) {
        const rowBase = copyBase + row * POINTS;
        for (let point = 0; point < POINTS - 1; point++) {
          const a = rowBase + point;
          const b = a + POINTS;
          this.activeIndices[activeIndexCount] = a;
          this.activeIndices[activeIndexCount + 1] = b;
          this.activeIndices[activeIndexCount + 2] = a + 1;
          this.activeIndices[activeIndexCount + 3] = a + 1;
          this.activeIndices[activeIndexCount + 4] = b;
          this.activeIndices[activeIndexCount + 5] = b + 1;
          activeIndexCount += 6;
        }
      }
    }
    this.geometry.clearGroups();
    const indicesPerCopy = (ROWS - 1) * (POINTS - 1) * 6;
    const indicesPerActiveRow = (POINTS - 1) * 6;
    for (let copy = 0; copy < availableCopies; copy++) {
      this.geometry.addGroup(copy * indicesPerCopy, Math.max(0, (activeRows - 1) * indicesPerActiveRow), 0);
    }
    this.geometry.setDrawRange(0, this.geometry.index.count);
    this.updateNormals(activeIndexCount, activeRows, availableCopies);
    this.grid.visible = count > 0;
  }

  updateNormals(indexCount, activeRows, copies) {
    const position = this.geometry.attributes.position.array;
    const normal = this.geometry.attributes.normal.array;
    normal.fill(0);
    for (let i = 0; i < indexCount; i += 3) {
      const ia = this.activeIndices[i] * 3;
      const ib = this.activeIndices[i + 1] * 3;
      const ic = this.activeIndices[i + 2] * 3;
      const abx = position[ib] - position[ia];
      const aby = position[ib + 1] - position[ia + 1];
      const abz = position[ib + 2] - position[ia + 2];
      const acx = position[ic] - position[ia];
      const acy = position[ic + 1] - position[ia + 1];
      const acz = position[ic + 2] - position[ia + 2];
      const nx = aby * acz - abz * acy;
      const ny = abz * acx - abx * acz;
      const nz = abx * acy - aby * acx;
      normal[ia] += nx; normal[ia + 1] += ny; normal[ia + 2] += nz;
      normal[ib] += nx; normal[ib + 1] += ny; normal[ib + 2] += nz;
      normal[ic] += nx; normal[ic + 1] += ny; normal[ic + 2] += nz;
    }
    for (let copy = 0; copy < copies; copy++) {
      for (let row = 0; row < activeRows; row++) {
        const start = (copy * ROWS * POINTS + row * POINTS) * 3;
        for (let point = 0; point < POINTS; point++) {
          const index = start + point * 3;
          const length = Math.hypot(normal[index], normal[index + 1], normal[index + 2]) || 1;
          normal[index] /= length;
          normal[index + 1] /= length;
          normal[index + 2] /= length;
        }
      }
    }
    this.geometry.attributes.normal.needsUpdate = true;
  }

  clear() {
    this.history.length = 0;
    this.lastCapture = 0;
    this.renderer.clear(true, true, true);
  }

  dispose() {
    this.resizeObserver?.disconnect();
    this.controls.dispose();
    this.geometry.dispose();
    this.material.dispose();
    this.renderer.dispose();
  }
}

function combineSpectrum(left, right) {
  const length = Math.min(left?.length || 0, right?.length || 0);
  const result = new Float32Array(length);
  for (let i = 0; i < length; i++) result[i] = Math.max(left[i], right[i]);
  return result;
}
