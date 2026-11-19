import { applyBandMap, bandCount, buildBandMap, dbToByte } from './spectrum3d/src/bands.js';
import { OrbitCamera } from './spectrum3d/src/camera.js';
import { invert, multiply } from './spectrum3d/src/mat4.js';
import { LOOK } from './spectrum3d/src/look.js';
import { Renderer } from './spectrum3d/src/renderer.js?v=0.18.56';

const ROW_RATE = 60;
const HISTORY_SECONDS = 0.5;
const HISTORY_ROWS = ROW_RATE * HISTORY_SECONDS;
const SUBDIVISIONS = 8;
const COLUMNS = (127 - 1) * SUBDIVISIONS;
const STYLE_MAP = { surface: 'sculpt', mesh: 'lattice' };
const VIEW_MAP = { perspective: 'perspective', front: 'front', top: 'top' };
const clamp = (value, low, high) => Math.min(high, Math.max(low, value));

// Mono keeps the original Spectrum 3D axes. In stereo, the newest spectrum sits on X=0;
// history depth is pulled outward along +X for R and -X for L, like two mirrored waterfalls.
const IDENTITY_MODEL = new Float32Array([
  1, 0, 0, 0,
  0, 1, 0, 0,
  0, 0, 1, 0,
  0, 0, 0, 1,
]);
const LEFT_MODEL = new Float32Array([
  0, 0, 1, 0,
  0, 1, 0, 0,
  1, 0, 0, 0,
  -LOOK.size.depth / 2, 0, 0, 1,
]);
const RIGHT_MODEL = new Float32Array([
  0, 0, 1, 0,
  0, 1, 0, 0,
  -1, 0, 0, 0,
  LOOK.size.depth / 2, 0, 0, 1,
]);

function inverseDirection(matrix, direction) {
  const [x, y, z] = direction;
  const inverse = invert(matrix);
  return [
    inverse[0] * x + inverse[4] * y + inverse[8] * z,
    inverse[1] * x + inverse[5] * y + inverse[9] * z,
    inverse[2] * x + inverse[6] * y + inverse[10] * z,
  ];
}

function orientLighting(look, modelTransform) {
  look.surface.keyLight = inverseDirection(modelTransform, LOOK.surface.keyLight);
  look.surface.rimLight = inverseDirection(modelTransform, LOOK.surface.rimLight);
}

function makeLook() {
  const look = structuredClone(LOOK);
  look.palette = 'tungsten';
  look.style = 'sculpt';
  look.size.tail = 1;
  look.labels.seconds = HISTORY_SECONDS / 2;
  look.grid = { ...look.grid, everyFreq: SUBDIVISIONS, everyTime: 1 };
  return look;
}

class SpectrumChannelView {
  constructor(canvas, camera, look, modelTransform, bindInput = false) {
    this.canvas = canvas;
    this.camera = camera;
    this.look = look;
    this.modelTransform = modelTransform;
    this.gl = canvas.getContext('webgl2', {
      antialias: true,
      alpha: false,
      desynchronized: true,
      powerPreference: 'high-performance',
    });
    if (!this.gl) throw new Error('WebGL2 is required for Spectrum 3D');
    this.renderer = null;
    this.bandMap = null;
    this.bands = new Float32Array(bandCount(SUBDIVISIONS));
    this.bytes = new Uint8Array(bandCount(SUBDIVISIONS));
    this.nextRowAt = 0;
    if (bindInput) this.bindInput();
  }

  async initialize() {
    this.renderer = await Renderer.create(this.gl, this.look);
    this.renderer.setBands(SUBDIVISIONS);
    this.renderer.setPalette('tungsten');
    this.renderer.buildMesh(COLUMNS + 1, HISTORY_ROWS, HISTORY_ROWS);
    this.renderer.buildGuides(HISTORY_SECONDS);
  }

  setConfig(config) {
    this.look.style = STYLE_MAP[config.style] || STYLE_MAP.surface;
    this.look.palette = 'tungsten';
    if (this.renderer) this.renderer.melAxis = config.axis === 'mel' ? 1 : 0;
  }

  resize() {
    const width = Math.max(1, this.canvas.clientWidth);
    const height = Math.max(1, this.canvas.clientHeight);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const bufferWidth = Math.max(1, Math.round(width * dpr));
    const bufferHeight = Math.max(1, Math.round(height * dpr));
    if (this.canvas.width !== bufferWidth || this.canvas.height !== bufferHeight) {
      this.canvas.width = bufferWidth;
      this.canvas.height = bufferHeight;
      this.gl.viewport(0, 0, bufferWidth, bufferHeight);
    }
  }

  pushSpectrum(spectrum, sampleRate, fftSize, now, brightness) {
    if (!this.renderer || !spectrum?.length) return;
    if (!this.bandMap || this.bandMap.sampleRate !== sampleRate || this.bandMap.fftSize !== fftSize) {
      this.bandMap = {
        ...buildBandMap(sampleRate, fftSize, SUBDIVISIONS),
        sampleRate,
        fftSize,
      };
    }
    applyBandMap(this.bandMap.map, spectrum, this.bands);
    const gamma = clamp(1 - ((brightness - 1) * 0.75), 0.55, 1.35);
    for (let band = 0; band < this.bytes.length; band += 1) {
      const normalized = clamp((this.bands[band] + 120) / 120, 0, 1);
      const shapedDb = normalized > 0 ? normalized ** gamma * 120 - 120 : -120;
      this.bytes[band] = dbToByte(shapedDb);
    }
    if (now >= this.nextRowAt) {
      this.renderer.pushRow(this.bytes);
      this.nextRowAt = now + 1000 / ROW_RATE;
    }
  }

  draw(now, { clear = true, guides = true } = {}) {
    if (!this.renderer) return;
    this.resize();
    const aspect = this.canvas.width / Math.max(this.canvas.height, 1);
    const { viewProj } = this.camera.matrices(aspect);
    const phase = clamp(1 - (this.nextRowAt - now) / (1000 / ROW_RATE), 0, 1);
    this.renderer.draw({
      viewProj: multiply(viewProj, this.modelTransform),
      metricViewProj: viewProj,
      phase,
      rowRate: ROW_RATE,
      spanRows: HISTORY_ROWS,
      layers: { waterfall: true, spectrum: true },
      maxHold: false,
      keys: false,
      tilt: 0,
      clear,
      guides,
    });
  }

  bindInput() {
    const pointers = new Map();
    let pinch = null;
    const pinchState = () => {
      const [a, b] = [...pointers.values()];
      return {
        distance: Math.max(8, Math.hypot(a.x - b.x, a.y - b.y)),
        centerX: (a.x + b.x) / 2,
        centerY: (a.y + b.y) / 2,
      };
    };
    this.canvas.addEventListener('pointerdown', (event) => {
      if (!event.isPrimary || (event.pointerType === 'mouse' && event.button !== 0)) return;
      this.canvas.setPointerCapture(event.pointerId);
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (pointers.size === 2) pinch = pinchState();
    });
    this.canvas.addEventListener('pointermove', (event) => {
      const pointer = pointers.get(event.pointerId);
      if (!pointer) return;
      const dx = event.clientX - pointer.x;
      const dy = event.clientY - pointer.y;
      pointer.x = event.clientX;
      pointer.y = event.clientY;
      if (pointers.size === 1) this.camera.orbit(dx, dy);
      else if (pointers.size === 2 && pinch) {
        const next = pinchState();
        this.camera.zoomBy(pinch.distance / next.distance);
        this.camera.panBy(next.centerX - pinch.centerX, next.centerY - pinch.centerY, this.canvas.clientHeight);
        pinch = next;
      }
    });
    const release = (event) => {
      pointers.delete(event.pointerId);
      pinch = pointers.size === 2 ? pinchState() : null;
    };
    this.canvas.addEventListener('pointerup', release);
    this.canvas.addEventListener('pointercancel', release);
    this.canvas.addEventListener('wheel', (event) => {
      event.preventDefault();
      this.camera.zoomBy(Math.exp(-event.deltaY * (event.ctrlKey ? 0.01 : 0.0015)));
    }, { passive: false });
  }
}

export class AudioScopeWaterfall {
  constructor(canvas) {
    this.canvas = canvas;
    this.look = makeLook();
    this.rightLook = makeLook();
    orientLighting(this.look, LEFT_MODEL);
    orientLighting(this.rightLook, RIGHT_MODEL);
    this.cameraLook = makeLook();
    this.camera = new OrbitCamera(this.cameraLook);
    this.left = new SpectrumChannelView(canvas, this.camera, this.look, LEFT_MODEL, true);
    this.right = new SpectrumChannelView(canvas, this.camera, this.rightLook, RIGHT_MODEL);
    this.config = { style: 'surface', axis: 'semitone', brightness: 1.25 };
    this.mode = null;
    this.rendererReady = false;
    this.ready = Promise.all([this.left.initialize(), this.right.initialize()]).then(() => {
      this.rendererReady = true;
      return this;
    });
    this.setConfig(this.config);
  }

  setConfig(config) {
    this.config = { ...this.config, ...config };
    this.left.setConfig(this.config);
    this.right.setConfig(this.config);
  }

  setInputMode(mode) {
    const nextMode = mode === 'mono' ? 'mono' : 'stereo';
    if (nextMode === this.mode) return;
    this.mode = nextMode;
    this.left.modelTransform = nextMode === 'mono' ? IDENTITY_MODEL : LEFT_MODEL;
    orientLighting(this.look, this.left.modelTransform);
    if (nextMode === 'stereo') {
      this.cameraLook.size.width = LOOK.size.depth * 2;
      this.cameraLook.size.height = LOOK.size.height;
      this.cameraLook.size.depth = LOOK.size.width;
    } else {
      this.cameraLook.size.width = LOOK.size.width;
      this.cameraLook.size.height = LOOK.size.height;
      this.cameraLook.size.depth = LOOK.size.depth;
    }
    this.canvas.parentElement?.classList.toggle('is-stereo', nextMode === 'stereo');
    this.canvas.parentElement?.classList.toggle('is-mono', nextMode === 'mono');
  }

  setView(view) {
    this.camera.setView(VIEW_MAP[view] || 'perspective');
  }

  render(left, right, sampleRate, now, inputMode = 'stereo') {
    this.setInputMode(String(inputMode).startsWith('MONO') ? 'mono' : 'stereo');
    if (!this.rendererReady) return;
    this.camera.update(1 / ROW_RATE);
    const fftSize = Math.max(2, (left?.length || right?.length || 512) * 2);
    const primary = left?.length ? left : right;
    this.left.pushSpectrum(primary, sampleRate, fftSize, now, this.config.brightness);
    if (this.mode === 'stereo') {
      this.right.pushSpectrum(right?.length ? right : primary, sampleRate, fftSize, now, this.config.brightness);
    }
    this.left.draw(now, { clear: true, guides: true });
    if (this.mode === 'stereo') this.right.draw(now, { clear: false, guides: true });
  }
}
