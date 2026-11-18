import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const POINTS = 192;
const ROWS = 30;
const ROW_RATE = 60;
const AXIS_ID = { left: 0, right: 1, mono: 2, time: 3, envelope: 4, spectrum: 5, phase: 6, oscillator: 7, curvature: 8 };
const SYMMETRY_ID = { rotation: 0, center: 1, mirror: 2, kaleidoscope: 3, tile: 4 };
const DECAY_ID = { linear: 0, exponential: 1, 'ease-in': 2, 'ease-out': 3, smooth: 4 };
const OSCILLATOR_ID = { sine: 0, triangle: 1, saw: 2, square: 3, complex: 4, pm: 5, fm: 6, harmonic: 7 };
const clamp = (value, lo, hi) => Math.min(hi, Math.max(lo, Number.isFinite(value) ? value : 0));

const VERTEX_SHADER = `
// ShaderMaterial injects the built-in position attribute in its GLSL prefix.
uniform sampler2D uHistory;
uniform sampler2D uMetrics;
uniform int uHead;
uniform int uHistoryCount;
uniform int uXMap;
uniform int uYMap;
uniform int uZMap;
uniform int uSymmetry;
uniform int uSymmetryCount;
uniform int uDecayMode;
uniform int uOscillator;
uniform float uDepthSpread;
uniform float uCurvature;
uniform float uDecayCurve;
uniform float uOscillatorRate;
uniform float uOscillatorCycles;
uniform float uCenterX;
uniform float uCenterY;
uniform float uRotation;
uniform float uTime;
uniform bool uMirror;
uniform bool uSector;
uniform bool uSpatial;
out float vGray;
out float vAlpha;
const float PI = 3.141592653589793;
const int HISTORY_ROWS = ${ROWS};
const int POINTS_COUNT = ${POINTS};
int physicalRow(int ageRow) { return (uHead - ageRow + HISTORY_ROWS * 2) % HISTORY_ROWS; }
vec4 sampleAt(int row, int point) { return texelFetch(uHistory, ivec2(clamp(point, 0, POINTS_COUNT - 1), row), 0); }
float sampleAxis(int source, int row, int point, float age) {
  vec4 data = sampleAt(row, point);
  float left = data.r;
  float right = data.g;
  float aux = data.b;
  if (source == 0) return left;
  if (source == 1) return right;
  if (source == 2) return aux;
  if (source == 3) return float(point) / float(POINTS_COUNT - 1) * 2.0 - 1.0;
  if (source == 4) return texelFetch(uMetrics, ivec2(0, row), 0).r * 2.0 - 1.0;
  if (source == 5) return data.a * 2.0 - 1.0;
  if (source == 6) {
    int olderRow = (row - 1 + HISTORY_ROWS) % HISTORY_ROWS;
    vec4 olderData = sampleAt(olderRow, point);
    float olderPhase = atan(olderData.g, olderData.r);
    float currentPhase = atan(right, left);
    return atan(sin(currentPhase - olderPhase), cos(currentPhase - olderPhase)) / PI;
  }
  float phase = float(point) / float(POINTS_COUNT - 1) * 2.0 * PI * uOscillatorCycles + uTime * uOscillatorRate;
  float sine = sin(phase);
  if (source == 7) {
    if (uOscillator == 1) return 2.0 / PI * asin(sine);
    if (uOscillator == 2) return 2.0 * fract(phase / (2.0 * PI)) - 1.0;
    if (uOscillator == 3) return sign(sine);
    if (uOscillator == 4) return clamp((sine + 0.52 * sin(phase * 2.31) + 0.28 * sin(phase * 3.73)) / 1.8, -1.0, 1.0);
    if (uOscillator == 5) return sin(phase + 1.4 * sin(phase * 0.37));
    if (uOscillator == 6) return sin(phase + 3.2 * sin(phase * 0.19));
    if (uOscillator == 7) return clamp((sine + sin(phase * 2.0) * 0.5 + sin(phase * 3.0) / 3.0) / 1.83, -1.0, 1.0);
    return sine;
  }
  if (source == 8) {
    float before = sampleAt(row, point - 1).r;
    float after = sampleAt(row, point + 1).r;
    return clamp((after - 2.0 * left + before) * 7.0, -1.0, 1.0);
  }
  return 0.0;
}
float decayShape(float age) {
  float x = clamp(age, 0.0, 1.0);
  float curve = max(0.35, uDecayCurve);
  if (uDecayMode == 0) return x;
  if (uDecayMode == 2) return pow(x, curve);
  if (uDecayMode == 3) return 1.0 - pow(1.0 - x, curve);
  if (uDecayMode == 4) return pow(x * x * (3.0 - 2.0 * x), max(0.35, curve * 0.5));
  return (1.0 - exp(-curve * x)) / (1.0 - exp(-curve));
}
vec3 rotate3(vec3 p, float angle) {
  vec3 axis = normalize(vec3(0.24, 0.94, 0.24));
  return p * cos(angle) + cross(axis, p) * sin(angle) + axis * dot(axis, p) * (1.0 - cos(angle));
}
void main() {
  float along = clamp(position.x, 0.0, 1.0);
  int point = int(round(along * float(POINTS_COUNT - 1)));
  float age = clamp(position.y, 0.0, 1.0);
  int ageRow = int(round(age * float(HISTORY_ROWS - 1)));
  int row = physicalRow(ageRow);
  float x = sampleAxis(uXMap, row, point, age) + uCenterX;
  float y = sampleAxis(uYMap, row, point, age) + uCenterY;
  float zSource = sampleAxis(uZMap, row, point, age);
  float depth = 2.6;
  float depthAge = decayShape(age);
  float z = depth * 0.5 - depthAge * depth + (uSpatial ? zSource * 0.36 : 0.0);
  float radius = max(0.015, 1.0 + uDepthSpread * depthAge);
  x *= radius;
  y *= radius;
  float bend = uCurvature * sin((z + 1.3) * PI) * (0.25 + abs(x) * 0.18);
  x += bend;
  y += uCurvature * sin((z + x) * PI * 0.7) * 0.25;
  float angle = uRotation;
  int copy = gl_InstanceID;
  if (uSymmetry == 0 || uSymmetry == 3) angle += float(copy) * 2.0 * PI / float(uSymmetryCount);
  if (uSymmetry == 4) x += (float(copy) - float(uSymmetryCount - 1) * 0.5) * 0.72;
  if (uSymmetry == 1 && copy == 1) { x = -x; y = -y; }
  if (uSymmetry == 2 && copy == 1 && uMirror) x = -x;
  if (uSymmetry == 3 && uSector) {
    float sectorWidth = 2.0 * PI / float(uSymmetryCount);
    float a = mod(atan(y, x) + 2.0 * PI, sectorWidth);
    a = min(a, sectorWidth - a);
    float r = length(vec2(x, y));
    x = cos(a) * r;
    y = sin(a) * r;
  }
  vec3 world = vec3(x, y, z);
  if (uSymmetry != 0 && uSymmetry != 3) {
    world.xy = mat2(cos(uRotation), -sin(uRotation), sin(uRotation), cos(uRotation)) * world.xy;
  }
  if (uSymmetry == 0 || uSymmetry == 3) {
    if (uSpatial) world = rotate3(world, angle);
    else world.xy = mat2(cos(angle), -sin(angle), sin(angle), cos(angle)) * world.xy;
  }
  float fade = 1.0 - decayShape(age);
  float validHistory = ageRow < uHistoryCount ? 1.0 : 0.0;
  float audioLevel = (abs(sampleAt(row, point).r) + abs(sampleAt(row, point).g)) * 0.5;
  vGray = clamp(0.08 + fade * 0.56 + audioLevel * 0.34, 0.0, 0.96);
  vAlpha = validHistory * (0.035 + fade * 0.40);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(world, 1.0);
}`;

const FRAGMENT_SHADER = `
in float vGray;
in float vAlpha;
uniform float uBrightness;
out vec4 outColor;
void main() {
  float gamma = mix(1.65, 0.72, clamp(uBrightness, 0.0, 1.0));
  float lifted = pow(clamp(vGray, 0.0, 1.0), gamma);
  float toned = lifted / (0.72 + lifted) * 1.25;
  outColor = vec4(vec3(toned), vAlpha * 0.82);
}`;

const DEFAULTS = {
  x: 'left', y: 'right', z: 'time', symmetry: 'rotation', symmetryCount: 4,
  depthSpread: -90, curvature: 8, decayMode: 'exponential', decayCurve: 1.4,
  oscillator: 'sine', oscillatorRate: 2, oscillatorCycles: 2, auxChannel: -1,
  centerX: 0, centerY: 0, rotation: 0, mirror: true, sector: false, spatial: true, gain: 1, brightness: 0.65,
};

export class AudioScopeXyt {
  constructor(canvas) {
    this.canvas = canvas;
    this.config = { ...DEFAULTS };
    this.head = -1;
    this.historyCount = 0;
    this.lastCapture = 0;
    this.captureInterval = 1000 / ROW_RATE;
    this.historyData = new Float32Array(POINTS * ROWS * 4);
    this.metricData = new Float32Array(ROWS * 4);
    this.historyTexture = new THREE.DataTexture(this.historyData, POINTS, ROWS, THREE.RGBAFormat, THREE.FloatType);
    this.metricTexture = new THREE.DataTexture(this.metricData, 1, ROWS, THREE.RGBAFormat, THREE.FloatType);
    for (const texture of [this.historyTexture, this.metricTexture]) {
      texture.minFilter = THREE.NearestFilter;
      texture.magFilter = THREE.NearestFilter;
      texture.generateMipmaps = false;
      texture.unpackAlignment = 1;
      texture.needsUpdate = true;
    }
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#050505');
    this.camera = new THREE.PerspectiveCamera(38, 1, 0.05, 80);
    this.camera.position.set(2.2, 1.5, 3.4);
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.setClearColor('#050505', 1);
    this.shaderError = '';
    this.renderer.debug.onShaderError = (gl, program, vertexShader, fragmentShader) => {
      const details = [gl.getProgramInfoLog(program), gl.getShaderInfoLog(vertexShader), gl.getShaderInfoLog(fragmentShader)]
        .filter(Boolean).join(' | ');
      this.shaderError = details || 'WebGL shader compilation failed';
      console.error('USB Audio XYT shader failed:', this.shaderError);
    };
    this.geometry = this.createLineGeometry();
    this.material = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: VERTEX_SHADER,
      fragmentShader: FRAGMENT_SHADER,
      uniforms: this.makeUniforms(),
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });
    this.lines = new THREE.LineSegments(this.geometry, this.material);
    this.lines.frustumCulled = false;
    this.scene.add(this.lines);
    this.orbitGrid = new THREE.GridHelper(3.4, 24, 0x707070, 0x303030);
    this.orbitGrid.material.transparent = true;
    this.orbitGrid.material.opacity = 0.42;
    this.scene.add(this.orbitGrid);

    const fallbackVertexCount = ROWS * (POINTS - 1) * 2;
    this.fallbackPositions = new Float32Array(fallbackVertexCount * 3);
    this.fallbackColors = new Float32Array(fallbackVertexCount * 3);
    this.fallbackGeometry = new THREE.BufferGeometry();
    this.fallbackPositionAttribute = new THREE.BufferAttribute(this.fallbackPositions, 3).setUsage(THREE.DynamicDrawUsage);
    this.fallbackColorAttribute = new THREE.BufferAttribute(this.fallbackColors, 3).setUsage(THREE.DynamicDrawUsage);
    this.fallbackGeometry.setAttribute('position', this.fallbackPositionAttribute);
    this.fallbackGeometry.setAttribute('color', this.fallbackColorAttribute);
    this.fallbackGeometry.setDrawRange(0, 0);
    this.fallbackGeometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 8);
    this.fallbackMaterial = new THREE.LineBasicMaterial({
      color: 0xffffff, vertexColors: true, transparent: true, opacity: 0.8,
      depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
    });
    this.fallbackLines = new THREE.LineSegments(this.fallbackGeometry, this.fallbackMaterial);
    this.fallbackLines.frustumCulled = false;
    this.fallbackLines.visible = false;
    this.scene.add(this.fallbackLines);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.07;
    this.controls.minDistance = 1.0;
    this.controls.maxDistance = 8;
    this.controls.target.set(0, 0, 0);
    this.controls.update();
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(canvas);
    this.resize();
  }

  makeUniforms() {
    return {
      uHistory: { value: this.historyTexture },
      uMetrics: { value: this.metricTexture },
      uHead: { value: -1 }, uHistoryCount: { value: 0 },
      uXMap: { value: 0 }, uYMap: { value: 1 }, uZMap: { value: 3 },
      uSymmetry: { value: 0 }, uSymmetryCount: { value: 4 }, uDecayMode: { value: 1 },
      uOscillator: { value: 0 },
      uDepthSpread: { value: -0.9 }, uCurvature: { value: 0.08 }, uDecayCurve: { value: 1.4 },
      uOscillatorRate: { value: 2 }, uOscillatorCycles: { value: 2 },
      uBrightness: { value: 0.65 },
      uCenterX: { value: 0 }, uCenterY: { value: 0 }, uRotation: { value: 0 }, uTime: { value: 0 },
      uMirror: { value: true }, uSector: { value: false }, uSpatial: { value: true },
    };
  }

  createLineGeometry() {
    const vertices = [];
    // Waveform curves across each captured frame.
    for (let age = 0; age < ROWS; age++) {
      for (let point = 0; point < POINTS - 1; point++) {
        vertices.push(point / (POINTS - 1), age / (ROWS - 1), 0, (point + 1) / (POINTS - 1), age / (ROWS - 1), 0);
      }
    }
    // Time-depth ribs connect the same sample position through the history stack.
    for (let age = 0; age < ROWS - 1; age++) {
      for (let point = 0; point < POINTS; point++) {
        vertices.push(point / (POINTS - 1), age / (ROWS - 1), 0, point / (POINTS - 1), (age + 1) / (ROWS - 1), 0);
      }
    }
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    geometry.instanceCount = 6;
    geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 8);
    return geometry;
  }

  setConfig(config) {
    this.config = { ...this.config, ...config };
    const uniforms = this.material.uniforms;
    uniforms.uXMap.value = AXIS_ID[this.config.x] ?? 0;
    uniforms.uYMap.value = AXIS_ID[this.config.y] ?? 1;
    uniforms.uZMap.value = AXIS_ID[this.config.z] ?? 3;
    uniforms.uSymmetry.value = SYMMETRY_ID[this.config.symmetry] ?? 0;
    uniforms.uSymmetryCount.value = clamp(Number(this.config.symmetryCount) || 4, 2, 6);
    uniforms.uDecayMode.value = DECAY_ID[this.config.decayMode] ?? 1;
    uniforms.uOscillator.value = OSCILLATOR_ID[this.config.oscillator] ?? 0;
    uniforms.uDepthSpread.value = Number(this.config.depthSpread) / 100;
    uniforms.uCurvature.value = Number(this.config.curvature) / 100;
    uniforms.uDecayCurve.value = Number(this.config.decayCurve);
    uniforms.uOscillatorRate.value = Number(this.config.oscillatorRate);
    uniforms.uOscillatorCycles.value = Number(this.config.oscillatorCycles) || 2;
    uniforms.uBrightness.value = clamp(Number(this.config.brightness), 0, 1);
    uniforms.uCenterX.value = Number(this.config.centerX) / 100;
    uniforms.uCenterY.value = Number(this.config.centerY) / 100;
    uniforms.uRotation.value = Number(this.config.rotation) * Math.PI / 180;
    uniforms.uMirror.value = Boolean(this.config.mirror);
    uniforms.uSector.value = Boolean(this.config.sector);
    uniforms.uSpatial.value = Boolean(this.config.spatial);
  }

  resize() {
    const width = Math.max(1, this.canvas.clientWidth);
    const height = Math.max(1, this.canvas.clientHeight);
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  capture(left, right, frequencyLeft, frequencyRight, aux, now) {
    this.head = (this.head + 1) % ROWS;
    this.historyCount = Math.min(ROWS, this.historyCount + 1);
    let energy = 0;
    for (let point = 0; point < POINTS; point++) {
      const sourceIndex = Math.floor(point / (POINTS - 1) * (left.length - 1));
      const l = left[sourceIndex] || 0;
      const r = right[sourceIndex] || 0;
      const mono = aux?.[sourceIndex] ?? (l + r) * 0.5;
      const spectrumIndex = Math.min(frequencyLeft.length - 1, Math.floor(point / (POINTS - 1) * (frequencyLeft.length - 1)));
      const leftDb = frequencyLeft[spectrumIndex] ?? -100;
      const rightDb = this.config.mono ? leftDb : (frequencyRight[spectrumIndex] ?? -100);
      const spectrum = clamp(((Math.max(leftDb, rightDb) + 100) / 100), 0, 1);
      const offset = (this.head * POINTS + point) * 4;
      this.historyData[offset] = clamp(l * this.config.gain, -1, 1);
      this.historyData[offset + 1] = clamp(r * this.config.gain, -1, 1);
      this.historyData[offset + 2] = clamp(mono * this.config.gain, -1, 1);
      this.historyData[offset + 3] = spectrum;
      energy += l * l + r * r;
    }
    const metricOffset = this.head * 4;
    const envelope = clamp(Math.sqrt(energy / (POINTS * 2)) * this.config.gain * 2, 0, 1);
    this.metricData[metricOffset] = envelope;
    this.metricData[metricOffset + 1] = 0;
    this.metricData[metricOffset + 2] = 0;
    this.metricData[metricOffset + 3] = 1;
    this.historyTexture.needsUpdate = true;
    this.metricTexture.needsUpdate = true;
    this.lastCapture = now;
  }

  updateFallbackGeometry() {
    let vertex = 0;
    const gamma = 1.65 - clamp(Number(this.config.brightness), 0, 1) * 0.93;
    for (let age = 0; age < this.historyCount; age += 1) {
      const row = (this.head - age + ROWS * 2) % ROWS;
      const ageRatio = age / Math.max(ROWS - 1, 1);
      const depth = 1.3 - ageRatio * 2.6;
      const brightness = 0.18 + (1 - ageRatio) * 0.72;
      for (let point = 0; point < POINTS - 1; point += 1) {
        for (let endpoint = 0; endpoint < 2; endpoint += 1) {
          const samplePoint = point + endpoint;
          const sampleOffset = (row * POINTS + samplePoint) * 4;
          const outputOffset = vertex * 3;
          this.fallbackPositions[outputOffset] = this.historyData[sampleOffset];
          this.fallbackPositions[outputOffset + 1] = this.historyData[sampleOffset + 1];
          this.fallbackPositions[outputOffset + 2] = depth + (samplePoint / (POINTS - 1) - 0.5) * 0.22;
          const rawLevel = Math.min(1, brightness + (Math.abs(this.historyData[sampleOffset]) + Math.abs(this.historyData[sampleOffset + 1])) * 0.2);
          const lifted = rawLevel ** gamma;
          const level = Math.min(1, lifted / (0.72 + lifted) * 1.25);
          this.fallbackColors[outputOffset] = level;
          this.fallbackColors[outputOffset + 1] = level;
          this.fallbackColors[outputOffset + 2] = level;
          vertex += 1;
        }
      }
    }
    this.fallbackGeometry.setDrawRange(0, vertex);
    this.fallbackPositionAttribute.needsUpdate = true;
    this.fallbackColorAttribute.needsUpdate = true;
  }

  render({ left, right, frequencyLeft, frequencyRight, aux, time = 0, config = {} }) {
    this.setConfig({ ...config, mono: Boolean(config.mono) });
    if (!left?.length || !right?.length || !frequencyLeft?.length) return;
    const now = performance.now();
    if (now - this.lastCapture >= this.captureInterval) this.capture(left, right, frequencyLeft, frequencyRight || frequencyLeft, aux, now);
    this.material.uniforms.uHead.value = Math.max(0, this.head);
    this.material.uniforms.uHistoryCount.value = this.historyCount;
    this.material.uniforms.uTime.value = time;
    this.geometry.instanceCount = this.config.symmetry === 'mirror' && !this.config.mirror ? 1 :
      ['rotation', 'kaleidoscope', 'tile'].includes(this.config.symmetry) ? clamp(Number(this.config.symmetryCount) || 4, 2, 6) : 2;
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
    if (this.shaderError) {
      this.lines.visible = false;
      this.fallbackLines.visible = true;
      this.updateFallbackGeometry();
      this.renderer.render(this.scene, this.camera);
    }
  }

  clear() {
    this.head = -1;
    this.historyCount = 0;
    this.historyData.fill(0);
    this.metricData.fill(0);
    this.historyTexture.needsUpdate = true;
    this.metricTexture.needsUpdate = true;
    this.fallbackGeometry.setDrawRange(0, 0);
    this.renderer.clear(true, true, true);
    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    this.resizeObserver?.disconnect();
    this.controls.dispose();
    this.geometry.dispose();
    this.material.dispose();
    this.fallbackGeometry.dispose();
    this.fallbackMaterial.dispose();
    this.historyTexture.dispose();
    this.metricTexture.dispose();
    this.renderer.dispose();
  }
}
