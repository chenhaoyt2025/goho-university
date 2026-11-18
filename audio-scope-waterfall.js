import { applyBandMap, bandCount, buildBandMap, dbToByte } from './spectrum3d/src/bands.js';
import { OrbitCamera } from './spectrum3d/src/camera.js';
import { LOOK } from './spectrum3d/src/look.js';
import { Renderer } from './spectrum3d/src/renderer.js';

const ROW_RATE = 60;
const HISTORY_SECONDS = 0.5;
const HISTORY_ROWS = ROW_RATE * HISTORY_SECONDS;
const SUBDIVISIONS = 8;
const COLUMNS = (127 - 1) * SUBDIVISIONS;
const STYLE_MAP = { surface: 'sculpt', mesh: 'lattice' };
const VIEW_MAP = { perspective: 'perspective', front: 'front', top: 'top' };
const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const sampleBand = (bands, position) => {
  const low = Math.floor(position);
  const high = Math.min(bands.length - 1, low + 1);
  return bands[low] + (bands[high] - bands[low]) * (position - low);
};

function makeLook() {
  const look = structuredClone(LOOK);
  look.palette = 'tungsten';
  look.style = 'sculpt';
  look.size.tail = 1;
  look.labels.seconds = HISTORY_SECONDS / 2;
  look.grid = { ...look.grid, everyFreq: SUBDIVISIONS, everyTime: 1 };
  return look;
}

class SpectrumSceneView {
  constructor(canvas, camera, look) {
    this.canvas = canvas;
    this.camera = camera;
    this.look = look;
    this.gl = canvas.getContext('webgl2', {
      antialias: true,
      alpha: false,
      desynchronized: true,
      powerPreference: 'high-performance',
    });
    if (!this.gl) throw new Error('WebGL2 is required for Spectrum 3D');
    this.renderer = null;
    this.lastSize = [0, 0];
    this.bandMap = null;
    this.leftBands = new Float32Array(bandCount(SUBDIVISIONS));
    this.rightBands = new Float32Array(bandCount(SUBDIVISIONS));
    this.bytes = new Uint8Array(bandCount(SUBDIVISIONS));
    this.nextRowAt = 0;
    this.bindInput();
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
    if (this.lastSize[0] === width && this.lastSize[1] === height) return;
    this.lastSize = [width, height];
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.max(1, Math.round(width * dpr));
    this.canvas.height = Math.max(1, Math.round(height * dpr));
    this.gl.viewport(0, 0, this.canvas.width, this.canvas.height);
  }

  pushSpectra(left, right, sampleRate, fftSize, now, brightness, stereo) {
    const primary = left || right;
    if (!this.renderer || !primary) return;
    if (!this.bandMap || this.bandMap.sampleRate !== sampleRate || this.bandMap.fftSize !== fftSize) {
      this.bandMap = {
        ...buildBandMap(sampleRate, fftSize, SUBDIVISIONS),
        sampleRate,
        fftSize,
      };
    }
    applyBandMap(this.bandMap.map, primary, this.leftBands);
    if (stereo && right) applyBandMap(this.bandMap.map, right, this.rightBands);
    else this.rightBands.set(this.leftBands);
    const gamma = clamp(1 - ((brightness - 1) * 0.75), 0.55, 1.35);
    const center = Math.floor((this.bytes.length - 1) / 2);
    for (let band = 0; band < this.bytes.length; band += 1) {
      let db;
      if (!stereo) {
        db = this.leftBands[band];
      } else if (band < center) {
        const outward = (center - band) / center;
        db = sampleBand(this.leftBands, outward * (this.leftBands.length - 1));
      } else if (band > center) {
        const outward = (band - center) / (this.bytes.length - 1 - center);
        db = sampleBand(this.rightBands, outward * (this.rightBands.length - 1));
      } else {
        db = (this.leftBands[0] + this.rightBands[0]) * 0.5;
      }
      const normalized = clamp((db + 120) / 120, 0, 1);
      const shapedDb = normalized > 0 ? normalized ** gamma * 120 - 120 : -120;
      this.bytes[band] = dbToByte(shapedDb);
    }
    const interval = 1000 / ROW_RATE;
    if (now >= this.nextRowAt) {
      this.renderer.pushRow(this.bytes);
      this.nextRowAt = now + interval;
    }
  }

  draw(now) {
    if (!this.renderer) return;
    this.resize();
    const aspect = this.canvas.width / Math.max(this.canvas.height, 1);
    const { viewProj } = this.camera.matrices(aspect);
    const phase = clamp(1 - (this.nextRowAt - now) / (1000 / ROW_RATE), 0, 1);
    this.renderer.draw({
      viewProj,
      phase,
      rowRate: ROW_RATE,
      spanRows: HISTORY_ROWS,
      layers: { waterfall: true, spectrum: true },
      maxHold: false,
      keys: false,
      tilt: 0,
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
    this.camera = new OrbitCamera(this.look);
    this.view = new SpectrumSceneView(canvas, this.camera, this.look);
    this.config = { style: 'surface', axis: 'semitone', brightness: 1.25 };
    this.mode = null;
    this.rendererReady = false;
    this.ready = this.view.initialize().then(() => {
      this.rendererReady = true;
      return this;
    });
    this.setConfig(this.config);
  }

  setConfig(config) {
    this.config = { ...this.config, ...config };
    this.view.setConfig(this.config);
  }

  setInputMode(mode) {
    const nextMode = mode === 'mono' ? 'mono' : 'stereo';
    if (nextMode === this.mode) return;
    this.mode = nextMode;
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
    this.view.pushSpectra(left, right, sampleRate, fftSize, now, this.config.brightness, this.mode === 'stereo');
    this.view.draw(now);
  }
}
