import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { playlistTracks as generativeTracks, getTrackSourceInfo } from './generative-music-tracks.js?v=0.1.7';
import { equations as generativeEquations, buildEquationTable } from './generative-equations.js?v=0.1.1';
import { buildTrackSampleTable, compileGenerativeSampleSource, extractGenerativeSampleSource, stripGenerativeSampleSource } from './generative-music-code.js?v=0.1.1';
import { startTrack as startGenerativeTrack } from './generative-music-synth.js?v=0.1.8';
import { compileScore } from './generative-score-compiler.js?v=0.1.0';

const TAU = Math.PI * 2;
const focusTabByKey = Object.freeze({
  tools: 'update', eurorack: 'update', firmware: 'update', satellite: 'update',
  fx: 'usb', pedal: 'usb', 'usb-audio': 'usb', vst: 'usb',
  max: 'ble', macos: 'ble', neutron: 'ble', 'ble-midi': 'ble', 'ableton-link': 'ble', software: 'ble',
});

export function initSpaceScene({ activateTab = () => {}, worldTabs = focusTabByKey } = {}) {
  const canvas = document.querySelector('#spaceCanvas');
  if (!canvas) return;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x02040b);
  scene.fog = new THREE.FogExp2(0x030612, 0.00012);
  const sceneAnchor = new THREE.Vector3(9, 4.5, 32);

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance',
    stencil: false,
    depth: true,
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.18;
  renderer.setClearColor(0x02040b, 1);

  const camera = new THREE.PerspectiveCamera(48, 1, 0.5, 14000);
  camera.rotation.order = 'YXZ';
  camera.position.copy(sceneAnchor);
  scene.add(camera);
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.17, 0.3, 0.91);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  scene.add(new THREE.HemisphereLight(0x8aafff, 0x080b17, 0.72));
  const sun = new THREE.DirectionalLight(0xffe4c1, 3.15);
  sun.position.set(24, 30, 22);
  scene.add(sun);
  const blueRim = new THREE.DirectionalLight(0x318bff, 1.35);
  blueRim.position.set(-34, 5, -38);
  scene.add(blueRim);
  const violetFill = new THREE.PointLight(0x492fba, 48, 125, 2);
  violetFill.position.set(-25, 18, -78);
  scene.add(violetFill);

  let randomSeed = 740219;
  const random = () => {
    randomSeed = (randomSeed * 1664525 + 1013904223) >>> 0;
    return randomSeed / 4294967296;
  };
  const clamp = THREE.MathUtils.clamp;
  const mix = THREE.MathUtils.lerp;
  const vec3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
  const worldPoint = (azimuthDegrees, distance, height = 0) => {
    const angle = THREE.MathUtils.degToRad(azimuthDegrees);
    return vec3(
      sceneAnchor.x + Math.sin(angle) * distance,
      sceneAnchor.y + height,
      sceneAnchor.z - Math.cos(angle) * distance,
    );
  };

  function hash2(x, y, scaleX) {
    x = (x % scaleX + scaleX) % scaleX;
    let n = Math.imul(x + 1, 374761393) + Math.imul(y + 17, 668265263);
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
  }
  function valueNoise(x, y, cellsX) {
    const ix = Math.floor(x), iy = Math.floor(y);
    const fx = x - ix, fy = y - iy;
    const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    const a = mix(hash2(ix, iy, cellsX), hash2(ix + 1, iy, cellsX), sx);
    const b = mix(hash2(ix, iy + 1, cellsX), hash2(ix + 1, iy + 1, cellsX), sx);
    return mix(a, b, sy);
  }
  function fbm(u, v, layers = 5) {
    let result = 0, weight = 0, amplitude = 0.55, cells = 4;
    for (let i = 0; i < layers; i += 1) {
      result += valueNoise(u * cells, v * cells, cells) * amplitude;
      weight += amplitude;
      amplitude *= 0.52;
      cells *= 2;
    }
    return result / weight;
  }
  const colorStops = (value, stops) => {
    for (let i = 1; i < stops.length; i += 1) {
      if (value <= stops[i][0]) {
        const amount = (value - stops[i - 1][0]) / (stops[i][0] - stops[i - 1][0]);
        return stops[i - 1][1].map((channel, index) => Math.round(mix(channel, stops[i][1][index], clamp(amount, 0, 1))));
      }
    }
    return stops.at(-1)[1];
  };

  const surfaceTextureCache = new Map();
  function makeSurfaceTexture(kind, palette, resolution = 'standard') {
    const cacheKey = `${kind}:${palette}:${resolution}`;
    if (surfaceTextureCache.has(cacheKey)) return surfaceTextureCache.get(cacheKey);
    const [width, height] = resolution === 'hero' ? [768, 384] : [320, 160];
    const source = document.createElement('canvas');
    source.width = width; source.height = height;
    const context = source.getContext('2d', { willReadFrequently: true });
    const image = context.createImageData(width, height);
    const data = image.data;
    const palettes = {
      blue: [[0, [4, 14, 34]], [.42, [8, 43, 72]], [.53, [14, 76, 107]], [.6, [31, 96, 101]], [.66, [88, 102, 74]], [.76, [161, 131, 91]], [.9, [207, 201, 177]], [1, [237, 228, 211]]],
      copper: [[0, [23, 17, 28]], [.37, [63, 36, 46]], [.49, [131, 67, 51]], [.55, [190, 104, 65]], [.65, [218, 150, 95]], [.79, [139, 129, 118]], [1, [219, 198, 164]]],
      ice: [[0, [11, 24, 49]], [.43, [35, 78, 112]], [.53, [118, 163, 185]], [.64, [196, 213, 215]], [.81, [223, 226, 218]], [1, [247, 245, 232]]],
      gas: [[0, [40, 19, 34]], [.3, [120, 42, 48]], [.46, [196, 105, 65]], [.52, [218, 166, 111]], [.65, [99, 65, 95]], [.77, [43, 52, 103]], [1, [18, 25, 62]]],
      moon: [[0, [18, 24, 38]], [.38, [61, 72, 91]], [.53, [130, 138, 148]], [.7, [174, 173, 168]], [1, [225, 218, 195]]],
    };
    const stops = palettes[palette] || palettes.blue;
    for (let y = 0; y < height; y += 1) {
      const v = y / height;
      for (let x = 0; x < width; x += 1) {
        const u = x / width;
        const n = fbm(u, v, 6);
        const cloud = fbm((u + .13) % 1, (v + .29) % 1, 4);
        let value = n * .82 + cloud * .18;
        let color;
        if (kind === 'gas') {
          const turbulence = (fbm(u * .62, v * 1.7, 4) - .5) * .095;
          const bands = .5 + .5 * Math.sin((v * 13 + turbulence * .72) * TAU);
          value = clamp(bands * .83 + n * .17, 0, 1);
          color = colorStops(value, stops);
          const storm = Math.exp(-Math.pow((u - .72) * 11, 2) - Math.pow((v - .56) * 22, 2));
          color = color.map((channel, index) => Math.round(mix(channel, [241, 177, 124][index], storm * .65)));
        } else {
          color = colorStops(value, stops);
          if (kind === 'blue') {
            const coast = 1 - Math.min(1, Math.abs(value - .55) * 16);
            color = color.map((channel, index) => Math.round(clamp(channel + coast * (index === 2 ? 18 : 8), 0, 255)));
          }
        }
        const shade = .84 + fbm(u * 1.5, v * 1.5, 3) * .22;
        const i = (y * width + x) * 4;
        data[i] = clamp(color[0] * shade, 0, 255);
        data[i + 1] = clamp(color[1] * shade, 0, 255);
        data[i + 2] = clamp(color[2] * shade, 0, 255);
        data[i + 3] = 255;
      }
    }
    context.putImageData(image, 0, 0);
    const texture = new THREE.CanvasTexture(source);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = THREE.RepeatWrapping;
    texture.generateMipmaps = true;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
    surfaceTextureCache.set(cacheKey, texture);
    return texture;
  }

  function makeCloudTexture() {
    const width = 512, height = 256;
    const source = document.createElement('canvas');
    source.width = width; source.height = height;
    const context = source.getContext('2d', { willReadFrequently: true });
    const image = context.createImageData(width, height);
    for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) {
      const n = fbm(x / width + .24, y / height + .18, 5);
      const alpha = Math.round(clamp((n - .54) * 330, 0, 106));
      const i = (y * width + x) * 4;
      image.data[i] = 189; image.data[i + 1] = 222; image.data[i + 2] = 255; image.data[i + 3] = alpha;
    }
    context.putImageData(image, 0, 0);
    const texture = new THREE.CanvasTexture(source);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = THREE.RepeatWrapping;
    return texture;
  }

  function makeNebulaTexture() {
    const width = 512, height = 256;
    const source = document.createElement('canvas');
    source.width = width; source.height = height;
    const context = source.getContext('2d', { willReadFrequently: true });
    const image = context.createImageData(width, height);
    for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) {
      const u = x / width, v = y / height;
      const n = fbm(u, v, 6);
      const wisps = fbm((u + .32) % 1, v * 1.18, 5);
      const cloud = clamp((n * .62 + wisps * .38 - .53) * 4.2, 0, 1);
      const centerGlow = Math.exp(-Math.pow((u - .54) * 2.1, 2) - Math.pow((v - .47) * 4.4, 2));
      const i = (y * width + x) * 4;
      image.data[i] = Math.round(mix(49, 135, centerGlow));
      image.data[i + 1] = Math.round(mix(91, 81, centerGlow));
      image.data[i + 2] = Math.round(mix(174, 228, centerGlow));
      image.data[i + 3] = Math.round(cloud * 162);
    }
    context.putImageData(image, 0, 0);
    const texture = new THREE.CanvasTexture(source);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  }

  function makeGlowSprite() {
    const source = document.createElement('canvas');
    source.width = source.height = 128;
    const context = source.getContext('2d');
    const gradient = context.createRadialGradient(64, 64, 0, 64, 64, 64);
    gradient.addColorStop(0, 'rgba(255,255,255,1)');
    gradient.addColorStop(.12, 'rgba(190,225,255,.9)');
    gradient.addColorStop(.38, 'rgba(83,151,255,.28)');
    gradient.addColorStop(1, 'rgba(40,88,255,0)');
    context.fillStyle = gradient;
    context.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(source);
  }

  const limitedDevice = (navigator.hardwareConcurrency > 0 && navigator.hardwareConcurrency <= 4)
    || (navigator.deviceMemory > 0 && navigator.deviceMemory <= 4)
    || window.matchMedia('(max-width: 700px)').matches;
  const starCount = (full, reduced) => limitedDevice ? reduced : full;
  const farStars = [];
  const midStars = [];
  const nearDust = [];
  const farStarColors = [];
  const midStarColors = [];
  const dustColors = [];
  const getStarColor = () => {
    const tint = random();
    return tint > .97 ? [1, .63, .4] : tint > .88 ? [.58, .75, 1] : [.75 + random() * .25, .82 + random() * .18, 1];
  };
  const addSphericalStars = (count, minRadius, radiusRange, positions, colors) => {
    for (let i = 0; i < count; i += 1) {
      const theta = random() * TAU;
      const phi = Math.acos(2 * random() - 1);
      const radius = minRadius + random() * radiusRange;
      positions.push(Math.sin(phi) * Math.cos(theta) * radius, Math.cos(phi) * radius, Math.sin(phi) * Math.sin(theta) * radius);
      colors.push(...getStarColor());
    }
  };
  // The deep background spans roughly ten times the previous radius (about
  // 1,000 times its 3D volume); interactive product systems stay close by.
  addSphericalStars(starCount(56000, 25000), 5200, 5800, farStars, farStarColors);
  addSphericalStars(starCount(28000, 12000), 1250, 4200, midStars, midStarColors);
  addSphericalStars(starCount(3200, 1400), 64, 380, nearDust, dustColors);
  const starGlow = makeGlowSprite();
  function addPointLayer(positions, colors, size, opacity, parent = scene) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    const material = new THREE.PointsMaterial({
      size,
      map: starGlow,
      alphaMap: starGlow,
      vertexColors: true,
      transparent: true,
      opacity,
      depthWrite: false,
      sizeAttenuation: true,
      blending: THREE.AdditiveBlending,
      fog: false,
    });
    const points = new THREE.Points(geometry, material);
    points.frustumCulled = false;
    parent.add(points);
    return points;
  }
  const stars = addPointLayer(farStars, farStarColors, 7.2, .9);
  const midStarsLayer = addPointLayer(midStars, midStarColors, 2.8, .72);
  const dust = addPointLayer(nearDust, dustColors, .8, .38);
  const bigSystemStarPositions = [];
  const bigSystemStarColors = [];
  addSphericalStars(starCount(32000, 12000), 2100, 6400, bigSystemStarPositions, bigSystemStarColors);
  const bigSystemStars = addPointLayer(bigSystemStarPositions, bigSystemStarColors, 3.4, .95);
  bigSystemStars.visible = false;

  function makeSpiralGalaxy({ position, radius, count, arms, size, opacity, rotation }) {
    const group = new THREE.Group();
    group.position.copy(position);
    group.rotation.set(...rotation);
    scene.add(group);
    const positions = [];
    const colors = [];
    for (let i = 0; i < count; i += 1) {
      const arm = Math.floor(random() * arms);
      const reach = Math.pow(random(), .72);
      const distance = radius * reach;
      const scatter = (random() + random() + random() - 1.5) * (.12 + reach * .42);
      const angle = (arm / arms) * TAU + reach * TAU * 1.45 + scatter;
      const x = Math.cos(angle) * distance;
      const z = Math.sin(angle) * distance;
      const thickness = radius * (.018 + reach * .035);
      const y = (random() + random() + random() - 1.5) * thickness;
      positions.push(x, y, z);
      const core = 1 - reach;
      const tone = random();
      if (tone > .985) colors.push(1, .66 + core * .25, .46 + core * .25);
      else if (tone > .74) colors.push(.58 + core * .28, .65 + core * .25, 1);
      else colors.push(.72 + core * .28, .79 + core * .21, 1);
    }
    addPointLayer(positions, colors, size, opacity, group);
    return group;
  }
  const distantGalaxies = [
    makeSpiralGalaxy({
      position: worldPoint(31, 7400, 760), radius: 1900,
      count: starCount(14500, 7600), arms: 4, size: 6.8, opacity: .8,
      rotation: [.42, -.18, .15],
    }),
    makeSpiralGalaxy({
      position: worldPoint(-146, 10500, -950), radius: 1650,
      count: starCount(3200, 1500), arms: 3, size: 5.8, opacity: .68,
      rotation: [-.34, .28, -.4],
    }),
    makeSpiralGalaxy({
      position: worldPoint(151, 14200, 1050), radius: 1250,
      count: starCount(2400, 1100), arms: 4, size: 5.2, opacity: .66,
      rotation: [.58, .62, .24],
    }),
    makeSpiralGalaxy({
      position: worldPoint(-72, 18800, 1750), radius: 980,
      count: starCount(1800, 850), arms: 3, size: 4.8, opacity: .62,
      rotation: [.28, -.72, .42],
    }),
    makeSpiralGalaxy({
      position: worldPoint(212, 22500, -1450), radius: 1180,
      count: starCount(2100, 950), arms: 4, size: 4.7, opacity: .58,
      rotation: [-.64, .36, -.24],
    }),
  ];

  const nebulaTexture = makeNebulaTexture();
  const nebula = new THREE.Group();
  const nebulaPlane = new THREE.PlaneGeometry(1, 1);
  const nebulaLayers = [
    { key: 'orion-nebula', name: 'ORION NEBULA', direction: 128, distance: 920, height: 120, size: [470, 240], color: 0x8fa9ff, opacity: .18, rotation: [0, 0, -.13] },
    { key: 'carina-nebula', name: 'CARINA NEBULA', direction: -122, distance: 1120, height: -95, size: [410, 198], color: 0xd07db2, opacity: .12, rotation: [.08, .12, .36] },
    { key: 'eagle-nebula', name: 'EAGLE NEBULA', direction: 72, distance: 2600, height: -180, size: [1320, 680], color: 0x5e8eff, opacity: .1, rotation: [.32, -.2, -.68] },
    { key: 'lagoon-nebula', name: 'LAGOON NEBULA', direction: -34, distance: 4800, height: 410, size: [2250, 1120], color: 0xff82c6, opacity: .08, rotation: [-.22, .45, .12] },
    { key: 'crab-nebula', name: 'CRAB NEBULA', direction: 146, distance: 7200, height: -650, size: [3000, 1380], color: 0x8b75ff, opacity: .09, rotation: [.4, -.55, .3] },
    { key: 'horsehead-nebula', name: 'HORSEHEAD NEBULA', direction: -145, distance: 9700, height: 1150, size: [3600, 1660], color: 0x5fbaff, opacity: .07, rotation: [-.48, .3, -.25] },
  ];
  const nebulaFocusEntries = [];
  for (const layer of nebulaLayers) {
    const material = new THREE.MeshBasicMaterial({
      map: nebulaTexture,
      color: layer.color,
      transparent: true,
      opacity: layer.opacity,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: false,
    });
    const cloud = new THREE.Mesh(nebulaPlane, material);
    cloud.position.copy(worldPoint(layer.direction, layer.distance, layer.height));
    cloud.scale.set(layer.size[0], layer.size[1], 1);
    cloud.rotation.set(...layer.rotation);
    cloud.userData.focusData = {
      key: layer.key,
      type: 'nebula',
      object: cloud,
      radius: Math.max(layer.size[0], layer.size[1]) * .35,
      focusDistance: Math.max(180, layer.size[0] * .78),
    };
    nebulaFocusEntries.push({ name: layer.name, key: layer.key, root: cloud, focusData: cloud.userData.focusData, color: layer.color });
    nebula.add(cloud);
  }
  scene.add(nebula);

  const atmosphereVertexShader = `
    varying vec3 vNormal;
    varying vec3 vView;
    void main() {
      vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
      vNormal = normalize(normalMatrix * normal);
      vView = normalize(-mvPosition.xyz);
      gl_Position = projectionMatrix * mvPosition;
    }
  `;
  const atmosphereFragmentShader = `
    uniform vec3 uColor;
    uniform float uIntensity;
    varying vec3 vNormal;
    varying vec3 vView;
    void main() {
      float facing = max(dot(normalize(vNormal), normalize(vView)), 0.0);
      float rim = pow(1.0 - facing, 3.4);
      float haze = pow(1.0 - facing, 8.0);
      gl_FragColor = vec4(uColor, (rim * 0.085 + haze * 0.28) * uIntensity);
    }
  `;
  const bodies = [];
  const bodyMeshes = [];
  const cloudMap = makeCloudTexture();
  const planetLodLevels = [
    { maxPixels: 16, width: 16, height: 12 },
    { maxPixels: 58, width: 32, height: 24 },
    { maxPixels: 180, width: 64, height: 48 },
    { maxPixels: 520, width: 112, height: 80 },
    { maxPixels: Infinity, width: 176, height: 120 },
  ];
  const planetGeometryCache = new Map();
  const planetLodEntries = [];
  const lodWorldPosition = new THREE.Vector3();
  const lodViewPosition = new THREE.Vector3();
  const lodWorldScale = new THREE.Vector3();
  function planetGeometryForLevel(levelIndex) {
    const { width, height } = planetLodLevels[levelIndex];
    const key = `${width}x${height}`;
    if (!planetGeometryCache.has(key)) planetGeometryCache.set(key, new THREE.SphereGeometry(1, width, height));
    return planetGeometryCache.get(key);
  }
  function registerPlanetLod(mesh, radius, baseBumpScale = 0) {
    const levelIndex = 2;
    mesh.geometry = planetGeometryForLevel(levelIndex);
    mesh.scale.setScalar(radius);
    planetLodEntries.push({ mesh, radius, baseBumpScale, levelIndex });
    return mesh;
  }

  function addAtmosphere(parent, radius, color, intensity = 1) {
    const material = new THREE.ShaderMaterial({
      uniforms: { uColor: { value: new THREE.Color(color) }, uIntensity: { value: intensity } },
      vertexShader: atmosphereVertexShader,
      fragmentShader: atmosphereFragmentShader,
      transparent: true,
      side: THREE.BackSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const shell = new THREE.Mesh(planetGeometryForLevel(2), material);
    registerPlanetLod(shell, radius * 1.026);
    parent.add(shell);
    return shell;
  }

  function addFocusable(root, data) {
    root.userData.focusData = data;
    root.traverse((child) => {
      if (child.isMesh || child.isPoints) {
        child.userData.focusData = data;
        bodyMeshes.push(child);
      }
    });
    if (root.isObject3D) bodies.push({ root, ...data });
  }

  function makePlanet({ key, position, radius, palette = 'blue', atmosphere = 0x70baff, rings = false, gas = false, spin = .012 }) {
    const group = new THREE.Group();
    group.position.copy(position);
    const surface = makeSurfaceTexture(gas ? 'gas' : 'rock', palette, key === 'tools' || gas ? 'hero' : 'standard');
    const material = new THREE.MeshStandardMaterial({
      map: surface,
      bumpMap: surface,
      bumpScale: gas ? .075 : .17,
      roughness: gas ? .76 : .9,
      metalness: gas ? .06 : .025,
      emissive: new THREE.Color(atmosphere),
      emissiveIntensity: .035,
    });
    const planet = new THREE.Mesh(planetGeometryForLevel(2), material);
    registerPlanetLod(planet, radius, material.bumpScale);
    planet.rotation.z = .22 + random() * .35;
    group.add(planet);
    if (!gas && radius > 2) {
      const clouds = new THREE.Mesh(planetGeometryForLevel(2), new THREE.MeshStandardMaterial({
        map: cloudMap,
        transparent: true,
        opacity: .23,
        roughness: .95,
        metalness: 0,
        depthWrite: false,
      }));
      registerPlanetLod(clouds, radius * 1.009);
      clouds.name = `${key}-clouds`;
      group.add(clouds);
      group.userData.cloudLayer = clouds;
    }
    addAtmosphere(group, radius, atmosphere, .82);
    if (rings) {
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(radius * 1.28, radius * 2.18, 256),
        new THREE.ShaderMaterial({
          vertexShader: `varying float vRadius; varying float vAngle; void main() { vRadius = length(position.xy); vAngle = atan(position.y, position.x); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
          fragmentShader: `uniform float uInner; uniform float uOuter; varying float vRadius; varying float vAngle; void main() { float t = (vRadius-uInner)/(uOuter-uInner); float grain = sin(vRadius*34.0 + sin(vAngle*5.0)*.55)*.5+.5; float gaps = smoothstep(.28,.46,grain); float edge = smoothstep(0.0,.045,t)*(1.0-smoothstep(.94,1.0,t)); vec3 color = mix(vec3(.16,.24,.36), vec3(.72,.58,.39), smoothstep(.12,.82,t)); color = mix(color, vec3(.1,.14,.23), gaps*.5); gl_FragColor = vec4(color, edge*(.34+grain*.36)); }`,
          uniforms: { uInner: { value: radius * 1.28 }, uOuter: { value: radius * 2.18 } },
          transparent: true, side: THREE.DoubleSide, depthWrite: false,
        }),
      );
      ring.rotation.x = Math.PI * (.34 + random() * .16);
      ring.rotation.y = .1;
      group.add(ring);
    }
    scene.add(group);
    const data = { key, radius, position, spin, type: 'planet', object: group };
    addFocusable(group, data);
    return data;
  }

  const primary = makePlanet({ key: 'tools', position: worldPoint(0, 235), radius: 20, palette: 'blue', atmosphere: 0x4caeff, spin: .0035 });
  const euro = makePlanet({ key: 'eurorack', position: worldPoint(-48, 485, -22), radius: 7, palette: 'copper', atmosphere: 0xff9c62, spin: -.0045 });
  const fx = makePlanet({ key: 'fx', position: worldPoint(52, 620, -12), radius: 3.5, palette: 'moon', atmosphere: 0xff64b8, spin: .006 });
  const vst = makePlanet({ key: 'vst', position: worldPoint(135, 850, 42), radius: 84, palette: 'gas', atmosphere: 0xaa8fff, rings: true, gas: true, spin: .0018 });
  const max = makePlanet({ key: 'max', position: worldPoint(-137, 565, 32), radius: 2.2, palette: 'ice', atmosphere: 0x79ffcf, spin: -.007 });
  const mac = makePlanet({ key: 'macos', position: worldPoint(96, 735, -34), radius: 9.5, palette: 'ice', atmosphere: 0x75baff, rings: true, spin: .003 });
  const neutron = makePlanet({ key: 'neutron', position: worldPoint(-95, 940, -40), radius: 1.35, palette: 'copper', atmosphere: 0xff71d4, spin: .008 });

  // A compact, tilted moon orbit makes the nearby system feel inhabited without
  // turning the opening view into a wall of objects.
  const moonOrbit = new THREE.Group();
  moonOrbit.position.copy(primary.position);
  moonOrbit.rotation.set(.22, .18, -.38);
  scene.add(moonOrbit);
  const moon = makePlanet({ key: 'satellite', position: vec3(0, 0, 0), radius: 1.9, palette: 'moon', atmosphere: 0x91baff, spin: .007 });
  scene.remove(moon.object);
  moonOrbit.add(moon.object);
  moon.object.position.set(72, 0, 0);
  moonOrbit.userData.orbitSpeed = .016;

  function makeAsteroidGeometry(seedOffset = 0) {
    const geometry = new THREE.IcosahedronGeometry(1, 2);
    const positions = geometry.attributes.position;
    for (let i = 0; i < positions.count; i += 1) {
      const p = new THREE.Vector3().fromBufferAttribute(positions, i).normalize();
      const n = Math.sin(p.x * 6.1 + seedOffset) * Math.cos(p.y * 8.3 - seedOffset * 1.7) * Math.sin(p.z * 5.3 + 1.2);
      const scale = .78 + random() * .24 + n * .13;
      positions.setXYZ(i, p.x * scale, p.y * scale, p.z * scale);
    }
    geometry.computeVertexNormals();
    return geometry;
  }
  const asteroidGeometry = makeAsteroidGeometry(2.4);
  const asteroidMaterial = new THREE.MeshStandardMaterial({ color: 0x606b78, roughness: .96, metalness: .08 });
  const belt = new THREE.Group();
  belt.position.copy(primary.position);
  belt.rotation.set(.18, .02, .28);
  scene.add(belt);
  const beltCount = 112;
  const asteroidInstances = new THREE.InstancedMesh(asteroidGeometry, asteroidMaterial, beltCount);
  asteroidInstances.instanceMatrix.setUsage(THREE.StaticDrawUsage);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < beltCount; i += 1) {
    const angle = (i / beltCount) * TAU + (random() - .5) * .16;
    const radius = 78 + (random() - .5) * 19;
    dummy.position.set(Math.cos(angle) * radius, (random() - .5) * 5.4, Math.sin(angle) * radius);
    const size = .16 + random() * .42;
    dummy.scale.set(size * (1 + random() * .6), size * (.5 + random() * .5), size * (1 + random() * .45));
    dummy.rotation.set(random() * TAU, random() * TAU, random() * TAU);
    dummy.updateMatrix();
    asteroidInstances.setMatrixAt(i, dummy.matrix);
    const tone = .55 + random() * .42;
    asteroidInstances.setColorAt(i, new THREE.Color(tone * .67, tone * .77, tone * .9));
  }
  belt.add(asteroidInstances);

  function makeStation() {
    const station = new THREE.Group();
    station.position.copy(worldPoint(-78, 510, 16));
    station.scale.setScalar(1.25);
    const metal = new THREE.MeshStandardMaterial({ color: 0x75859a, metalness: .8, roughness: .42 });
    const darkMetal = new THREE.MeshStandardMaterial({ color: 0x202b3d, metalness: .65, roughness: .63 });
    const light = new THREE.MeshStandardMaterial({ color: 0xb8edff, emissive: 0x62caff, emissiveIntensity: 2.4, metalness: .2, roughness: .24 });
    const core = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 2.1, 8.8, 32, 2), metal);
    core.rotation.z = Math.PI / 2;
    station.add(core);
    for (let i = 0; i < 3; i += 1) {
      const angle = i * TAU / 3;
      const module = new THREE.Mesh(new RoundedBoxGeometry(4.5, .68, 1.7, 3, .13), i === 1 ? metal : darkMetal);
      module.position.set(Math.cos(angle) * 2.7, Math.sin(angle) * 2.7, 0);
      module.rotation.z = angle;
      station.add(module);
      const rail = new THREE.Mesh(new THREE.CylinderGeometry(.12, .12, 5.5, 16), metal);
      rail.rotation.z = angle;
      rail.rotation.x = Math.PI / 2;
      rail.position.set(Math.cos(angle) * 1.2, Math.sin(angle) * 1.2, 0);
      station.add(rail);
    }
    const coreGlow = new THREE.Mesh(new THREE.SphereGeometry(.52, 24, 18), light);
    station.add(coreGlow);
    for (let i = 0; i < 8; i += 1) {
      const marker = new THREE.Mesh(new THREE.SphereGeometry(.095, 16, 12), light);
      marker.position.set((i - 3.5) * 1.05, Math.sin(i * .8) * .3, .95);
      station.add(marker);
    }
    const ring = new THREE.Mesh(new THREE.TorusGeometry(5.7, .055, 12, 160), new THREE.MeshBasicMaterial({ color: 0x42789b, transparent: true, opacity: .65 }));
    ring.rotation.x = .48;
    station.add(ring);
    scene.add(station);
    addFocusable(station, { key: 'eurorack', radius: 5, type: 'station', object: station, focusDistance: 12 });
    return station;
  }
  const station = makeStation();

  function makeBlackHole() {
    const group = new THREE.Group();
    group.position.copy(worldPoint(183, 820, 10));
    const hole = new THREE.Mesh(new THREE.SphereGeometry(6.4, 112, 80), new THREE.MeshBasicMaterial({ color: 0x010106 }));
    group.add(hole);
    const diskGeometry = new THREE.RingGeometry(6.8, 24, 320, 6);
    const diskMaterial = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 } },
      vertexShader: `
        varying vec3 vLocal;
        varying vec2 vUv;
        void main() { vLocal = position; vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
      `,
      fragmentShader: `
        uniform float uTime;
        varying vec3 vLocal;
        varying vec2 vUv;
        void main() {
          float r = length(vLocal.xy);
          float angle = atan(vLocal.y, vLocal.x);
          float spiral = sin(angle * 2.2 - r * .34 - uTime * .36);
          float turbulence = sin(r * 1.55 - uTime * 1.1 + sin(angle * 7.0 + r * .12) * 1.8) * .5 + .5;
          float filaments = sin(r * 3.7 + spiral * 2.2 + sin(angle * 3.0 - uTime * .2)) * .5 + .5;
          float inner = smoothstep(6.7, 8.5, r);
          float outer = 1.0 - smoothstep(20.0, 24.0, r);
          float doppler = .56 + .62 * pow(.5 + .5 * cos(angle - .75 - uTime * .11), 1.7);
          float alpha = inner * outer * (.11 + turbulence * .17 + filaments * .09) * doppler;
          vec3 gold = vec3(1.0, .29, .075);
          vec3 ice = vec3(.22, .56, .92);
          vec3 color = mix(gold, ice, smoothstep(7.0, 23.0, r) * .72);
          color *= doppler;
          color += vec3(1.0, .54, .25) * pow(max(0.0, filaments), 8.0) * .22;
          gl_FragColor = vec4(color, alpha);
        }
      `,
      transparent: true,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const disk = new THREE.Mesh(diskGeometry, diskMaterial);
    disk.rotation.x = 1.34;
    disk.rotation.z = -.19;
    group.add(disk);
    const halo = new THREE.Mesh(new THREE.TorusGeometry(6.7, .13, 16, 256), new THREE.MeshBasicMaterial({ color: 0xffbd80, transparent: true, opacity: .78 }));
    halo.rotation.x = 1.34;
    group.add(halo);
    const outerHalo = new THREE.Mesh(new THREE.TorusGeometry(7.35, .045, 10, 256), new THREE.MeshBasicMaterial({ color: 0x78bdff, transparent: true, opacity: .56 }));
    outerHalo.rotation.x = 1.34;
    outerHalo.rotation.z = .16;
    group.add(outerHalo);
    scene.add(group);
    addFocusable(group, { key: 'blackhole', type: 'blackhole', object: group, radius: 25, focusDistance: 68 });
    return { group, diskMaterial };
  }
  const blackHole = makeBlackHole();

  const shipMaterials = {
    hull: new THREE.MeshStandardMaterial({ color: 0x9aa9b8, metalness: .84, roughness: .31 }),
    wing: new THREE.MeshStandardMaterial({ color: 0x303c4b, metalness: .74, roughness: .42 }),
    trim: new THREE.MeshStandardMaterial({ color: 0x141e2c, metalness: .56, roughness: .48 }),
    glass: new THREE.MeshPhysicalMaterial({ color: 0x65c9eb, emissive: 0x123c56, emissiveIntensity: .65, metalness: .45, roughness: .18, clearcoat: .9 }),
  };

  function addWing(group, side) {
    const shape = new THREE.Shape();
    shape.moveTo(.2, .82);
    shape.lineTo(1.95, -.94);
    shape.lineTo(1.44, -1.39);
    shape.lineTo(.28, -.72);
    shape.closePath();
    const geometry = new THREE.ExtrudeGeometry(shape, { depth: .12, bevelEnabled: true, bevelSegments: 3, steps: 1, bevelSize: .06, bevelThickness: .035 });
    const wing = new THREE.Mesh(geometry, shipMaterials.wing);
    wing.rotation.x = Math.PI / 2;
    wing.scale.x = side;
    wing.position.y = -.13;
    group.add(wing);
    const fin = new THREE.Mesh(new RoundedBoxGeometry(.08, .34, 1.6, 3, .035), shipMaterials.hull);
    fin.position.set(side * 1.5, .02, -.73);
    fin.rotation.z = side * -.16;
    group.add(fin);
  }

  function makeShip({ name, key, scale = 1, color = 0x8bb8d8, engine = 0x6bdcff, path, duration = 34, phase = 0 }) {
    const group = new THREE.Group();
    group.scale.setScalar(scale);
    group.userData.focusData = { key, label: name, type: 'ship', object: group, radius: 2.4 * scale, focusDistance: 8 * scale };
    const hullMaterial = shipMaterials.hull.clone();
    hullMaterial.color.setHex(color);
    const hullPoints = [
      [0, 0, 2.2, .035], [0, .03, 1.6, .20], [0, 0, .75, .36], [0, -.015, -.25, .48],
      [0, -.04, -1.0, .38], [0, -.08, -1.62, .22], [0, -.08, -1.9, .09],
    ];
    const vertices = [], indices = [];
    const sides = 16;
    hullPoints.forEach(([centerX, centerY, z, radius]) => {
      for (let i = 0; i < sides; i += 1) {
        const angle = (i / sides) * TAU;
        const vertical = Math.cos(angle);
        const horizontal = Math.sin(angle);
        vertices.push(centerX + horizontal * radius, centerY + vertical * radius * .74, z);
      }
    });
    for (let row = 0; row < hullPoints.length - 1; row += 1) for (let i = 0; i < sides; i += 1) {
      const a = row * sides + i, b = row * sides + (i + 1) % sides, c = (row + 1) * sides + i, d = (row + 1) * sides + (i + 1) % sides;
      indices.push(a, c, b, b, c, d);
    }
    const hullGeometry = new THREE.BufferGeometry();
    hullGeometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    hullGeometry.setIndex(indices);
    hullGeometry.computeVertexNormals();
    const hull = new THREE.Mesh(hullGeometry, hullMaterial);
    group.add(hull);
    addWing(group, 1);
    addWing(group, -1);
    const cockpit = new THREE.Mesh(new THREE.CapsuleGeometry(.17, .6, 4, 8), shipMaterials.glass);
    cockpit.position.set(0, .28, .72);
    cockpit.rotation.x = Math.PI / 2.6;
    group.add(cockpit);
    const dorsal = new THREE.Mesh(new RoundedBoxGeometry(.12, .45, 1.2, 3, .05), hullMaterial);
    dorsal.position.set(0, .35, -.6);
    dorsal.rotation.x = -.18;
    group.add(dorsal);
    const engineMaterial = new THREE.MeshBasicMaterial({ color: engine });
    for (const x of [-.23, .23]) {
      const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(.13, .2, .35, 20), shipMaterials.trim);
      nozzle.rotation.x = Math.PI / 2;
      nozzle.position.set(x, -.08, -1.72);
      group.add(nozzle);
      const plume = new THREE.Mesh(new THREE.ConeGeometry(.16, 2.0, 24, 1, true), new THREE.MeshBasicMaterial({
        color: engine, transparent: true, opacity: .28, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, depthWrite: false,
      }));
      plume.rotation.x = -Math.PI / 2;
      plume.position.set(x, -.08, -2.64);
      plume.userData.plume = true;
      group.add(plume);
      const core = new THREE.Mesh(new THREE.CylinderGeometry(.09, .02, 1.72, 16, 1, true), engineMaterial);
      core.rotation.x = Math.PI / 2;
      core.position.set(x, -.08, -2.56);
      group.add(core);
    }
    for (const side of [-1, 1]) {
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(.065, 16, 12), new THREE.MeshBasicMaterial({ color: side < 0 ? 0xff574c : 0x59ffdd }));
      lamp.position.set(side * 1.46, .02, -.68);
      group.add(lamp);
    }
    scene.add(group);
    const data = group.userData.focusData;
    bodies.push({ root: group, ...data });
    group.traverse((child) => { if (child.isMesh) { child.userData.focusData = data; bodyMeshes.push(child); } });
    return { group, path, duration, phase, name, data };
  }

  const ships = [
    makeShip({
      name: 'Courier', key: 'eurorack', scale: 1.5, color: 0xb9c9d8, engine: 0x7bdcff,
      path: (t) => vec3(-45 + 90 * t, 8 + Math.sin(t * TAU) * 2.6, 2 + Math.sin(t * TAU) * 2.2), duration: 38, phase: .12,
    }),
    makeShip({
      name: 'Long-haul', key: 'fx', scale: 1.08, color: 0xb89a72, engine: 0xff9e5e,
      path: (t) => vec3(36 + Math.cos(t * TAU) * 30, -7 + Math.sin(t * TAU) * 10, -91 + Math.sin(t * TAU) * 18), duration: 73, phase: .63,
    }),
    makeShip({
      name: 'Scout', key: 'vst', scale: .46, color: 0x91b3d7, engine: 0x9f8aff,
      path: (t) => vec3(12 + Math.sin(t * TAU) * 25, 22 + Math.cos(t * TAU) * 11, -148 + Math.cos(t * TAU) * 12), duration: 46, phase: .42,
    }),
  ];

  function updateShip(ship, elapsed) {
    const t = ((elapsed / ship.duration + ship.phase) % 1 + 1) % 1;
    const ahead = ((t + .001) % 1 + 1) % 1;
    const before = ((t - .001 + 1) % 1 + 1) % 1;
    const position = ship.path(t);
    const direction = ship.path(ahead).sub(ship.path(before)).normalize();
    ship.group.position.copy(position);
    const facing = new THREE.Vector3(0, 0, 1);
    ship.group.quaternion.setFromUnitVectors(facing, direction);
    ship.group.rotateY(Math.sin(elapsed * .16 + ship.phase * 9) * .045);
    ship.group.rotateX(Math.cos(elapsed * .13 + ship.phase * 11) * .025);
    ship.group.children.forEach((child) => {
      if (!child.userData.plume) return;
      child.scale.y = .82 + Math.sin(elapsed * 8 + ship.phase) * .12;
      child.material.opacity = .2 + Math.sin(elapsed * 10 + ship.phase) * .055;
    });
    return { t, position };
  }

  const worldGroups = [primary, euro, fx, vst, max, mac, neutron];
  const productWorlds = [...worldGroups, moon];
  const solarRoot = new THREE.Group();
  solarRoot.position.copy(sceneAnchor);
  solarRoot.rotation.set(.19, -.16, .035);
  solarRoot.visible = false;
  scene.add(solarRoot);
  const solarBodyMeshes = [];
  const solarBodies = [];
  const solarWorldsByKey = new Map();
  const solarFocusEntries = [];
  const solarWorldSpecs = [
    { key: 'eurorack', label: 'EURORACK', radius: 1.5, orbit: 310, period: .241, palette: 'copper', color: 0xff9d6a },
    { key: 'pedal', label: 'FX PEDAL', radius: 3.8, orbit: 470, period: .615, palette: 'moon', color: 0xff83be },
    { key: 'vst', label: 'VST', radius: 4, orbit: 650, period: 1, palette: 'blue', color: 0x83bdff },
    { key: 'macos', label: 'macOS APP', radius: 2.1, orbit: 910, period: 1.881, palette: 'copper', color: 0xd0a0ff },
    { key: 'max', label: 'MAX / MSP', radius: 42, orbit: 1450, period: 11.86, palette: 'gas', gas: true, color: 0xe7b68d },
    { key: 'firmware', label: 'FIRMWARE', radius: 36, orbit: 2150, period: 29.46, palette: 'gas', gas: true, rings: true, color: 0xe5d0a3 },
    { key: 'usb-audio', label: 'USB AUDIO', radius: 16, orbit: 3000, period: 84.01, palette: 'ice', color: 0x84cfff },
    { key: 'ble-midi', label: 'BLE MIDI', radius: 15, orbit: 3900, period: 164.8, palette: 'ice', color: 0x9fbaff },
    { key: 'ableton-link', label: 'ABLETON LINK', radius: .9, orbit: 4900, period: 248.1, palette: 'moon', color: 0x81ead5 },
    { key: 'software', label: 'SMALL SOFTWARE', radius: 1.2, orbit: 5700, period: 557, palette: 'copper', color: 0xffbc81 },
  ];
  const sunRadius = 105;
  const solarSun = new THREE.Mesh(
    planetGeometryForLevel(2),
    new THREE.MeshBasicMaterial({ color: 0xffc16c }),
  );
  registerPlanetLod(solarSun, sunRadius);
  solarSun.userData.focusData = { key: 'sun', type: 'star', object: solarSun, radius: sunRadius, focusDistance: 340 };
  solarRoot.add(solarSun);
  solarBodyMeshes.push(solarSun);
  const solarSunGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: starGlow, color: 0xffa448, transparent: true, opacity: .42, blending: THREE.AdditiveBlending, depthWrite: false }));
  solarSunGlow.scale.set(300, 300, 1);
  solarRoot.add(solarSunGlow);
  const solarLight = new THREE.PointLight(0xffd4a0, 1700, 15000, 1.35);
  solarRoot.add(solarLight);
  const solarHitTarget = new THREE.Mesh(new THREE.SphereGeometry(sunRadius * 1.22, 24, 18), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide }));
  solarHitTarget.userData.focusData = solarSun.userData.focusData;
  solarHitTarget.userData.isFocusHitTarget = true;
  solarRoot.add(solarHitTarget);
  solarBodyMeshes.push(solarHitTarget);
  solarFocusEntries.push({ name: 'SUN', key: 'sun', root: solarSun, focusData: solarSun.userData.focusData, color: 0xffb34e, lift: sunRadius * 1.35 });

  const solarOrbitMaterial = new THREE.MeshBasicMaterial({ color: 0x91bad0, transparent: true, opacity: .14, side: THREE.DoubleSide, depthWrite: false });
  for (const [index, spec] of solarWorldSpecs.entries()) {
    const orbit = new THREE.Group();
    const orbitLine = new THREE.Mesh(new THREE.RingGeometry(spec.orbit - 1.1, spec.orbit + 1.1, 192), solarOrbitMaterial);
    orbitLine.rotation.x = Math.PI / 2;
    solarRoot.add(orbitLine);
    solarRoot.add(orbit);
    const surface = makeSurfaceTexture(spec.gas ? 'gas' : 'rock', spec.palette, spec.radius > 15 ? 'hero' : 'standard');
    const material = new THREE.MeshStandardMaterial({
      map: surface,
      roughness: spec.gas ? .73 : .88,
      metalness: .02,
      emissive: new THREE.Color(spec.color),
      emissiveIntensity: .022,
    });
    const planetGroup = new THREE.Group();
    planetGroup.position.x = spec.orbit;
    const planet = new THREE.Mesh(planetGeometryForLevel(2), material);
    registerPlanetLod(planet, spec.radius);
    planet.rotation.z = .18 + random() * .4;
    planetGroup.add(planet);
    solarBodyMeshes.push(planet);
    if (spec.rings) {
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(spec.radius * 1.35, spec.radius * 2.25, 96),
        new THREE.MeshBasicMaterial({ color: 0xb8b2a8, transparent: true, opacity: .38, side: THREE.DoubleSide, depthWrite: false }),
      );
      ring.rotation.x = Math.PI * .38;
      planetGroup.add(ring);
    }
    const atmosphere = new THREE.Mesh(
      planetGeometryForLevel(2),
      new THREE.MeshBasicMaterial({ color: spec.color, transparent: true, opacity: .1, side: THREE.BackSide, depthWrite: false, blending: THREE.AdditiveBlending }),
    );
    registerPlanetLod(atmosphere, spec.radius * 1.045);
    planetGroup.add(atmosphere);
    const focusData = { key: spec.key, type: 'solar-planet', object: planetGroup, radius: spec.radius, focusDistance: Math.max(17, spec.radius * 3.7 + 5) };
    planetGroup.userData.focusData = focusData;
    planetGroup.userData.labelLift = Math.max(5, spec.radius * 1.35);
    planetGroup.userData.orbit = orbit;
    planetGroup.userData.orbitRate = TAU / (5 * 60 * spec.period);
    planetGroup.userData.phase = Math.random() * TAU;
    orbit.rotation.y = planetGroup.userData.phase;
    orbit.add(planetGroup);
    const hitRadius = Math.max(12, spec.radius * 1.6);
    const hitTarget = new THREE.Mesh(
      new THREE.SphereGeometry(hitRadius, 20, 16),
      new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide }),
    );
    hitTarget.userData.focusData = focusData;
    hitTarget.userData.isFocusHitTarget = true;
    planetGroup.add(hitTarget);
    solarBodyMeshes.push(hitTarget);
    const body = { ...spec, orbitGroup: orbit, object: planetGroup, focusData, hitTarget };
    solarBodies.push(body);
    solarWorldsByKey.set(spec.key, body);
    solarFocusEntries.push({ name: spec.label, key: spec.key, root: planetGroup, focusData, color: spec.color, lift: planetGroup.userData.labelLift, solarOnly: true });
  }
  const galaxyNames = ['ANDROMEDA · M31', 'TRIANGULUM · M33', 'WHIRLPOOL · M51', 'SOMBRERO · M104', 'PINWHEEL · M101'];
  const galaxyRadii = [1900, 1650, 1250, 980, 1180];
  const galaxyFocusEntries = distantGalaxies.map((galaxy, index) => {
    const key = `galaxy-${index + 1}`;
    const radius = galaxyRadii[index];
    const focusData = { key, type: 'galaxy', object: galaxy, radius, focusDistance: Math.max(900, radius * 1.05) };
    galaxy.userData.focusData = focusData;
    const hitTarget = new THREE.Mesh(
      new THREE.SphereGeometry(Math.max(80, radius * .075), 20, 16),
      new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide }),
    );
    hitTarget.userData.focusData = focusData;
    galaxy.add(hitTarget);
    bodyMeshes.push(hitTarget);
    return { name: galaxyNames[index], key, root: galaxy, focusData, color: index === 0 ? 0x9bbcff : 0xbab1ff, cosmicOnly: true, lift: radius * .045 };
  });
  nebulaFocusEntries.forEach((entry) => bodyMeshes.push(entry.root));
  const clouds = worldGroups.map((body) => body.object.userData.cloudLayer).filter(Boolean);
  const worldModeButtons = Array.from(document.querySelectorAll('[data-world-mode]'));
  const worldLabelLayer = document.querySelector('#worldLabels');
  const starWash = document.querySelector('.star-wash');
  const bigSystemBackdrop = document.querySelector('#bigSystemBackdrop');
  const controlSystemElement = document.querySelector('#controlSystem');
  const commandRailElement = document.querySelector('#commandRail');
  const themeBodyMeshes = [];
  const biologicalBodyMeshes = [];
  const quantumBodyMeshes = [];
  const biologicalRoots = [];
  const quantumRoots = [];
  const quantumOrbits = [];
  const labelEntries = [];
  const worldModeKeys = ['galaxy', 'microbiology', 'quantum', 'matrix', 'wildlife', 'desk', 'synth', 'toybox', 'workshop', 'prehistoric', 'cinematic', 'solar', 'big-system'];

  const biologicalPalette = {
    tools: [0x47bdf1, 0x8ce5f5], eurorack: [0xff9b5d, 0xffd08b],
    fx: [0xf45f9d, 0xffa5d1], vst: [0xa28aff, 0xd2b9ff],
    max: [0x5de4c6, 0xb4fff0], macos: [0x72b8ff, 0xc3e6ff],
    neutron: [0xff67cb, 0xffb8e6], satellite: [0xa2ceff, 0xd6efff],
  };
  const productNames = {
    tools: 'GOHO TOOLS', eurorack: 'EURORACK', fx: 'FX PEDAL', vst: 'VST',
    max: 'MAX / MSP', macos: 'macOS APP', neutron: 'SMALL SOFTWARE', satellite: 'BLE MIDI',
  };
  const formatColor = (value) => `#${value.toString(16).padStart(6, '0')}`;
  const wrapAngle = (angle) => THREE.MathUtils.euclideanModulo(angle + Math.PI, TAU) - Math.PI;

  function makeBiologicalWorld(body, index) {
    const focusData = body.object.userData.focusData;
    const root = new THREE.Group();
    root.position.copy(body.object.getWorldPosition(vec3()));
    root.userData.focusData = focusData;
    const [colorValue, highlightValue] = biologicalPalette[body.key] || biologicalPalette.tools;
    const color = new THREE.Color(colorValue);
    const highlight = new THREE.Color(highlightValue);
    const cellRadius = clamp(Math.cbrt(body.radius) * 4.15, 3.3, 19);
    root.userData.labelLift = cellRadius * 1.45;
    root.userData.focusDistance = Math.max(15, cellRadius * 3.2);

    const membrane = new THREE.Mesh(
      new THREE.SphereGeometry(cellRadius, 48, 32),
      new THREE.MeshPhysicalMaterial({
        color: highlight,
        emissive: color,
        emissiveIntensity: .13,
        roughness: .28,
        metalness: .02,
        clearcoat: .82,
        clearcoatRoughness: .18,
        transparent: true,
        opacity: .24,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    root.add(membrane);

    const cytoplasm = new THREE.Mesh(
      new THREE.SphereGeometry(cellRadius * .78, 40, 28),
      new THREE.MeshStandardMaterial({ color: color.clone().multiplyScalar(.72), emissive: color, emissiveIntensity: .1, roughness: .55, metalness: .02 }),
    );
    root.add(cytoplasm);

    const nucleus = new THREE.Mesh(
      new THREE.SphereGeometry(cellRadius * .28, 32, 24),
      new THREE.MeshPhysicalMaterial({ color: highlight, emissive: color, emissiveIntensity: .32, roughness: .32, metalness: .05, clearcoat: .65 }),
    );
    nucleus.position.set(cellRadius * -.08, cellRadius * .05, cellRadius * .08);
    root.add(nucleus);
    const nucleolus = new THREE.Mesh(
      new THREE.SphereGeometry(cellRadius * .105, 20, 16),
      new THREE.MeshBasicMaterial({ color: 0xf4fbff }),
    );
    nucleolus.position.copy(nucleus.position).add(vec3(cellRadius * .08, cellRadius * .035, cellRadius * .22));
    root.add(nucleolus);

    const mitochondrionGeometry = new THREE.CapsuleGeometry(.085, .36, 4, 12);
    const mitochondrionMaterial = new THREE.MeshStandardMaterial({ color: 0xffab6a, emissive: 0x8c3c28, emissiveIntensity: .26, roughness: .43 });
    for (let organelle = 0; organelle < 4; organelle += 1) {
      const angle = organelle * TAU / 4 + index * .31;
      const direction = vec3(Math.cos(angle), Math.sin(angle) * .72, Math.sin(angle * 1.7) * .65).normalize();
      const mitochondrion = new THREE.Mesh(mitochondrionGeometry, mitochondrionMaterial);
      mitochondrion.scale.setScalar(cellRadius * (.7 + (organelle % 2) * .12));
      mitochondrion.position.copy(direction).multiplyScalar(cellRadius * .49);
      mitochondrion.quaternion.setFromUnitVectors(vec3(0, 1, 0), direction);
      root.add(mitochondrion);
    }

    const vesicleGeometry = new THREE.SphereGeometry(.075, 14, 10);
    const vesicleMaterial = new THREE.MeshBasicMaterial({ color: highlight });
    for (let vesicle = 0; vesicle < 9; vesicle += 1) {
      const angle = vesicle * TAU / 9 + index * .22;
      const bead = new THREE.Mesh(vesicleGeometry, vesicleMaterial);
      bead.position.set(Math.cos(angle) * cellRadius * .65, Math.sin(angle * 1.31) * cellRadius * .56, Math.sin(angle) * cellRadius * .54);
      bead.scale.setScalar(.65 + (vesicle % 3) * .18);
      root.add(bead);
    }

    const ciliumMaterial = new THREE.MeshBasicMaterial({ color: highlight, transparent: true, opacity: .75 });
    for (let cilium = 0; cilium < 3; cilium += 1) {
      const startAngle = cilium * TAU / 3 + index * .4;
      const start = vec3(Math.cos(startAngle) * cellRadius * .82, Math.sin(startAngle) * cellRadius * .72, Math.sin(startAngle * 1.4) * cellRadius * .35);
      const points = [start];
      for (let segment = 1; segment <= 5; segment += 1) {
        const t = segment / 5;
        points.push(start.clone().add(vec3(t * cellRadius * .24, Math.sin(t * 4 + cilium) * cellRadius * .18, t * cellRadius * .62)));
      }
      const curve = new THREE.CatmullRomCurve3(points);
      root.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 28, cellRadius * .012, 6, false), ciliumMaterial));
    }

    root.userData.spinSpeed = (index % 2 ? -1 : 1) * (.018 + index * .0015);
    root.traverse((child) => {
      if (!child.isMesh) return;
      child.userData.focusData = focusData;
      themeBodyMeshes.push(child);
      biologicalBodyMeshes.push(child);
    });
    scene.add(root);
    biologicalRoots.push(root);
    return root;
  }

  function makeQuantumWorld(body, index) {
    const focusData = body.object.userData.focusData;
    const root = new THREE.Group();
    root.position.copy(body.object.getWorldPosition(vec3()));
    root.userData.focusData = focusData;
    const [colorValue, highlightValue] = biologicalPalette[body.key] || biologicalPalette.tools;
    const color = new THREE.Color(colorValue);
    const highlight = new THREE.Color(highlightValue);
    const atomRadius = clamp(Math.cbrt(body.radius) * 3.5, 4.2, 17);
    root.userData.labelLift = atomRadius * 1.55;
    root.userData.focusDistance = Math.max(16, atomRadius * 3.4);
    const core = new THREE.Mesh(
      new THREE.SphereGeometry(atomRadius * .16, 32, 24),
      new THREE.MeshBasicMaterial({ color: 0xf1fbff }),
    );
    root.add(core);
    for (let proton = 0; proton < 5; proton += 1) {
      const particle = new THREE.Mesh(
        new THREE.SphereGeometry(atomRadius * .075, 18, 14),
        new THREE.MeshBasicMaterial({ color: proton % 2 ? highlight : color }),
      );
      const angle = proton * TAU / 5;
      particle.position.set(Math.cos(angle) * atomRadius * .12, Math.sin(angle * 1.7) * atomRadius * .1, Math.sin(angle) * atomRadius * .12);
      root.add(particle);
    }

    const orbitalPalette = [color, highlight, new THREE.Color(0xdcecff)];
    for (let orbitIndex = 0; orbitIndex < 3; orbitIndex += 1) {
      const orbitRadius = atomRadius * (.64 + orbitIndex * .18);
      const orbit = new THREE.Group();
      orbit.rotation.set(.58 + orbitIndex * .47, orbitIndex * 1.17, .35 + orbitIndex * .62);
      const orbitMaterial = new THREE.MeshBasicMaterial({ color: orbitalPalette[orbitIndex], transparent: true, opacity: .36, blending: THREE.AdditiveBlending, depthWrite: false });
      const ring = new THREE.Mesh(new THREE.TorusGeometry(orbitRadius, atomRadius * .012, 8, 96), orbitMaterial);
      orbit.add(ring);
      const electron = new THREE.Mesh(
        new THREE.SphereGeometry(atomRadius * .065, 18, 14),
        new THREE.MeshBasicMaterial({ color: orbitalPalette[orbitIndex] }),
      );
      electron.position.set(orbitRadius, 0, 0);
      orbit.add(electron);
      orbit.userData.spinSpeed = (orbitIndex % 2 ? -1 : 1) * (.27 + index * .016 + orbitIndex * .08);
      root.add(orbit);
      quantumOrbits.push(orbit);
    }

    root.traverse((child) => {
      if (!child.isMesh) return;
      child.userData.focusData = focusData;
      themeBodyMeshes.push(child);
      quantumBodyMeshes.push(child);
    });
    scene.add(root);
    quantumRoots.push(root);
    return root;
  }

  const alternateWorlds = new Map();
  productWorlds.forEach((body, index) => {
    const biological = makeBiologicalWorld(body, index);
    const quantum = makeQuantumWorld(body, index);
    alternateWorlds.set(body.key, { body, biological, quantum });
  });

  const themedWorlds = new Map();
  const themedRootByMode = new Map();
  const modeAccents = {
    matrix: [0x25e575, 0xb6ffd2], wildlife: [0x477e4c, 0xb8d98c], desk: [0x72b8d8, 0xe4c68c],
    synth: [0xe773b7, 0x68d9e5], toybox: [0xff8b4d, 0xffd266], workshop: [0x36c5a2, 0x9eb5c6],
    prehistoric: [0x8ba842, 0xd3b56e],
  };
  const themeModes = ['matrix', 'wildlife', 'desk', 'synth', 'toybox', 'workshop', 'prehistoric'];
  function makeCodeTexture() {
    const source = document.createElement('canvas');
    source.width = 96; source.height = 256;
    const context = source.getContext('2d');
    context.clearRect(0, 0, source.width, source.height);
    context.font = '16px monospace';
    context.textAlign = 'center';
    for (let column = 0; column < 5; column += 1) {
      for (let row = 0; row < 13; row += 1) {
        context.fillStyle = row === 0 ? '#dcffe8' : `rgba(45,255,120,${.18 + random() * .68})`;
        context.fillText(String.fromCharCode(0x30a0 + Math.floor(random() * 96)), 10 + column * 19, 18 + row * 19);
      }
    }
    const texture = new THREE.CanvasTexture(source);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  }
  const matrixTexture = makeCodeTexture();
  const themeSharedGeometry = {
    sphere: new THREE.SphereGeometry(1, 24, 16),
    cone: new THREE.ConeGeometry(1, 1, 20),
    cylinder: new THREE.CylinderGeometry(1, 1, 1, 18),
    box: new RoundedBoxGeometry(1, 1, 1, 2, .16),
    flatBox: new THREE.BoxGeometry(1, 1, 1),
  };
  function buildThemedWorld(mode, body, index, parent, focusMeshes) {
    const [accentValue, highlightValue] = modeAccents[mode];
    const accent = new THREE.MeshStandardMaterial({ color: accentValue, emissive: accentValue, emissiveIntensity: .2, metalness: .24, roughness: .48 });
    const highlight = new THREE.MeshStandardMaterial({ color: highlightValue, emissive: highlightValue, emissiveIntensity: .08, metalness: .12, roughness: .4 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x101823, metalness: .64, roughness: .38 });
    const warm = new THREE.MeshStandardMaterial({ color: 0xb98a5d, metalness: .38, roughness: .52 });
    const root = new THREE.Group();
    root.position.copy(body.object.getWorldPosition(vec3()));
    root.userData.focusData = body.object.userData.focusData;
    root.userData.labelLift = 28;
    root.userData.focusDistance = 78;
    root.userData.spinSpeed = (index % 2 ? -1 : 1) * (.006 + index * .0006);
    parent.add(root);
    const add = (geometry, material, position, scale = [1, 1, 1], rotation = [0, 0, 0]) => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(...position);
      mesh.scale.set(...scale);
      mesh.rotation.set(...rotation);
      mesh.userData.focusData = root.userData.focusData;
      root.add(mesh);
      focusMeshes.push(mesh);
      return mesh;
    };
    const box = (material, p, s, r) => add(themeSharedGeometry.box, material, p, s, r);
    const sphere = (material, p, s) => add(themeSharedGeometry.sphere, material, p, s);
    const cylinder = (material, p, s, r = [0, 0, 0]) => add(themeSharedGeometry.cylinder, material, p, s, r);
    const cone = (material, p, s) => add(themeSharedGeometry.cone, material, p, s);

    if (mode === 'matrix') {
      const core = new THREE.Mesh(new THREE.IcosahedronGeometry(8 + index % 3 * 2, 1), accent);
      core.userData.focusData = root.userData.focusData; root.add(core); focusMeshes.push(core);
      const halo = new THREE.Mesh(new THREE.TorusGeometry(15 + index % 3 * 2, .18, 8, 90), highlight);
      halo.rotation.set(.5 + index * .3, .2, .8); halo.userData.focusData = root.userData.focusData; root.add(halo); focusMeshes.push(halo);
      for (let column = 0; column < 4; column += 1) {
        const rain = new THREE.Mesh(new THREE.PlaneGeometry(7, 33 + (column % 2) * 12), new THREE.MeshBasicMaterial({ map: matrixTexture, color: 0x8affb6, transparent: true, opacity: .52, side: THREE.DoubleSide, depthWrite: false }));
        rain.position.set((column - 1.5) * 12, (column % 2 ? 0 : 8), -12 - column * 2);
        rain.userData.focusData = root.userData.focusData; rain.userData.rainPhase = index + column; rain.userData.rainBaseY = rain.position.y;
        root.add(rain); focusMeshes.push(rain);
      }
    } else if (mode === 'wildlife') {
      const ground = new THREE.Mesh(new THREE.CylinderGeometry(36, 39, 3, 48), new THREE.MeshStandardMaterial({ color: 0x293e2d, roughness: .88 }));
      ground.position.y = -16; ground.userData.focusData = root.userData.focusData; root.add(ground); focusMeshes.push(ground);
      for (let tree = 0; tree < 5; tree += 1) {
        const x = Math.cos(tree * 1.26 + index) * (16 + tree % 2 * 6);
        const z = Math.sin(tree * 1.26 + index) * (13 + tree % 2 * 5);
        cylinder(warm, [x, -2, z], [1.8, 17 + tree % 3 * 3, 1.8]);
        cone(accent, [x, 11 + tree % 3 * 3, z], [8 + tree % 2 * 2, 21, 8 + tree % 2 * 2]);
      }
      const animal = new THREE.Group(); root.add(animal);
      const torso = new THREE.Mesh(new THREE.CapsuleGeometry(3.6, 12, 5, 12), warm); torso.rotation.z = Math.PI / 2; animal.add(torso);
      const head = new THREE.Mesh(new THREE.SphereGeometry(4.2, 20, 16), highlight); head.position.set(9, 3, 0); animal.add(head);
      const muzzle = new THREE.Mesh(new THREE.ConeGeometry(2, 6, 16), warm); muzzle.rotation.z = -Math.PI / 2; muzzle.position.set(13, 1, 0); animal.add(muzzle);
      for (const x of [-5, 5]) for (const z of [-2.2, 2.2]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(.8, .62, 8, 10), dark); leg.position.set(x, -6, z); animal.add(leg);
      }
      animal.position.set(0, -3, 2);
      animal.traverse((node) => { if (node.isMesh) { node.userData.focusData = root.userData.focusData; focusMeshes.push(node); } });
      for (let bird = 0; bird < 3; bird += 1) {
        const wing = new THREE.Mesh(new THREE.ConeGeometry(1.2, 8, 8), highlight);
        wing.scale.set(1, .18, 1); wing.position.set(-15 + bird * 15, 28 + Math.sin(bird * 2) * 5, -18 - bird * 3); wing.rotation.z = Math.PI / 2; wing.userData.focusData = root.userData.focusData; root.add(wing); focusMeshes.push(wing);
      }
    } else if (mode === 'desk') {
      box(warm, [0, -12, 2], [59, 3, 34]);
      for (const x of [-24, 24]) for (const z of [-10, 12]) box(dark, [x, -22, z], [3, 18, 3]);
      box(dark, [0, 5, -11], [34, 23, 2]);
      box(accent, [0, 5, -9.7], [29, 18, .35]);
      cylinder(dark, [0, -5, -10], [2, 10, 2]);
      box(dark, [1, -9.5, 4], [31, 1.2, 9]);
      for (let key = 0; key < 24; key += 1) box(highlight, [-12 + key % 12 * 2.2, -8.4, 1 + Math.floor(key / 12) * 3], [1.6, .6, 1.5]);
      box(accent, [-19, -8.4, -2], [6, .7, 6]);
      sphere(highlight, [20, -8, -2], [3.4, 4.5, 3.4]);
    } else if (mode === 'synth') {
      box(dark, [0, -9, 0], [59, 4, 31]);
      box(accent, [0, -6.5, -2], [54, .7, 24]);
      for (let knob = 0; knob < 15; knob += 1) {
        const x = -23 + (knob % 5) * 11.5;
        const z = -10 + Math.floor(knob / 5) * 7;
        cylinder(highlight, [x, -4.8, z], [1.6, 2.6, 1.6]);
        sphere(accent, [x, -3.2, z], [1.9, .5, 1.9]);
      }
      for (let key = 0; key < 14; key += 1) box(key % 3 ? highlight : warm, [-23 + key * 3.5, -12.7, 12], [2.9, 1.2, 9]);
      for (let cable = 0; cable < 3; cable += 1) {
        const curve = new THREE.CatmullRomCurve3([vec3(-23 + cable * 20, -4, -10), vec3(-23 + cable * 20, 4, -12), vec3(-15 + cable * 20, 8, -9), vec3(-10 + cable * 20, -2, -8)]);
        const wire = new THREE.Mesh(new THREE.TubeGeometry(curve, 24, .36, 7, false), cable % 2 ? accent : highlight);
        wire.userData.focusData = root.userData.focusData; root.add(wire); focusMeshes.push(wire);
      }
    } else if (mode === 'toybox') {
      box(accent, [0, -15, 0], [54, 3, 42]);
      for (let block = 0; block < 7; block += 1) {
        const angle = block * TAU / 7;
        box(block % 2 ? highlight : warm, [Math.cos(angle) * 20, -7 + block % 3 * 4, Math.sin(angle) * 15], [10 + block % 3 * 3, 10 + block % 2 * 5, 10]);
      }
      box(dark, [0, 4, 0], [14, 13, 10]);
      sphere(highlight, [0, 14, 0], [9, 9, 9]);
      sphere(dark, [-3, 15, 7], [1.3, 1.5, .8]); sphere(dark, [3, 15, 7], [1.3, 1.5, .8]);
      box(accent, [0, -9, 0], [18, 7, 12]);
      for (const x of [-5, 5]) cylinder(warm, [x, -15, 0], [2.2, 6, 2.2]);
    } else if (mode === 'workshop') {
      box(dark, [0, -14, 0], [58, 3, 37]);
      box(accent, [0, -11.8, 0], [51, .6, 31]);
      for (let chip = 0; chip < 9; chip += 1) {
        const x = -19 + chip % 3 * 19;
        const z = -10 + Math.floor(chip / 3) * 10;
        box(dark, [x, -8.7, z], [8, 4, 7]);
        for (const side of [-1, 1]) box(warm, [x + side * 5, -9.5, z], [1, 1, 5]);
      }
      for (let trace = 0; trace < 5; trace += 1) box(highlight, [-13 + trace * 6.5, -11.25, 14], [4.8, .25, 1]);
      cylinder(warm, [22, 0, -8], [1.8, 29, 1.8], [0, 0, -.64]);
      sphere(highlight, [30, 10, -8], [2.7, 2.7, 2.7]);
    } else if (mode === 'prehistoric') {
      const ground = new THREE.Mesh(new THREE.CylinderGeometry(42, 47, 5, 40), new THREE.MeshStandardMaterial({ color: 0x3a4328, roughness: .96 }));
      ground.position.y = -18; ground.userData.focusData = root.userData.focusData; root.add(ground); focusMeshes.push(ground);
      for (let tree = 0; tree < 7; tree += 1) {
        const x = Math.cos(tree * .9 + index) * (19 + tree % 3 * 5);
        const z = Math.sin(tree * .9 + index) * (17 + tree % 2 * 5);
        cylinder(warm, [x, -3, z], [2, 24, 2]);
        cone(accent, [x, 14, z], [11 + tree % 2 * 2, 25, 11 + tree % 2 * 2]);
      }
      const bodyShape = new THREE.Mesh(new THREE.CapsuleGeometry(5, 17, 5, 16), accent); bodyShape.rotation.z = Math.PI / 2; bodyShape.position.set(1, -4, 0); root.add(bodyShape);
      const neck = new THREE.Mesh(new THREE.CylinderGeometry(2.3, 3.5, 13, 16), accent); neck.rotation.z = -.72; neck.position.set(10, 2, 0); root.add(neck);
      sphere(highlight, [15, 7, 0], [5.4, 4, 4.6]);
      const tail = new THREE.Mesh(new THREE.ConeGeometry(3.4, 15, 14), accent); tail.rotation.z = Math.PI / 2; tail.position.set(-14, -1, 0); root.add(tail);
      for (const x of [-7, 6]) cylinder(dark, [x, -12, 0], [2.5, 12, 2.5]);
      for (const x of [13.4, 15.8, 18.2]) cone(highlight, [x, 9.2, 0], [.8, 2.2, .8]);
      root.traverse((node) => { if (node.isMesh && !focusMeshes.includes(node)) { node.userData.focusData = root.userData.focusData; focusMeshes.push(node); } });
    }
    root.userData.spinSpeed = mode === 'wildlife' || mode === 'prehistoric' ? root.userData.spinSpeed * .32 : root.userData.spinSpeed;
    return root;
  }
  themeModes.forEach((mode) => {
    const parent = new THREE.Group();
    parent.visible = false;
    scene.add(parent);
    const roots = new Map();
    const meshes = [];
    productWorlds.forEach((body, index) => roots.set(body.key, buildThemedWorld(mode, body, index, parent, meshes)));
    themedWorlds.set(mode, { parent, roots, meshes });
    themedRootByMode.set(mode, roots);
  });

  const labelColors = {
    tools: 0x76dcff, eurorack: 0xffb17a, fx: 0xff83be, vst: 0xc0a5ff,
    max: 0x78f2d2, macos: 0x9bcaff, neutron: 0xff8ee1, satellite: 0xbad9ff,
  };
  const worldDockButtons = Array.from(document.querySelectorAll('[data-world-target]'));
  function setWorldShortcutFocus(key) {
    worldDockButtons.forEach((button) => button.classList.toggle('is-focused', button.dataset.worldTarget === key));
  }
  function addWorldLabel({ text, focusData, root, key, color, cosmicOnly = false, solarOnly = false, productOnly = false, lift = 1 }) {
    if (!worldLabelLayer) return;
    const element = document.createElement('button');
    element.type = 'button';
    element.className = 'world-label';
    element.textContent = text;
    element.setAttribute('aria-label', `Focus ${text}`);
    element.style.setProperty('--world-color', formatColor(color));
    element.addEventListener('click', (event) => {
      event.stopPropagation();
      if (solarOnly) setWorldShortcutFocus(key);
      focusObject(focusData);
    });
    worldLabelLayer.append(element);
    labelEntries.push({ element, focusData, root, key, cosmicOnly, solarOnly, productOnly, lift });
  }
  productWorlds.forEach((body) => {
    const focusData = body.object.userData.focusData;
    addWorldLabel({
      text: productNames[body.key] || body.key.toUpperCase(),
      focusData,
      root: body.object,
      key: body.key,
      color: labelColors[body.key] || 0x90dfff,
      productOnly: true,
      lift: body.radius,
    });
  });
  addWorldLabel({ text: 'STATION', focusData: station.userData.focusData, root: station, key: 'station', color: 0x92d9ff, cosmicOnly: true, lift: 7 });
  addWorldLabel({ text: 'BLACK HOLE', focusData: blackHole.group.userData.focusData, root: blackHole.group, key: 'blackhole', color: 0xffaa76, cosmicOnly: true, lift: 25 });
  ships.forEach((ship) => addWorldLabel({ text: ship.name.toUpperCase(), focusData: ship.data, root: ship.group, key: ship.name, color: 0x9bcfff, cosmicOnly: true, lift: 3 }));
  galaxyFocusEntries.forEach((entry) => addWorldLabel(entry));
  nebulaFocusEntries.forEach((entry) => addWorldLabel({ ...entry, cosmicOnly: true, lift: entry.root.scale.x * .2 }));
  solarFocusEntries.forEach((entry) => addWorldLabel(entry));

  const baseBodyMeshes = bodyMeshes.slice();
  const spaceBackdrop = [stars, midStarsLayer, dust, ...distantGalaxies, nebula];
  const spaceObjects = [...productWorlds.map((body) => body.object), moonOrbit, belt, station, blackHole.group, ...ships.map((ship) => ship.group)];
  const miniMapFrame = document.querySelector('#miniMapFrame');
  const miniMapPlayerMarker = document.querySelector('#miniMapPlayerMarker');
  const miniMapScene = new THREE.Scene();
  miniMapScene.background = new THREE.Color(0x030914);
  const miniMapCamera = new THREE.OrthographicCamera(-165, 165, 165, -165, .1, 900);
  miniMapCamera.position.set(0, 195, 265);
  miniMapCamera.lookAt(0, 0, 0);
  const miniMapGrid = new THREE.Group();
  const miniMapGridMaterial = new THREE.LineBasicMaterial({ color: 0x7ca4bd, transparent: true, opacity: .14, depthWrite: false });
  const miniMapGridRadius = 153;
  const miniMapLongitudeCount = 12;
  const miniMapLatitudeCount = 12;
  for (let longitude = 0; longitude < miniMapLongitudeCount; longitude += 1) {
    const angle = (longitude / miniMapLongitudeCount) * TAU;
    const points = [];
    for (let step = 0; step <= 64; step += 1) {
      const latitude = -Math.PI / 2 + (step / 64) * Math.PI;
      const ringRadius = Math.cos(latitude) * miniMapGridRadius;
      points.push(new THREE.Vector3(Math.sin(angle) * ringRadius, Math.sin(latitude) * miniMapGridRadius, Math.cos(angle) * ringRadius));
    }
    miniMapGrid.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(points), miniMapGridMaterial));
  }
  for (let latitudeIndex = 0; latitudeIndex < miniMapLatitudeCount; latitudeIndex += 1) {
    const latitude = -Math.PI / 2 + ((latitudeIndex + 1) / (miniMapLatitudeCount + 1)) * Math.PI;
    const ringRadius = Math.cos(latitude) * miniMapGridRadius;
    const height = Math.sin(latitude) * miniMapGridRadius;
    const points = [];
    for (let step = 0; step < 96; step += 1) {
      const angle = (step / 96) * TAU;
      points.push(new THREE.Vector3(Math.cos(angle) * ringRadius, height, Math.sin(angle) * ringRadius));
    }
    miniMapGrid.add(new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(points), miniMapGridMaterial));
  }
  miniMapScene.add(miniMapGrid);
  const miniMapStars = [];
  for (let i = 0; i < 300; i += 1) {
    const x = (Math.sin(i * 127.1) * 43758.5453 % 1) * 300;
    const y = (Math.sin(i * 311.7 + 17) * 23421.631 % 1) * 260;
    const z = (Math.sin(i * 74.7 + 43) * 11369.123 % 1) * 300;
    miniMapStars.push(x, y, z);
  }
  const miniMapStarGeometry = new THREE.BufferGeometry();
  miniMapStarGeometry.setAttribute('position', new THREE.Float32BufferAttribute(miniMapStars, 3));
  miniMapScene.add(new THREE.Points(miniMapStarGeometry, new THREE.PointsMaterial({ color: 0x7e9db5, size: 1.3, transparent: true, opacity: .62, sizeAttenuation: false })));
  const miniMapProductRoot = new THREE.Group();
  const miniMapSolarRoot = new THREE.Group();
  miniMapScene.add(miniMapProductRoot, miniMapSolarRoot);
  const miniMapProductMarkers = productWorlds.map((body, index) => {
    const colors = [0x76dcff, 0xffb17a, 0xff83be, 0xc0a5ff, 0x78f2d2, 0x9bcaff, 0xff8ee1, 0xbad9ff];
    const marker = new THREE.Mesh(
      new THREE.SphereGeometry(Math.max(2.1, Math.sqrt(body.radius) * .55), 16, 12),
      new THREE.MeshBasicMaterial({ color: colors[index % colors.length] }),
    );
    miniMapProductRoot.add(marker);
    return { body, marker };
  });
  const miniMapSolarMarkers = new Map();
  const miniMapSolarSun = new THREE.Mesh(new THREE.SphereGeometry(4.8, 18, 14), new THREE.MeshBasicMaterial({ color: 0xffbd63 }));
  miniMapSolarRoot.add(miniMapSolarSun);
  const miniMapOrbitMaterial = new THREE.MeshBasicMaterial({ color: 0x95b7c8, transparent: true, opacity: .22, side: THREE.DoubleSide, depthWrite: false });
  for (const body of solarBodies) {
    const orbit = new THREE.Mesh(new THREE.RingGeometry(body.orbit * .024 - .24, body.orbit * .024 + .24, 112), miniMapOrbitMaterial);
    orbit.rotation.x = Math.PI / 2;
    miniMapSolarRoot.add(orbit);
    const marker = new THREE.Mesh(
      new THREE.SphereGeometry(Math.max(1.5, Math.sqrt(body.radius) * .72), 16, 12),
      new THREE.MeshBasicMaterial({ color: body.color }),
    );
    miniMapSolarRoot.add(marker);
    miniMapSolarMarkers.set(body.key, { body, marker });
  }
  const miniMapCameraMarker = new THREE.Vector3();
  const miniMapMarkerProjection = new THREE.Vector3();
  const miniMapScratch = new THREE.Vector3();
  function renderMiniMap() {
    if (!miniMapFrame) return;
    const rect = miniMapFrame.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const aspect = rect.width / rect.height;
    const height = 330;
    miniMapCamera.left = -(height * aspect) / 2;
    miniMapCamera.right = (height * aspect) / 2;
    miniMapCamera.top = height / 2;
    miniMapCamera.bottom = -height / 2;
    miniMapCamera.updateProjectionMatrix();
    miniMapCamera.updateMatrixWorld();
    const scale = worldMode === 'solar' ? .024 : .11;
    for (const { body, marker } of miniMapProductMarkers) {
      marker.position.copy(body.object.getWorldPosition(miniMapScratch).sub(sceneAnchor).multiplyScalar(.11));
    }
    miniMapProductRoot.visible = worldMode !== 'solar';
    miniMapSolarRoot.visible = worldMode === 'solar';
    for (const { body, marker } of miniMapSolarMarkers.values()) {
      marker.position.copy(body.object.getWorldPosition(miniMapScratch).sub(sceneAnchor).multiplyScalar(.024));
    }
    miniMapCameraMarker.copy(camera.position).sub(sceneAnchor).multiplyScalar(scale).clampLength(0, 151);
    const markerNdc = miniMapMarkerProjection.copy(miniMapCameraMarker).project(miniMapCamera);
    if (miniMapPlayerMarker) {
      miniMapPlayerMarker.style.left = `${((markerNdc.x * .5 + .5) * rect.width).toFixed(1)}px`;
      miniMapPlayerMarker.style.top = `${((-.5 * markerNdc.y + .5) * rect.height).toFixed(1)}px`;
    }
    renderer.setRenderTarget(null);
    renderer.setViewport(rect.left, window.innerHeight - rect.bottom, rect.width, rect.height);
    renderer.setScissor(rect.left, window.innerHeight - rect.bottom, rect.width, rect.height);
    renderer.setScissorTest(true);
    renderer.clear(true, true, true);
    renderer.render(miniMapScene, miniMapCamera);
    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, window.innerWidth, window.innerHeight);
  }
  let worldMode = 'galaxy';
  let audioContext;
  let audioMaster;
  let backgroundBus;
  let giftSourceGain;
  let generativeSourceGain;
  let generativeTrackController;
  let ambientNodes = [];
  let ambientAudioGraph;
  let ambientScopeSource;
  let ambientScopeMonitorConnected = false;
  let audioEnabled = false;
  let liveCodingMuted = true;
  let audioResumeGestureAt = Number.NEGATIVE_INFINITY;
  let backgroundSource = 'generative';
  let selectedGenerativeTrackId = generativeTracks[0]?.id || '';
  let selectedEquationId = (() => { try { return localStorage.getItem('goho-live-equation') || ''; } catch { return ''; } })();
  if (selectedEquationId && !generativeEquations.some((equation) => equation.id === selectedEquationId)) selectedEquationId = '';
  let activeEquationTable = null;
  const customSampleSources = new Map();
  let usbAudioPriority = Boolean(window.gohoAudioPriorityState?.usbSelected);
  window.gohoAmbientMuted = true;
  const soundButton = document.querySelector('#sceneSoundToggle');
  const liveCodingAudioToggle = document.querySelector('#liveCodingAudioToggle');
  const soundVolumeSlider = document.querySelector('#sceneSoundVolume');
  const soundVolumeValue = document.querySelector('#sceneSoundVolumeValue');
  const giftPanelToggle = document.querySelector('#giftPanelToggle');
  const liveCodingPanelToggle = document.querySelector('#liveCodingPanelToggle');
  const giftClearCables = document.querySelector('#giftClearCables');
  const backgroundGiftButton = document.querySelector('#backgroundGiftButton');
  const backgroundGenerativeButton = document.querySelector('#backgroundGenerativeButton');
  const backgroundTrackSelect = document.querySelector('#backgroundTrackSelect');
  const equationPicker = document.querySelector('#equationPicker');
  const equationPresetSelect = document.querySelector('#equationPresetSelect');
  const equationDescription = document.querySelector('#equationDescription');
  const backgroundTrackPicker = document.querySelector('#backgroundTrackPicker');
  const backgroundSourceStatus = document.querySelector('#backgroundSourceStatus');
  const giftModuleSurface = document.querySelector('#giftModuleSurface');
  const giftKnobLayer = document.querySelector('#giftKnobLayer');
  const giftPortLayer = document.querySelector('#giftPortLayer');
  const giftCableLayer = document.querySelector('#giftCableLayer');
  const giftParamReadout = document.querySelector('#giftParamReadout');
  const generativeCodeSurface = document.querySelector('#generativeCodeSurface');
  const generativeCodeView = document.querySelector('#generativeCodeView');
  const generativeCodeEditor = document.querySelector('#generativeCodeEditor');
  const generativeLineEditor = document.querySelector('#generativeLineEditor');
  const generativeLineNumbers = document.querySelector('#generativeLineNumbers');
  const generativeLineMarker = document.querySelector('#generativeLineMarker');
  const generativeCodeEdit = document.querySelector('#generativeCodeEdit');
  const generativeCodeApply = document.querySelector('#generativeCodeApply');
  const generativeCodeCancel = document.querySelector('#generativeCodeCancel');
  const generativeCodeStop = document.querySelector('#generativeCodeStop');
  const generativeCodePlay = document.querySelector('#generativeCodePlay');
  const generativeCodeTrackLabel = document.querySelector('#generativeCodeTrackLabel');
  const generativeCodeTransportState = document.querySelector('#generativeCodeTransportState');
  const generativeCodeMeta = document.querySelector('#generativeCodeMeta');
  const generativeCodeHint = document.querySelector('#generativeCodeHint');
  let generativeCodeEditMode = false;
  let generativeCodeLineSpans = [];
  let generativeCodeActiveLine = -1;
  let generativeCodeError = '';
  let generativeCodeTrackId = '';
  let generativeCodeRenderedSource = '';
  const appliedScoreSources = new Map();
  const generativeTrackSettings = new Map();
  const appliedGenerativeScores = new Map();
  let scoreCompileToken = 0;
  let generativeCodeEditTrackId = '';
  if (soundVolumeSlider) {
    soundVolumeSlider.value = '30';
    if (soundVolumeValue) soundVolumeValue.textContent = '30';
  }
  let soundLevel = Number(soundVolumeSlider?.value ?? 50) / 100;
  const ambientGainBoost = 8;
  const giftParameters = [
    { key: 'freq', label: 'FREQ', x: 206.5, y: 220.5, diameter: 91, initial: .5 },
    { key: 'tone', label: 'TONE', x: 295.5, y: 416, diameter: 124, initial: .5 },
    { key: 'env', label: 'ENV', x: 536, y: 470, diameter: 104, initial: .24 },
    { key: 'pos', label: 'POS', x: 362.5, y: 652.5, diameter: 112, initial: .5 },
    { key: 'size', label: 'SIZE', x: 596, y: 705.5, diameter: 105, initial: .43 },
    { key: 'density', label: 'DENS', x: 540.5, y: 941, diameter: 166, initial: .82 },
    { key: 't1', label: 'T1', x: 704, y: 379.5, diameter: 69, initial: .58, small: true },
    { key: 'wetDry', label: 'W/D', x: 769.5, y: 597.5, diameter: 70, initial: .4, small: true },
    { key: 'width', label: 'WIDTH', x: 200, y: 696.5, diameter: 69, initial: .55, small: true },
    { key: 't2', label: 'T2', x: 882, y: 782.5, diameter: 65, initial: .55, small: true },
    { key: 'feedback', label: 'FB', x: 882.5, y: 930.5, diameter: 67, initial: .18, small: true },
    { key: 'reverb', label: 'REVB', x: 882, y: 1080, diameter: 69, initial: .28, small: true },
    { key: 'drift', label: 'DRIFT', x: 277.5, y: 1030, diameter: 70, initial: .27, small: true },
  ];
  const giftParameterValues = new Map(giftParameters.map((parameter) => [parameter.key, parameter.initial]));
  const giftKnobButtons = new Map();
  const giftCables = [];
  let giftCableDraft;
  const giftPorts = [
    { id: 'in-l', direction: 'input', label: 'IN L', x: 205, y: 1247 },
    { id: 'in-r', direction: 'input', label: 'IN R', x: 338, y: 1247 },
    { id: 'out-l', direction: 'output', label: 'OUT L', x: 751, y: 1247 },
    { id: 'out-r', direction: 'output', label: 'OUT R', x: 884, y: 1247 },
  ];
  const giftPortButtons = new Map();
  const giftCableColors = ['#60d9d3', '#e2b864', '#a995ff', '#ef8baf'];
  const giftSvgNamespace = 'http://www.w3.org/2000/svg';
  const selectedGenerativeTrack = () => generativeTracks.find((track) => track.id === selectedGenerativeTrackId) || generativeTracks[0];

  function settingsForTrack(track) {
    if (!track) return { bpm: 120, transpose: 0 };
    if (generativeTrackSettings.has(track.id)) return generativeTrackSettings.get(track.id);
    try {
      const saved = JSON.parse(localStorage.getItem(`goho-generative-settings-${track.id}`) || 'null');
      if (typeof saved?.scoreSource === 'string') appliedScoreSources.set(track.id, saved.scoreSource);
      if (saved && Number.isFinite(saved.bpm) && saved.bpm >= 40 && saved.bpm <= 220
        && Number.isInteger(saved.transpose) && saved.transpose >= -24 && saved.transpose <= 24) {
        if (typeof saved.sampleSource === 'string') {
          const compiled = compileGenerativeSampleSource(saved.sampleSource);
          customSampleSources.set(track.id, saved.sampleSource);
          track.__gohoSampleTable = buildTrackSampleTable(compiled);
          track.__gohoVisualSampleSource = saved.sampleSource;
        }
        generativeTrackSettings.set(track.id, saved);
        return saved;
      }
    } catch { /* Invalid settings fall back to the source defaults. */ }
    const defaults = { bpm: track.bpm, transpose: 0 };
    generativeTrackSettings.set(track.id, defaults);
    return defaults;
  }

  function trackSource(track, settings = settingsForTrack(track)) {
    if (!track) return '';
    const appliedSource = appliedScoreSources.get(track.id);
    if (appliedSource) return appliedSource;
    const arrangement = String(track.arrange.toString())
      .replace(/^arrange\s*\(/, 'function arrange(');
    const visual = track.visual;
    const savedSample = customSampleSources.get(track.id);
    const selectedEquation = track.xyAudio !== false
      ? generativeEquations.find((equation) => equation.id === selectedEquationId)
      : null;
    let visualFunction;
    if (selectedEquation?.sample) {
      visualFunction = [
        'function sample(angle, motion, beat, strand = 0) {',
        `  const point = (${selectedEquation.sample.toString()})(angle + strand * 0.017, motion, beat);`,
        '  return { x: point.x, y: point.y, z: point.z || 0 };',
        '}',
      ].join('\n');
    } else if (selectedEquation && activeEquationTable?.id === selectedEquation.id) {
      const points = JSON.stringify(Array.from(activeEquationTable.table));
      visualFunction = [
        `const equationPoints = new Float32Array(${points});`,
        'function sample(angle, motion, beat, strand = 0) {',
        '  const phase = ((angle / (2 * Math.PI)) % 1 + 1) % 1;',
        '  const index = Math.floor(phase * (equationPoints.length / 3)) * 3;',
        '  return { x: equationPoints[index], y: equationPoints[index + 1], z: equationPoints[index + 2] };',
        '}',
      ].join('\n');
    } else {
      visualFunction = savedSample || (typeof visual?.sample === 'function'
        ? visual.sample.toString().replace(/^sample\s*\(/, 'function sample(')
        : 'function sample(angle, motion, beat, strand = 0) { return { x: Math.sin(angle), y: Math.sin(angle), z: 0 }; }');
    }
    return [
      `// GOHO LIVE SCORE · ${track.title}`,
      `const bpm = ${settings.bpm};`,
      `const transpose = ${settings.transpose}; // semitones`,
      `const bars = ${track.bars};`,
      `const seed = ${track.seed};`,
      `const level = ${track.level ?? 1};`,
      `const room = ${track.room ?? 0.01};`,
      `const echo = ${track.echo ?? 0};`,
      `const swing = ${track.swing ?? 0};`,
      `const xyEnabled = ${track.xyAudio !== false};`,
      `// XY AUDIO · ${selectedEquation?.label || visual?.name || 'LISSAJOUS'}`,
      `// ${selectedEquation?.source || visual?.formula || 'The score is synthesized into the stereo PCM signal.'}`,
      '// The oscilloscope reads final PCM directly: X = left(t), Y = right(t).',
      visualFunction,
      'function encodeStereoFrame(angle, motion, beat) {',
      '  const point = sample(angle, motion, beat, 0);',
      '  return { left: point.x, right: point.y, depth: point.z || 0 };',
      '}',
      arrangement,
    ].join('\n');
  }

  async function saveTrackSource(track, source) {
    if (!track) return false;
    const token = ++scoreCompileToken;
    generativeCodeHint.textContent = 'CHECKING SCORE…';
    try {
      const compiled = await compileScore(source);
      if (token !== scoreCompileToken || generativeCodeEditTrackId !== track.id || selectedGenerativeTrackId !== track.id) return false;
      const next = { ...compiled, source };
      if (generativeTrackController) generativeTrackController.setParameters({
        ...compiled,
        xyEnabled: compiled.xyEnabled,
        sampleTable: compiled.sampleTable || null,
        equationTable: null,
      });
      if (compiled.xyEnabled && selectedEquationId) {
        selectedEquationId = '';
        activeEquationTable = null;
        if (equationPresetSelect) equationPresetSelect.value = '';
      }
      appliedGenerativeScores.set(track.id, next);
      appliedScoreSources.set(track.id, source);
      generativeTrackSettings.set(track.id, { bpm: compiled.bpm, transpose: compiled.transpose });
      try { localStorage.setItem(`goho-generative-settings-${track.id}`, JSON.stringify({ bpm: compiled.bpm, transpose: compiled.transpose, scoreSource: source })); } catch { /* The score remains active for this session. */ }
      generativeCodeError = '';
      return true;
    } catch (error) {
      if (token === scoreCompileToken) generativeCodeError = `SCORE NOT APPLIED · ${error?.message || error}`;
      return false;
    }
  }

  async function loadTrackSourceInfo(track) {
    if (!track || track.__gohoSourceInfo) return track?.__gohoSourceInfo;
    try {
      track.__gohoSourceInfo = await getTrackSourceInfo(track);
      track.__gohoSourceInfo = { ...track.__gohoSourceInfo, source: track.arrange.toString() };
      if (track.id === selectedGenerativeTrackId && backgroundSource === 'generative') renderGenerativeCode(track);
    } catch (error) {
      generativeCodeError = `SOURCE MAP UNAVAILABLE · ${error?.message || error}`;
    }
    return track.__gohoSourceInfo;
  }

  function renderGenerativeCode(track = selectedGenerativeTrack()) {
    if (!track || !generativeCodeView || !generativeCodeEditor) return;
    const source = trackSource(track);
    const lines = source.split('\n');
    if (generativeCodeTrackId === track.id && generativeCodeRenderedSource === source) return;
    if (generativeCodeTrackId !== track.id) {
      generativeCodeEditMode = false;
      if (generativeLineEditor) generativeLineEditor.hidden = true;
      if (generativeCodeEditor) generativeCodeEditor.hidden = true;
      if (generativeCodeView) generativeCodeView.hidden = false;
      if (generativeCodeEdit) {
        generativeCodeEdit.textContent = 'EDIT CODE';
        generativeCodeEdit.setAttribute('aria-pressed', 'false');
      }
      if (generativeCodeApply) generativeCodeApply.hidden = true;
      if (generativeCodeCancel) generativeCodeCancel.hidden = true;
      generativeCodeTrackId = track.id;
    }
    generativeCodeRenderedSource = source;
    generativeCodeLineSpans = [];
    generativeCodeView.replaceChildren();
    lines.forEach((line, index) => {
      const span = document.createElement('span');
      span.className = 'generative-code-line';
      span.dataset.line = String(index);
      span.dataset.sourceLine = line;
      span.textContent = `${String(index + 1).padStart(3, ' ')}  ${line || ' '}`;
      generativeCodeView.append(span);
      generativeCodeLineSpans.push(span);
    });
    if (!generativeCodeEditMode) generativeCodeEditor.value = source;
    generativeCodeEditor.readOnly = !generativeCodeEditMode;
    if (generativeCodeTrackLabel) generativeCodeTrackLabel.textContent = track.title.toUpperCase();
    const settings = settingsForTrack(track);
    if (generativeCodeMeta) generativeCodeMeta.textContent = `${track.key} · ${track.genre} · ${settings.bpm} BPM · ${settings.transpose >= 0 ? '+' : ''}${settings.transpose} ST · ${track.edition || 'LIVE CODING'}`;
    if (!generativeCodeEditMode) generativeCodeError = '';
    void loadTrackSourceInfo(track);
    generativeCodeHint.textContent = generativeCodeError || (generativeCodeEditMode
      ? 'EDIT MODE · EDIT THE SCORE, SCROLL FREELY, THEN APPLY'
      : 'STEREO PCM → XY · LEFT → X / RIGHT → Y · EDIT PAUSES SCROLL');
    generativeCodeActiveLine = -1;
  }

  function updateEditorDecorations() {
    if (!generativeCodeEditor || !generativeLineNumbers || !generativeLineMarker) return;
    const count = generativeCodeEditor.value.split('\n').length;
    generativeLineNumbers.textContent = Array.from({ length: count }, (_, index) => String(index + 1)).join('\n');
    generativeLineNumbers.style.transform = `translateY(${-generativeCodeEditor.scrollTop}px)`;
    generativeLineMarker.style.transform = `translateY(${Math.max(0, generativeCodeActiveLine) * 11 - generativeCodeEditor.scrollTop}px)`;
    generativeLineMarker.hidden = generativeCodeActiveLine < 0;
  }

  function updateGenerativeCodeProgress(track, progress) {
    if (!track || !generativeCodeSurface || generativeCodeSurface.hidden) return;
    const state = progress?.status === 'playing' ? 'PLAYING' : progress?.status === 'paused' ? 'PAUSED' : 'STOPPED';
    if (generativeCodeTransportState) generativeCodeTransportState.textContent = state;
    if (generativeCodePlay) {
      generativeCodePlay.textContent = state === 'PLAYING' ? 'PAUSE' : 'PLAY';
      generativeCodePlay.setAttribute('aria-label', state === 'PLAYING' ? 'Pause generated music' : 'Play generated music');
    }
    if (generativeCodeStop) generativeCodeStop.disabled = state === 'STOPPED';
    if (generativeCodeMeta && progress) {
      const settings = settingsForTrack(track);
      generativeCodeMeta.textContent = `${track.key} · BAR ${progress.bar + 1}/${track.bars} · STEP ${Math.floor(progress.step) + 1}/16 · ${settings.bpm} BPM · ${settings.transpose >= 0 ? '+' : ''}${settings.transpose} ST · ${track.edition || 'LIVE CODING'}`;
    }
    if (!generativeCodeLineSpans.length || !progress) return;
    let line = -1;
    if ((progress.status === 'playing' || progress.status === 'paused') && progress.scoreLine && Number.isInteger(progress.codeLine)) {
      line = progress.codeLine;
    }
    if ((progress.status === 'playing' || progress.status === 'paused') && Number.isInteger(progress.codeLine) && Number.isInteger(track.__gohoSourceInfo?.firstLine)) {
      const arrangeStart = trackSource(track).split('\n').findIndex((sourceLine) => sourceLine.startsWith('function arrange('));
      const sourceIndex = arrangeStart + progress.codeLine - track.__gohoSourceInfo.firstLine;
      if (!progress.scoreLine && arrangeStart >= 0 && sourceIndex >= 0 && sourceIndex < generativeCodeLineSpans.length) line = sourceIndex;
    }
    if (generativeCodeEditMode) {
      generativeCodeActiveLine = line;
      updateEditorDecorations();
      return;
    }
    if (line === generativeCodeActiveLine) return;
    generativeCodeActiveLine = line;
    generativeCodeLineSpans.forEach((span, index) => span.classList.toggle('is-active', index === line));
    if (line >= 0) {
      const view = generativeCodeView;
      const item = generativeCodeLineSpans[line];
      if (item && (item.offsetTop < view.scrollTop || item.offsetTop + item.offsetHeight > view.scrollTop + view.clientHeight)) {
        view.scrollTop = Math.max(0, item.offsetTop - view.clientHeight / 2);
      }
    }
  }


  function updateGenerativeTransportUi() {
    const track = selectedGenerativeTrack();
    const progress = generativeTrackController?.getState?.() || { status: 'stopped', bar: 0, step: 0 };
    updateGenerativeCodeProgress(track, progress);
  }

  soundVolumeSlider?.style.setProperty('--sound-level', `${soundLevel * 100}%`);

  if (backgroundTrackSelect) {
    generativeTracks.forEach((track) => {
      const option = document.createElement('option');
      option.value = track.id;
      option.textContent = `${track.edition === 'ORIGINAL STEREO' ? 'ORIGINAL · ' : 'XY PCM · '}${track.title} · ${track.genre} · ${track.bpm} BPM`;
      backgroundTrackSelect.append(option);
    });
    backgroundTrackSelect.value = selectedGenerativeTrackId;
  }

  if (equationPresetSelect) {
    const none = document.createElement('option');
    none.value = '';
    none.textContent = 'TRACK XY FORMULA';
    equationPresetSelect.append(none);
    const families = new Map();
    for (const equation of generativeEquations) {
      let group = families.get(equation.family);
      if (!group) { group = document.createElement('optgroup'); group.label = equation.family; families.set(equation.family, group); equationPresetSelect.append(group); }
      const option = document.createElement('option');
      option.value = equation.id;
      option.textContent = equation.label;
      group.append(option);
    }
    if (generativeEquations.some((equation) => equation.id === selectedEquationId)) equationPresetSelect.value = selectedEquationId;
  }

  function updateBackgroundSourceUi() {
    const generative = backgroundSource === 'generative';
    giftPanelToggle?.classList.toggle('is-active', !generative);
    liveCodingPanelToggle?.classList.toggle('is-active', generative);
    giftPanelToggle?.setAttribute('aria-pressed', String(!generative));
    liveCodingPanelToggle?.setAttribute('aria-pressed', String(generative));
    backgroundGiftButton?.classList.toggle('is-active', !generative);
    backgroundGenerativeButton?.classList.toggle('is-active', generative);
    backgroundGiftButton?.setAttribute('aria-pressed', String(!generative));
    backgroundGenerativeButton?.setAttribute('aria-pressed', String(generative));
    if (backgroundTrackPicker) backgroundTrackPicker.hidden = false;
    if (equationPicker) equationPicker.hidden = selectedGenerativeTrack()?.xyAudio === false;
    if (equationDescription) equationDescription.hidden = !selectedEquationId || selectedGenerativeTrack()?.xyAudio === false;
    const track = selectedGenerativeTrack();
    if (generative) renderGenerativeCode(track);
    if (backgroundSourceStatus) {
      const state = audioEnabled && !usbAudioPriority ? 'ACTIVE' : 'SELECTED';
      backgroundSourceStatus.textContent = generative && track
        ? `${state} SOURCE · ${track.title}`
        : `${state} SOURCE · GIFT`;
    }
    updateGenerativeTransportUi();
  }
  updateBackgroundSourceUi();

  function giftParameterText(parameter, value) {
    const modeCutoff = ambientAudioGraph?.modeCutoff || 390;
    if (parameter.key === 'freq') return `${Math.round(modeCutoff * Math.pow(18, value - .5))} HZ`;
    if (parameter.key === 'tone') return `${(55 * Math.pow(2, (value - .5) * 2.4)).toFixed(1)} HZ`;
    if (parameter.key === 't1') return `${(.055 * Math.pow(2, (value - .58) * 3.6)).toFixed(2)} HZ`;
    if (parameter.key === 't2') return `${(.013 * Math.pow(2, (value - .55) * 3.6)).toFixed(3)} HZ`;
    if (parameter.key === 'size') return `${(.08 + value * .48).toFixed(2)} S`;
    if (parameter.key === 'pos') return value < .49 ? `${Math.round((.5 - value) * 200)}% L` : `${Math.round((value - .5) * 200)}% R`;
    if (parameter.key === 'density') return `${1 + Math.round(value * 4)} VOICES`;
    if (parameter.key === 'width') return `${Math.round(value * 36)} CENT`;
    if (parameter.key === 'feedback') return `${Math.round((.04 + value * .6) * 100)}%`;
    if (parameter.key === 'reverb' || parameter.key === 'wetDry' || parameter.key === 'env' || parameter.key === 'drift') return `${Math.round(value * 100)}%`;
    return String(Math.round(value * 100));
  }

  function updateGiftKnobUi(parameter, value, knob) {
    const angle = -135 + value * 270;
    knob.style.setProperty('--knob-angle', `${angle}deg`);
    knob.setAttribute('aria-valuenow', String(Math.round(value * 100)));
    knob.setAttribute('aria-valuetext', giftParameterText(parameter, value));
    knob.title = `${parameter.label} · ${giftParameterText(parameter, value)}`;
    if (giftParamReadout) giftParamReadout.textContent = `${parameter.label}  ${giftParameterText(parameter, value)}`;
  }

  function setGiftParameter(parameter, value, knob) {
    const normalized = Math.max(0, Math.min(1, value));
    giftParameterValues.set(parameter.key, normalized);
    updateGiftKnobUi(parameter, normalized, knob);
    applyAmbientPatchParameters();
  }

  if (giftKnobLayer) {
    for (const parameter of giftParameters) {
      const knob = document.createElement('button');
      knob.type = 'button';
      knob.className = `gift-knob${parameter.small ? ' is-small' : ''}`;
      knob.setAttribute('role', 'slider');
      knob.setAttribute('aria-label', parameter.label);
      knob.setAttribute('aria-valuemin', '0');
      knob.setAttribute('aria-valuemax', '100');
      knob.style.left = `${(parameter.x / 1086) * 100}%`;
      knob.style.top = `${(parameter.y / 1448) * 100}%`;
      knob.style.width = `${(parameter.diameter * .82 / 1086) * 100}%`;
      knob.style.height = `${(parameter.diameter * .82 / 1448) * 100}%`;
      knob.addEventListener('pointerdown', (event) => {
        if (event.pointerType === 'mouse' && event.button !== 0) return;
        event.preventDefault();
        knob.setPointerCapture(event.pointerId);
        knob.dataset.dragPointer = String(event.pointerId);
        knob.dataset.dragY = String(event.clientY);
        knob.dataset.dragValue = String(giftParameterValues.get(parameter.key));
      });
      knob.addEventListener('pointermove', (event) => {
        if (knob.dataset.dragPointer !== String(event.pointerId)) return;
        const precision = event.shiftKey ? 520 : 150;
        const delta = (Number(knob.dataset.dragY) - event.clientY) / precision;
        setGiftParameter(parameter, Number(knob.dataset.dragValue) + delta, knob);
      });
      const endKnobDrag = (event) => {
        if (knob.dataset.dragPointer !== String(event.pointerId)) return;
        delete knob.dataset.dragPointer;
        if (knob.hasPointerCapture(event.pointerId)) knob.releasePointerCapture(event.pointerId);
      };
      knob.addEventListener('pointerup', endKnobDrag);
      knob.addEventListener('pointercancel', endKnobDrag);
      knob.addEventListener('dblclick', () => setGiftParameter(parameter, parameter.initial, knob));
      knob.addEventListener('keydown', (event) => {
        const steps = event.shiftKey ? .01 : .04;
        if (event.key === 'ArrowUp' || event.key === 'ArrowRight') setGiftParameter(parameter, giftParameterValues.get(parameter.key) + steps, knob);
        else if (event.key === 'ArrowDown' || event.key === 'ArrowLeft') setGiftParameter(parameter, giftParameterValues.get(parameter.key) - steps, knob);
        else if (event.key === 'Home') setGiftParameter(parameter, 0, knob);
        else if (event.key === 'End') setGiftParameter(parameter, 1, knob);
        else return;
        event.preventDefault();
      });
      giftKnobLayer.append(knob);
      giftKnobButtons.set(parameter.key, knob);
      updateGiftKnobUi(parameter, parameter.initial, knob);
    }
  }

  function giftCablePath(from, to) {
    const lift = Math.min(270, Math.max(76, Math.abs(to.x - from.x) * .26));
    return `M ${from.x} ${from.y} C ${from.x} ${from.y - lift}, ${to.x} ${to.y - lift}, ${to.x} ${to.y}`;
  }

  function drawGiftCables(draft) {
    if (!giftCableLayer) return;
    giftCableLayer.replaceChildren();
    const entries = draft ? [...giftCables, draft] : giftCables;
    entries.forEach((cable, index) => {
      const path = giftCablePath(cable.from, cable.to);
      const shadow = document.createElementNS(giftSvgNamespace, 'path');
      shadow.setAttribute('d', path);
      shadow.setAttribute('class', 'gift-cable-shadow');
      giftCableLayer.append(shadow);
      const visible = document.createElementNS(giftSvgNamespace, 'path');
      visible.setAttribute('d', path);
      visible.setAttribute('class', 'gift-cable');
      visible.style.stroke = giftCableColors[index % giftCableColors.length];
      if (!draft || index < giftCables.length) {
        visible.addEventListener('click', () => {
          giftCables.splice(index, 1);
          drawGiftCables();
        });
      }
      giftCableLayer.append(visible);
    });
  }

  for (const port of giftPorts) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'gift-port';
    button.dataset.giftPort = port.id;
    button.dataset.giftDirection = port.direction;
    button.setAttribute('aria-label', `${port.label} patch port`);
    button.title = port.direction === 'output' ? `${port.label} · drag to an input` : `${port.label} · visual patch only`;
    button.style.left = `${(port.x / 1086) * 100}%`;
    button.style.top = `${(port.y / 1448) * 100}%`;
    button.style.width = `${(58 / 1086) * 100}%`;
    button.style.height = `${(58 / 1448) * 100}%`;
    giftPortLayer?.append(button);
    giftPortButtons.set(port.id, button);
  }

  function giftPointerPosition(event) {
    const rect = giftModuleSurface.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * 1086,
      y: ((event.clientY - rect.top) / rect.height) * 1448,
    };
  }
  giftModuleSurface?.addEventListener('pointerdown', (event) => {
    const portButton = event.target.closest?.('.gift-port');
    if (!portButton || portButton.dataset.giftDirection !== 'output') return;
    const port = giftPorts.find((candidate) => candidate.id === portButton.dataset.giftPort);
    if (!port) return;
    event.preventDefault();
    giftCableDraft = { from: { x: port.x, y: port.y }, to: giftPointerPosition(event) };
    portButton.classList.add('is-armed');
    giftModuleSurface.setPointerCapture(event.pointerId);
    drawGiftCables(giftCableDraft);
  });
  giftModuleSurface?.addEventListener('pointermove', (event) => {
    if (!giftCableDraft) return;
    giftCableDraft.to = giftPointerPosition(event);
    drawGiftCables(giftCableDraft);
  });
  const endGiftCableDrag = (event) => {
    if (!giftCableDraft) return;
    const target = document.elementFromPoint(event.clientX, event.clientY)?.closest?.('.gift-port');
    const fromPort = giftPorts.find((port) => port.x === giftCableDraft.from.x && port.y === giftCableDraft.from.y);
    const toPort = giftPorts.find((port) => port.id === target?.dataset.giftPort && port.direction === 'input');
    if (fromPort && toPort) giftCables.push({ from: { x: fromPort.x, y: fromPort.y }, to: { x: toPort.x, y: toPort.y } });
    giftPortButtons.get(fromPort?.id)?.classList.remove('is-armed');
    giftCableDraft = undefined;
    drawGiftCables();
    if (giftModuleSurface.hasPointerCapture(event.pointerId)) giftModuleSurface.releasePointerCapture(event.pointerId);
  };
  giftModuleSurface?.addEventListener('pointerup', endGiftCableDrag);
  giftModuleSurface?.addEventListener('pointercancel', endGiftCableDrag);
  giftClearCables?.addEventListener('click', () => { giftCables.length = 0; drawGiftCables(); });

  function updateModeControl() {
    worldModeButtons.forEach((button) => {
      const active = button.dataset.worldMode === worldMode;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', String(active));
    });
  }
  function setWorldMode(mode) {
    const wasSolar = worldMode === 'solar';
    worldMode = worldModeKeys.includes(mode) ? mode : 'galaxy';
    const isBigSystem = worldMode === 'big-system';
    if (bigSystemBackdrop) bigSystemBackdrop.hidden = !isBigSystem;
    const isCosmic = worldMode === 'galaxy' || worldMode === 'cinematic';
    const showSpaceBackdrop = isCosmic || worldMode === 'solar';
    spaceBackdrop.forEach((object) => { object.visible = showSpaceBackdrop; });
    if (isBigSystem) {
      stars.visible = true;
      midStarsLayer.visible = true;
      dust.visible = true;
    }
    bigSystemStars.visible = isBigSystem;
    stars.material.size = isBigSystem ? 9.2 : 7.2;
    stars.material.opacity = isBigSystem ? 1 : .9;
    midStarsLayer.material.size = isBigSystem ? 4.2 : 2.8;
    midStarsLayer.material.opacity = isBigSystem ? .94 : .72;
    dust.material.opacity = isBigSystem ? .58 : .38;
    spaceObjects.forEach((object) => { object.visible = isCosmic; });
    solarRoot.visible = worldMode === 'solar';
    biologicalRoots.forEach((object) => { object.visible = worldMode === 'microbiology'; });
    quantumRoots.forEach((object) => { object.visible = worldMode === 'quantum'; });
    themeModes.forEach((mode) => {
      const themed = themedWorlds.get(mode);
      if (themed) themed.parent.visible = worldMode === mode;
    });
    const activeMeshes = worldMode === 'big-system' ? []
      : worldMode === 'solar' ? solarBodyMeshes
      : isCosmic ? baseBodyMeshes
      : worldMode === 'microbiology' ? biologicalBodyMeshes
        : worldMode === 'quantum' ? quantumBodyMeshes
          : themedWorlds.get(worldMode)?.meshes || baseBodyMeshes;
    bodyMeshes.splice(0, bodyMeshes.length, ...activeMeshes);
    const backgrounds = {
      galaxy: [0x02040b, 0x030612, .00012], cinematic: [0x010207, 0x02040b, .0001], solar: [0x02040b, 0x030612, .00012],
      microbiology: [0x06121a, 0x06121a, .00046], quantum: [0x0b071c, 0x0b071c, .00046],
      matrix: [0x010807, 0x03110a, .00022], wildlife: [0x08130d, 0x122015, .0002],
      desk: [0x080d14, 0x101723, .00025], synth: [0x0e0712, 0x140b1a, .00024],
      toybox: [0x130c08, 0x1a100b, .00024], workshop: [0x08110f, 0x0e1a18, .00026],
      prehistoric: [0x101109, 0x17190d, .00022], 'big-system': [0x02040b, 0x02040b, .0001],
    };
    const [backgroundColor, fogColor, fogDensity] = backgrounds[worldMode] || backgrounds.galaxy;
    scene.background.set(backgroundColor);
    scene.fog = new THREE.FogExp2(fogColor, fogDensity);
    renderer.toneMappingExposure = worldMode === 'cinematic' ? 1.02 : worldMode === 'matrix' ? 1.08 : 1.18;
    bloom.strength = worldMode === 'cinematic' ? .2 : worldMode === 'matrix' ? .22 : .17;
    if (ambientAudioGraph) {
      ambientAudioGraph.modeCutoff = { galaxy: 390, cinematic: 300, solar: 390, microbiology: 480, quantum: 610, matrix: 320, wildlife: 520, desk: 430, synth: 560, toybox: 630, workshop: 370, prehistoric: 340 }[worldMode] || 390;
      applyAmbientPatchParameters(1.8);
      const frequencyParameter = giftParameters.find((parameter) => parameter.key === 'freq');
      const frequencyKnob = giftKnobButtons.get('freq');
      if (frequencyParameter && frequencyKnob) updateGiftKnobUi(frequencyParameter, giftParameterValues.get('freq'), frequencyKnob);
    }
    if (starWash) {
      starWash.style.background = worldMode === 'microbiology'
        ? 'radial-gradient(ellipse at 22% 48%, rgba(45, 210, 179, .09), transparent 38%), radial-gradient(ellipse at 82% 20%, rgba(82, 198, 255, .08), transparent 34%)'
        : worldMode === 'quantum'
          ? 'radial-gradient(ellipse at 24% 42%, rgba(155, 106, 255, .11), transparent 38%), radial-gradient(ellipse at 80% 25%, rgba(238, 100, 224, .075), transparent 35%)'
          : worldMode === 'matrix'
            ? 'radial-gradient(ellipse at 50% 50%, rgba(29, 173, 71, .1), transparent 48%)'
            : worldMode === 'wildlife' || worldMode === 'prehistoric'
              ? 'radial-gradient(ellipse at 50% 45%, rgba(85, 139, 62, .11), transparent 52%)'
              : worldMode === 'synth' || worldMode === 'toybox'
                ? 'radial-gradient(ellipse at 50% 50%, rgba(176, 71, 157, .1), transparent 52%)'
                : worldMode === 'cinematic'
                  ? 'radial-gradient(ellipse at 50% 46%, rgba(52, 86, 156, .08), transparent 50%)'
          : '';
    }
    document.body.dataset.worldMode = worldMode;
    labelEntries.forEach((entry) => {
      entry.element.hidden = (entry.cosmicOnly && !isCosmic)
        || (entry.solarOnly && worldMode !== 'solar')
        || (entry.productOnly && worldMode === 'solar');
    });
    const miniMapReadout = document.querySelector('#miniMapReadout');
    const miniMapModeLabel = document.querySelector('#miniMapModeLabel');
    if (miniMapReadout) miniMapReadout.textContent = worldMode === 'solar' ? 'SOLAR SYSTEM' : worldMode === 'big-system' ? 'SYSTEM BIG SYSTEM' : 'LOCAL SYSTEM';
    if (miniMapModeLabel) miniMapModeLabel.textContent = worldMode.toUpperCase();
    if (worldMode === 'solar' && !wasSolar) {
      focused = null;
      externalViewActive = true;
      externalViewDistance = 7600;
      yaw = .36;
      pitch = .23;
      yawVelocity = -.0018;
      pitchVelocity = 0;
      setWorldShortcutFocus('');
    } else if (worldMode !== 'solar' && wasSolar) {
      focused = null;
      externalViewActive = false;
      yawVelocity = -.0085;
      pitchVelocity = 0;
      setWorldShortcutFocus('');
    }
    updateModeControl();
  }
  worldModeButtons.forEach((button) => {
    button.addEventListener('click', () => setWorldMode(button.dataset.worldMode));
  });
  worldDockButtons.forEach((button) => {
    button.addEventListener('click', () => {
      const key = button.dataset.worldTarget;
      const target = solarWorldsByKey.get(key);
      if (!target) return;
      setWorldMode('solar');
      setWorldShortcutFocus(key);
      focusObject(target.focusData);
    });
  });
  setWorldMode('galaxy');

  function updateWorldLabels() {
    if (!worldLabelLayer) return;
    camera.updateMatrixWorld();
    const dockRect = document.querySelector('.dock-stack')?.getBoundingClientRect();
    const railRect = controlSystemElement?.dataset.expanded === 'true'
      ? commandRailElement?.getBoundingClientRect()
      : undefined;
    const labelOverlaps = (x, y, width) => {
      const left = x - width * .5, right = x + width * .5;
      const top = y - 12, bottom = y + 12;
      return [dockRect, railRect].some((rect) => rect && right > rect.left && left < rect.right && bottom > rect.top && top < rect.bottom);
    };
    for (const entry of labelEntries) {
      const isCosmic = worldMode === 'galaxy' || worldMode === 'cinematic';
      if ((entry.cosmicOnly && !isCosmic) || (entry.solarOnly && worldMode !== 'solar') || (entry.productOnly && worldMode === 'solar')) continue;
      const root = entry.cosmicOnly ? entry.root
        : entry.solarOnly ? entry.root
        : worldMode === 'microbiology' ? alternateWorlds.get(entry.key)?.biological
          : worldMode === 'quantum' ? alternateWorlds.get(entry.key)?.quantum
            : themedRootByMode.get(worldMode)?.get(entry.key) || entry.root;
      if (!root) continue;
      const labelPosition = root.getWorldPosition(vec3());
      const offset = root.userData.labelLift || clamp(entry.lift * .18, 2.6, 18);
      labelPosition.y += offset;
      labelPosition.project(camera);
      const onScreen = labelPosition.z > -1 && labelPosition.z < 1 && Math.abs(labelPosition.x) < 1.12 && Math.abs(labelPosition.y) < 1.12;
      if (!onScreen) { entry.element.hidden = true; continue; }
      const x = (labelPosition.x * .5 + .5) * window.innerWidth;
      const y = (-labelPosition.y * .5 + .5) * window.innerHeight;
      entry.element.style.left = `${x.toFixed(1)}px`;
      entry.element.style.top = `${y.toFixed(1)}px`;
      entry.element.hidden = labelOverlaps(x, y, 30 + entry.element.textContent.length * 6.8);
      entry.element.classList.toggle('is-selected', Boolean(focused && entry.focusData && focused.key === entry.focusData.key));
    }
  }

  const raycaster = new THREE.Raycaster();
  raycaster.params.Points.threshold = .8;
  const pointer = new THREE.Vector2();
  const focusLookAt = vec3(9, 3, -34);
  let focused = null;
  let focusDistance = 18;
  let yaw = .22;
  let pitch = -.02;
  let yawVelocity = -.0085;
  let pitchVelocity = 0;
  let dragging = false;
  let dragDistance = 0;
  let suppressClick = false;
  let lastX = 0, lastY = 0, lastMoveTime = 0;
  let accumulated = 0;
  let renderAccumulator = 0;
  let resizedWidth = 0, resizedHeight = 0;
  const cameraDesired = vec3();
  const targetDesired = vec3();
  const basePosition = sceneAnchor.clone();
  let externalViewActive = false;
  const externalCorner = vec3();
  const externalViewHalfExtent = 1050;
  let externalViewDistance = Math.sqrt(3) * externalViewHalfExtent;
  const freeDollyOffset = vec3();
  const zoomForward = vec3();

  function sceneIsFullscreen() {
    return Boolean(document.fullscreenElement || document.webkitFullscreenElement || document.webkitIsFullScreen);
  }

  function dollySceneCamera(scale) {
    if (!Number.isFinite(scale) || scale <= 0) return;
    const zoomScale = clamp(scale, .84, 1.19);
    if (focused) {
      const radius = focused.radius || 3;
      const minDistance = focused.type === 'galaxy'
        ? Math.max(22, focusDistance * .08)
        : Math.max(1.8, radius * 1.08);
      const baseDistance = focused.focusDistance || focusDistance;
      const maxDistance = Math.min(12000, Math.max(baseDistance * 8, radius * 10, 240));
      focusDistance = clamp(focusDistance / zoomScale, minDistance, maxDistance);
      return;
    }
    if (externalViewActive) {
      const maximum = worldMode === 'solar' ? 12000 : 8000;
      externalViewDistance = clamp(externalViewDistance / zoomScale, 160, maximum);
      return;
    }
    camera.getWorldDirection(zoomForward);
    const distance = Math.log(zoomScale) * Math.max(120, camera.position.distanceTo(sceneAnchor) * .45 + 120);
    freeDollyOffset.addScaledVector(zoomForward, distance).clampLength(0, 6500);
  }

  function handleSceneWheelZoom(event) {
    if (!sceneIsFullscreen() || !event.ctrlKey) return;
    event.preventDefault();
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? window.innerHeight : 1;
    const delta = event.deltaY * unit;
    if (Math.abs(delta) < .01) return;
    dollySceneCamera(Math.exp(-delta * .00115));
  }

  canvas.addEventListener('wheel', handleSceneWheelZoom, { passive: false });

  function setAmbientAudioParam(parameter, value, smoothing = .08) {
    if (!audioContext || !parameter) return;
    const now = audioContext.currentTime;
    parameter.cancelScheduledValues(now);
    parameter.setTargetAtTime(value, now, smoothing);
  }

  function applyAmbientPatchParameters(smoothing = .07) {
    const graph = ambientAudioGraph;
    if (!graph || !audioContext) return;
    const value = (key) => giftParameterValues.get(key) ?? .5;
    const cutoff = graph.modeCutoff * Math.pow(18, value('freq') - .5);
    const fundamental = 55 * Math.pow(2, (value('tone') - .5) * 2.4);
    setAmbientAudioParam(graph.padFilter.frequency, cutoff, smoothing);
    setAmbientAudioParam(graph.lfo.frequency, .055 * Math.pow(2, (value('t1') - .58) * 4), smoothing);
    setAmbientAudioParam(graph.lfoGain.gain, Math.min(cutoff * .72, 260) * (.35 + value('t2') * .65), smoothing);
    setAmbientAudioParam(graph.swell.frequency, .013 * Math.pow(2, (value('drift') - .27) * 4), smoothing);
    setAmbientAudioParam(graph.swellGain.gain, .001 + value('env') * .04, smoothing);
    setAmbientAudioParam(graph.tension.frequency, .0025 * Math.pow(8, value('drift')), smoothing);
    setAmbientAudioParam(graph.tensionGain.gain, .0005 + value('env') * .012, smoothing);
    setAmbientAudioParam(graph.panner.pan, (value('pos') - .5) * 1.7, smoothing);
    const density = value('density');
    const detuneWidth = value('width') * 18;
    graph.voices.forEach((voice, index) => {
      const densityScale = index === 0
        ? .25 + density * .75
        : Math.max(0, Math.min(1, (density - (index - 1) * .16) / .42));
      setAmbientAudioParam(voice.oscillator.frequency, fundamental * voice.ratio, smoothing);
      setAmbientAudioParam(voice.oscillator.detune, (index - 2) * detuneWidth + voice.detuneOffset, smoothing);
      setAmbientAudioParam(voice.gain.gain, voice.baseGain * densityScale, smoothing);
    });
    const delaySize = .08 + value('size') * .48;
    graph.delays.forEach((delay, index) => setAmbientAudioParam(delay.delayTime, delaySize * [1, 1.31, 1.67][index], smoothing));
    const wetness = value('reverb') * (.15 + value('wetDry') * .85);
    setAmbientAudioParam(graph.dryGain.gain, 1 - value('wetDry') * .45, smoothing);
    setAmbientAudioParam(graph.wetGain.gain, wetness * .42, smoothing);
    const feedback = .04 + value('feedback') * .6;
    graph.feedbackGains.forEach((gain, index) => setAmbientAudioParam(gain.gain, feedback * [1, .88, .76][index], smoothing));
  }

  function ambientOutputGain() {
    return audioEnabled && !usbAudioPriority ? .96 * ambientGainBoost * soundLevel : 0;
  }

  function updateAudioStartHint() {
    if (!generativeCodeHint || !audioEnabled || usbAudioPriority) return;
    if (audioContext?.state === 'running') {
      if (generativeCodeHint.dataset.audioStartHint === 'true') {
        generativeCodeHint.textContent = 'STEREO PCM → XY · LEFT → X / RIGHT → Y · EDIT PAUSES SCROLL';
        delete generativeCodeHint.dataset.audioStartHint;
      }
      return;
    }
    generativeCodeHint.dataset.audioStartHint = 'true';
    generativeCodeHint.textContent = 'AUDIO READY · IF SILENT, TAP ANYWHERE ONCE';
  }

  function resumeAmbientAudio() {
    if (!audioContext) return Promise.resolve(false);
    if (audioContext.state === 'running') {
      if (audioEnabled && !usbAudioPriority) ensureGenerativePlayback();
      return Promise.resolve(true);
    }
    let resume;
    try { resume = audioContext.resume(); }
    catch {
      updateAudioStartHint();
      return Promise.resolve(false);
    }
    return Promise.resolve(resume).then(() => {
      updateAudioStartHint();
      if (audioContext?.state === 'running') {
        applyAmbientOutputGain(.04);
        ensureGenerativePlayback();
      }
      return audioContext?.state === 'running';
    }).catch(() => {
      updateAudioStartHint();
      return false;
    });
  }

  function resumeAudioFromGesture() {
    if (!audioEnabled || usbAudioPriority || !audioContext || audioContext.state === 'running') return;
    audioResumeGestureAt = performance.now();
    void resumeAmbientAudio();
  }

  function applyBackgroundSourceGains(timeConstant = .015) {
    if (!audioContext || !giftSourceGain || !generativeSourceGain) return;
    const now = audioContext.currentTime;
    const giftLevel = backgroundSource === 'gift' ? 1 : 0;
    const musicLevel = backgroundSource === 'generative' && !liveCodingMuted ? 0.125 : 0;
    giftSourceGain.gain.cancelScheduledValues(now);
    generativeSourceGain.gain.cancelScheduledValues(now);
    giftSourceGain.gain.setTargetAtTime(giftLevel, now, timeConstant);
    generativeSourceGain.gain.setTargetAtTime(musicLevel, now, timeConstant);
  }

  function applyAmbientOutputGain(timeConstant = .02) {
    if (!audioContext || !audioMaster) return;
    const now = audioContext.currentTime;
    audioMaster.gain.cancelScheduledValues(now);
    audioMaster.gain.setTargetAtTime(ambientOutputGain(), now, timeConstant);
  }

  function startAmbient() {
    if (!audioContext) {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return false;
      audioContext = new AudioContextClass({ latencyHint: 'interactive' });
      audioMaster = audioContext.createGain();
      audioMaster.gain.value = 0;
      backgroundBus = audioContext.createGain();
      giftSourceGain = audioContext.createGain();
      generativeSourceGain = audioContext.createGain();
      giftSourceGain.gain.value = backgroundSource === 'gift' ? 1 : 0;
      generativeSourceGain.gain.value = backgroundSource === 'generative' ? 0.125 : 0;
      giftSourceGain.connect(backgroundBus);
      generativeSourceGain.connect(backgroundBus);
      backgroundBus.connect(audioMaster);
      const compressor = audioContext.createDynamicsCompressor();
      compressor.threshold.value = -10;
      compressor.knee.value = 12;
      compressor.ratio.value = 3.5;
      compressor.attack.value = .005;
      compressor.release.value = .24;
      audioMaster.connect(compressor).connect(audioContext.destination);

      const scopeSplitter = audioContext.createChannelSplitter(2);
      const scopeLeft = audioContext.createAnalyser();
      const scopeRight = audioContext.createAnalyser();
      const scopeSilentGain = audioContext.createGain();
      scopeLeft.fftSize = 2048;
      scopeRight.fftSize = 2048;
      scopeLeft.smoothingTimeConstant = 0;
      scopeRight.smoothingTimeConstant = 0;
      scopeSilentGain.gain.value = 0;
      scopeSplitter.connect(scopeLeft, 0);
      scopeSplitter.connect(scopeRight, 1);
      scopeLeft.connect(scopeSilentGain);
      scopeRight.connect(scopeSilentGain);
      scopeSilentGain.connect(audioContext.destination);
      ambientScopeSource = {
        active: true,
        context: audioContext,
        left: scopeLeft,
        right: scopeRight,
        setMonitoring(active) {
          if (active === ambientScopeMonitorConnected) return;
          if (active) backgroundBus.connect(scopeSplitter);
          else backgroundBus.disconnect(scopeSplitter);
          ambientScopeMonitorConnected = active;
        },
      };
      const padFilter = audioContext.createBiquadFilter();
      const modeCutoff = { galaxy: 390, cinematic: 300, microbiology: 480, quantum: 610, matrix: 320, wildlife: 520, desk: 430, synth: 560, toybox: 630, workshop: 370, prehistoric: 340 }[worldMode] || 390;
      padFilter.type = 'lowpass'; padFilter.frequency.value = modeCutoff; padFilter.Q.value = .45;
      const padGain = audioContext.createGain(); padGain.gain.value = .09;
      const dryGain = audioContext.createGain();
      const wetGain = audioContext.createGain();
      const panner = audioContext.createStereoPanner ? audioContext.createStereoPanner() : audioContext.createGain();
      padFilter.connect(padGain);
      padGain.connect(dryGain).connect(panner);
      wetGain.connect(panner);
      panner.connect(giftSourceGain);
      const voices = [];
      for (const [ratio, type, volume] of [[1, 'sine', .46], [1.498, 'sine', .22], [2, 'triangle', .1], [2.997, 'sine', .055], [4, 'sine', .025]]) {
        const oscillator = audioContext.createOscillator();
        const gain = audioContext.createGain();
        oscillator.type = type;
        oscillator.frequency.value = 55 * ratio;
        const detuneOffset = (Math.random() - .5) * 2.5;
        oscillator.detune.value = detuneOffset;
        gain.gain.value = volume;
        oscillator.connect(gain); gain.connect(padFilter); oscillator.start();
        voices.push({ oscillator, gain, ratio, baseGain: volume, detuneOffset });
        ambientNodes.push(oscillator, gain);
      }
      const lfo = audioContext.createOscillator();
      const lfoGain = audioContext.createGain();
      lfo.frequency.value = .055; lfoGain.gain.value = 105;
      lfo.connect(lfoGain); lfoGain.connect(padFilter.frequency); lfo.start();
      const swell = audioContext.createOscillator();
      const swellGain = audioContext.createGain();
      swell.frequency.value = .013; swellGain.gain.value = .011;
      swell.connect(swellGain); swellGain.connect(padGain.gain); swell.start();
      const tension = audioContext.createOscillator();
      const tensionGain = audioContext.createGain();
      tension.frequency.value = .0047; tensionGain.gain.value = .004;
      tension.connect(tensionGain); tensionGain.connect(padGain.gain); tension.start();
      const delays = [];
      const feedbackGains = [];
      for (const [index, time] of [.294, .385, .49].entries()) {
        const delay = audioContext.createDelay(1.25);
        const feedbackGain = audioContext.createGain();
        const feedbackFilter = audioContext.createBiquadFilter();
        delay.delayTime.value = time;
        feedbackGain.gain.value = .1;
        feedbackFilter.type = 'lowpass';
        feedbackFilter.frequency.value = 1900 - index * 230;
        padGain.connect(delay);
        delay.connect(feedbackGain).connect(feedbackFilter).connect(delay);
        delay.connect(wetGain);
        delays.push(delay);
        feedbackGains.push(feedbackGain);
        ambientNodes.push(delay, feedbackGain, feedbackFilter);
      }
      ambientAudioGraph = { modeCutoff, padFilter, padGain, dryGain, wetGain, panner, voices, lfo, lfoGain, swell, swellGain, tension, tensionGain, delays, feedbackGains };
      ambientNodes.push(lfo, lfoGain, swell, swellGain, tension, tensionGain, padFilter, padGain, dryGain, wetGain, panner, compressor);
      applyAmbientPatchParameters(.01);
      audioContext.addEventListener('statechange', () => {
        updateAudioStartHint();
        if (audioContext?.state === 'running' && audioEnabled && !usbAudioPriority) ensureGenerativePlayback();
      });
      window.dispatchEvent(new CustomEvent('goho:ambient-scope-source', { detail: ambientScopeSource }));
    }
    void resumeAmbientAudio();
    applyAmbientOutputGain(.06);
    return true;
  }

  function ensureGenerativePlayback() {
    if (liveCodingMuted || backgroundSource !== 'generative' || !audioEnabled || usbAudioPriority
      || !audioContext || !generativeSourceGain || generativeTrackController) return;
    const sourceTrack = selectedGenerativeTrack();
    if (!sourceTrack) return;
    const settings = settingsForTrack(sourceTrack);
    const legacyCustom = customSampleSources.has(sourceTrack.id);
    const start = (score) => {
      if (backgroundSource !== 'generative' || !audioEnabled || usbAudioPriority || selectedGenerativeTrackId !== sourceTrack.id || generativeTrackController) return;
      const track = {
        ...sourceTrack, ...settings, ...(score || {}),
        xyEnabled: score?.xyEnabled ?? (sourceTrack.xyAudio !== false),
        equationTable: score ? null : (sourceTrack.xyAudio !== false ? activeEquationTable?.table || null : null),
        sampleTable: score?.sampleTable || (legacyCustom && !selectedEquationId ? sourceTrack.__gohoSampleTable || null : null),
      };
      generativeTrackController = startGenerativeTrack(audioContext, generativeSourceGain, track, {
        onProgress: (progress) => {
          track.__gohoSourceInfo = sourceTrack.__gohoSourceInfo;
          updateGenerativeCodeProgress(track, progress);
        },
      });
      updateGenerativeTransportUi();
    };
    const source = appliedScoreSources.get(sourceTrack.id);
    if (!source) { start(null); return; }
    const cached = appliedGenerativeScores.get(sourceTrack.id);
    void (cached ? Promise.resolve(cached) : compileScore(source)).then((score) => {
      if (!cached) appliedGenerativeScores.set(sourceTrack.id, score);
      start(score);
    }).catch((error) => {
      generativeCodeError = `SAVED SCORE NOT LOADED · ${error?.message || error}`;
      start(null);
    });
  }

  function ensureAmbientScopeSource() {
    if (usbAudioPriority) return;
    if (!ambientScopeSource || ambientScopeSource.context.state === 'closed') startAmbient();
    else void resumeAmbientAudio();
    ensureGenerativePlayback();
  }

  function selectBackgroundSource(source) {
    if (source !== 'gift' && source !== 'generative') return;
    backgroundSource = source;
    if (source === 'gift' && generativeTrackController) {
      generativeTrackController.stop();
      generativeTrackController = undefined;
    }
    if (audioContext) applyBackgroundSourceGains();
    if (source === 'generative' && audioEnabled && !usbAudioPriority) ensureAmbientScopeSource();
    updateBackgroundSourceUi();
  }

  backgroundGiftButton?.addEventListener('click', () => selectBackgroundSource('gift'));
  backgroundGenerativeButton?.addEventListener('click', () => selectBackgroundSource('generative'));
  window.addEventListener('goho:background-source-select', (event) => {
    selectBackgroundSource(event.detail?.source);
  });
  backgroundTrackSelect?.addEventListener('change', () => {
    selectedGenerativeTrackId = generativeTracks.some((track) => track.id === backgroundTrackSelect.value)
      ? backgroundTrackSelect.value
      : generativeTracks[0]?.id || '';
    if (generativeTrackController) {
      generativeTrackController.stop();
      generativeTrackController = undefined;
    }
    applySelectedCurve();
    updateBackgroundSourceUi();
    if (backgroundSource === 'generative' && audioEnabled && !usbAudioPriority) ensureAmbientScopeSource();
  });

  function applySelectedCurve() {
    const track = selectedGenerativeTrack();
    if (!track) return;
    const settings = settingsForTrack(track);
    const selected = generativeEquations.find((equation) => equation.id === selectedEquationId);
    try {
      activeEquationTable = selected ? { id: selected.id, table: buildEquationTable(selected.id, 2048), source: selected.source } : null;
      if (equationPicker) equationPicker.hidden = backgroundSource !== 'generative' || track.xyAudio === false;
      if (equationDescription) {
        equationDescription.textContent = selected ? `${selected.label} · ${selected.source}` : '';
        equationDescription.hidden = !selected || track.xyAudio === false;
      }
      if (generativeTrackController) generativeTrackController.setParameters({
        bpm: settings.bpm, transpose: settings.transpose, xyEnabled: track.xyAudio !== false,
        equationTable: track.xyAudio !== false ? activeEquationTable?.table || null : null,
        sampleTable: track.xyAudio !== false && !selectedEquationId ? track.__gohoSampleTable || null : null,
      });
      if (generativeCodeMeta) generativeCodeMeta.textContent = `${track.title} · ${selected?.label || track.edition} · ${settings.bpm} BPM`;
      try { localStorage.setItem('goho-live-equation', selectedEquationId); } catch { /* Selection remains available for this session. */ }
    } catch (error) {
      activeEquationTable = null;
      if (equationDescription) { equationDescription.textContent = `EQUATION ERROR · ${error?.message || error}`; equationDescription.hidden = false; }
    }
  }

  equationPresetSelect?.addEventListener('change', () => {
    selectedEquationId = equationPresetSelect.value;
    applySelectedCurve();
    renderGenerativeCode();
  });
  applySelectedCurve();

  generativeCodeEdit?.addEventListener('click', () => {
    const track = selectedGenerativeTrack();
    if (!track) return;
    generativeCodeEditMode = true;
    generativeCodeEditTrackId = track.id;
    generativeCodeActiveLine = generativeCodeLineSpans.findIndex((span) => span.classList.contains('is-active'));
    const source = trackSource(track);
    generativeCodeEditor.value = source || generativeCodeLineSpans.map((span) => span.dataset.sourceLine || '').join('\n');
    generativeCodeEditor.scrollTop = 0;
    generativeCodeEditor.readOnly = false;
    generativeCodeView.hidden = true;
    generativeLineEditor.hidden = false;
    generativeCodeEditor.hidden = false;
    generativeCodeEdit.hidden = true;
    generativeCodeApply.hidden = false;
    generativeCodeCancel.hidden = false;
    updateEditorDecorations();
    generativeCodeHint.textContent = 'EDIT MODE · EDIT THE FULL SCORE · PRESS APPLY OR ⌘/CTRL+ENTER';
    requestAnimationFrame(() => {
      if (!generativeCodeEditMode) return;
      generativeCodeEditor.scrollTop = 0;
      updateEditorDecorations();
    });
  });

  generativeCodeEditor?.addEventListener('scroll', updateEditorDecorations, { passive: true });
  generativeCodeEditor?.addEventListener('input', updateEditorDecorations);

  generativeCodeApply?.addEventListener('click', async () => {
    const track = selectedGenerativeTrack();
    if (!track) return;
    generativeCodeApply.disabled = true;
    let appliedSuccessfully = false;
    try { appliedSuccessfully = generativeCodeEditTrackId === track.id && await saveTrackSource(track, generativeCodeEditor.value); }
    finally { generativeCodeApply.disabled = false; }
    if (!appliedSuccessfully) {
      generativeCodeHint.textContent = `NOT APPLIED · ${generativeCodeError || 'Select the same track before applying.'}`;
      return;
    }
    generativeCodeEditMode = false;
    generativeCodeView.hidden = false;
    generativeLineEditor.hidden = true;
    generativeCodeEditor.hidden = true;
    generativeCodeEditor.readOnly = true;
    generativeCodeEdit.hidden = false;
    generativeCodeApply.hidden = true;
    generativeCodeCancel.hidden = true;
    const applied = appliedGenerativeScores.get(track.id);
    Object.assign(track, { bpm: applied.bpm, transpose: applied.transpose, bars: applied.bars, seed: applied.seed,
      level: applied.level, room: applied.room, echo: applied.echo, swing: applied.swing });
    renderGenerativeCode(track);
    generativeCodeHint.textContent = 'APPLIED · SCORE, LIVE PCM AND XY UPDATED';
    updateGenerativeTransportUi();
  });

  generativeCodeCancel?.addEventListener('click', () => {
    scoreCompileToken++;
    generativeCodeEditMode = false;
    generativeCodeView.hidden = false;
    generativeLineEditor.hidden = true;
    generativeCodeEditor.hidden = true;
    generativeCodeEditor.readOnly = true;
    generativeCodeEdit.hidden = false;
    generativeCodeApply.hidden = true;
    generativeCodeCancel.hidden = true;
    generativeCodeError = '';
    renderGenerativeCode();
  });

  generativeCodeEditor?.addEventListener('keydown', (event) => {
    if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
      event.preventDefault();
      generativeCodeApply?.click();
    }
  });

  generativeCodeStop?.addEventListener('click', () => {
    generativeTrackController?.stop();
    updateGenerativeTransportUi();
  });

  generativeCodePlay?.addEventListener('click', () => {
    if (performance.now() - audioResumeGestureAt < 800) {
      updateGenerativeTransportUi();
      return;
    }
    if (!audioEnabled) {
      setSoundEnabled(true);
      if (generativeTrackController) return;
    }
    if (usbAudioPriority) {
      if (generativeCodeHint) generativeCodeHint.textContent = 'PAUSED · AUDIO INPUT HAS PRIORITY';
      return;
    }
    if (backgroundSource !== 'generative') {
      backgroundSource = 'generative';
      applyBackgroundSourceGains();
      updateBackgroundSourceUi();
    }
    if (!generativeTrackController) ensureAmbientScopeSource();
    else {
      if (audioContext?.state !== 'running') {
        const resumeTrack = generativeTrackController.getState().status !== 'playing';
        void resumeAmbientAudio().then((running) => {
          if (running && resumeTrack) generativeTrackController?.play();
        });
      } else generativeTrackController.toggle();
    }
    updateGenerativeTransportUi();
  });

  window.addEventListener('goho:usb-audio-priority', (event) => {
    usbAudioPriority = Boolean(event.detail?.usbSelected);
    applyAmbientOutputGain(.008);
    updateBackgroundSourceUi();
    if (usbAudioPriority || (!audioEnabled && !window.gohoAmbientScopeRequested)) audioContext?.suspend();
    else ensureAmbientScopeSource();
  });
  window.addEventListener('goho:ambient-scope-request', ensureAmbientScopeSource);
  window.addEventListener('goho:ambient-scope-close', () => {
    if (!audioEnabled) audioContext?.suspend();
  });
  if (window.gohoAmbientScopeRequested) ensureAmbientScopeSource();
  updateBackgroundSourceUi();

  function publishAmbientMuteState() {
    window.gohoAmbientMuted = !audioEnabled;
    window.dispatchEvent(new CustomEvent('goho:ambient-mute-state', { detail: { muted: window.gohoAmbientMuted } }));
  }

  function setSoundEnabled(enabled) {
    audioEnabled = enabled;
    publishAmbientMuteState();
    soundButton?.classList.toggle('is-on', enabled);
    soundButton?.classList.toggle('is-muted', !enabled);
    soundButton?.setAttribute('aria-pressed', String(enabled));
    soundButton?.setAttribute('aria-label', enabled ? 'Turn space sound off' : 'Turn space sound on');
    soundButton?.setAttribute('title', enabled ? 'Space sound: on' : 'Space sound: off');
    if (enabled) {
      if (usbAudioPriority) {
        applyAmbientOutputGain(.008);
        audioContext?.suspend();
        updateBackgroundSourceUi();
        return;
      }
      if (!startAmbient()) {
        audioEnabled = false;
        soundButton?.classList.remove('is-on');
        soundButton?.classList.add('is-muted');
        soundButton?.setAttribute('aria-pressed', 'false');
        soundButton?.setAttribute('aria-label', 'Turn space sound on');
        soundButton?.setAttribute('title', 'Space sound: off');
        publishAmbientMuteState();
        updateBackgroundSourceUi();
        return;
      }
      ensureGenerativePlayback();
    } else {
      if (generativeTrackController) {
        generativeTrackController.stop();
        generativeTrackController = undefined;
      }
      applyAmbientOutputGain(.008);
      if (usbAudioPriority || !window.gohoAmbientScopeRequested) audioContext?.suspend();
    }
    updateBackgroundSourceUi();
  }
  soundButton?.addEventListener('click', () => setSoundEnabled(!audioEnabled));
  liveCodingAudioToggle?.addEventListener('click', () => {
    const enable = liveCodingAudioToggle.getAttribute('aria-pressed') !== 'true';
    liveCodingMuted = !enable;
    if (enable) {
      selectBackgroundSource('generative');
      setSoundEnabled(true);
      applyBackgroundSourceGains();
      if (!generativeTrackController) generativeCodePlay?.click();
    } else {
      applyBackgroundSourceGains();
    }
    liveCodingAudioToggle.setAttribute('aria-pressed', String(enable));
    liveCodingAudioToggle.setAttribute('aria-label', enable ? '静音 Live Coding' : '打开 Live Coding 声音');
    liveCodingAudioToggle.title = enable ? 'Live Coding 正在播放' : 'Live Coding 默认静音';
    liveCodingAudioToggle.classList.toggle('is-muted', !enable);
  });
  document.addEventListener('pointerdown', resumeAudioFromGesture, { capture: true, passive: true });
  document.addEventListener('keydown', resumeAudioFromGesture, true);
  soundVolumeSlider?.addEventListener('input', () => {
    soundLevel = Number(soundVolumeSlider.value) / 100;
    if (soundVolumeValue) soundVolumeValue.textContent = soundVolumeSlider.value;
    soundVolumeSlider.style.setProperty('--sound-level', `${soundLevel * 100}%`);
    applyAmbientOutputGain(.12);
  });

  setSoundEnabled(true);
  updateAudioStartHint();

  function resize() {
    const width = Math.max(1, window.innerWidth);
    const height = Math.max(1, window.innerHeight);
    if (width === resizedWidth && height === resizedHeight) return;
    resizedWidth = width; resizedHeight = height;
    const pixelRatio = Math.min(window.devicePixelRatio || 1, 1.2);
    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(width, height, false);
    composer.setPixelRatio(pixelRatio);
    composer.setSize(width, height);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    bloom.setSize(width, height);
  }

  function updatePlanetDetail() {
    if (!planetLodEntries.length) return;
    camera.updateMatrixWorld();
    const viewHeight = Math.max(1, window.innerHeight);
    const projectionScale = viewHeight / Math.tan(THREE.MathUtils.degToRad(camera.fov) * .5);
    for (const entry of planetLodEntries) {
      const { mesh } = entry;
      mesh.getWorldPosition(lodWorldPosition);
      mesh.getWorldScale(lodWorldScale);
      lodViewPosition.copy(lodWorldPosition).applyMatrix4(camera.matrixWorldInverse);
      const depth = Math.max(camera.near, -lodViewPosition.z);
      const screenDiameter = Math.max(lodWorldScale.x, lodWorldScale.y, lodWorldScale.z) * projectionScale / depth;

      // Switch by projected size, with a dead band around each threshold to
      // prevent detail levels from flickering while the camera eases past it.
      let level = entry.levelIndex;
      while (level < planetLodLevels.length - 1 && screenDiameter > planetLodLevels[level].maxPixels * 1.14) level += 1;
      while (level > 0 && screenDiameter < planetLodLevels[level - 1].maxPixels * .86) level -= 1;
      if (level !== entry.levelIndex) {
        mesh.geometry = planetGeometryForLevel(level);
        entry.levelIndex = level;
      }

      if (entry.baseBumpScale && mesh.material.bumpMap) {
        const detail = clamp((screenDiameter - 16) / 164, 0, 1);
        const smoothDetail = detail * detail * (3 - 2 * detail);
        mesh.material.bumpScale = entry.baseBumpScale * smoothDetail;
      }
    }
  }

  function objectFocusData(object) {
    let current = object;
    while (current) {
      if (current.userData?.focusData) return current.userData.focusData;
      current = current.parent;
    }
    return null;
  }

  function pick(clientX, clientY) {
    pointer.x = (clientX / window.innerWidth) * 2 - 1;
    pointer.y = -(clientY / window.innerHeight) * 2 + 1;
    camera.updateMatrixWorld();
    raycaster.setFromCamera(pointer, camera);
    const intersections = raycaster.intersectObjects(bodyMeshes, false);
    for (const intersection of intersections) {
      const data = objectFocusData(intersection.object);
      if (!data) continue;
      if (focused && data.key === focused.key && intersection.object.userData.isFocusHitTarget) continue;
      return data;
    }
    return null;
  }

  function focusObject(data) {
    if (!data) {
      focused = null;
      externalViewActive = true;
      setWorldShortcutFocus('');
      if (worldMode === 'solar') {
        externalViewDistance = 7600;
        yaw = Math.random() * TAU - Math.PI;
        pitch = (Math.random() - .5) * .9;
        yawVelocity = -.0018;
        pitchVelocity = 0;
        return;
      }
      const corner = [Math.random() < .5 ? -1 : 1, Math.random() < .5 ? -1 : 1, Math.random() < .5 ? -1 : 1];
      externalCorner.set(corner[0] * externalViewHalfExtent, corner[1] * externalViewHalfExtent, corner[2] * externalViewHalfExtent).add(sceneAnchor);
      const offset = externalCorner.clone().sub(sceneAnchor).normalize();
      externalViewDistance = externalCorner.distanceTo(sceneAnchor);
      yaw = Math.atan2(offset.x, offset.z);
      pitch = Math.asin(clamp(offset.y, -1, 1));
      yawVelocity = -.003;
      pitchVelocity = 0;
      return;
    }
    externalViewActive = false;
    focused = data;
    if (data.type === 'solar-planet') setWorldShortcutFocus(data.key);
    const center = data.object.getWorldPosition(vec3());
    const initialDirection = camera.position.clone().sub(center).normalize();
    yaw = Math.atan2(initialDirection.x, initialDirection.z);
    pitch = Math.asin(clamp(initialDirection.y, -.98, .98));
    const alternate = worldMode === 'microbiology'
      ? alternateWorlds.get(data.key)?.biological
      : worldMode === 'quantum' ? alternateWorlds.get(data.key)?.quantum : undefined;
    const themed = themedRootByMode.get(worldMode)?.get(data.key);
    focusDistance = alternate?.userData.focusDistance || themed?.userData.focusDistance || data.focusDistance || Math.max(12, (data.radius || 3) * 3.6 + 4);
    yawVelocity = -.0085;
    pitchVelocity = 0;
    if (data.key && worldTabs[data.key]) activateTab(worldTabs[data.key]);
  }

  function targetForCamera(dt, elapsed) {
    if (!dragging) {
      yaw += yawVelocity * dt;
      yaw = wrapAngle(yaw);
      pitch = wrapAngle(pitch + pitchVelocity * dt);
      pitchVelocity *= Math.exp(-dt * 3.2);
      if (Math.abs(pitchVelocity) < .0001) pitchVelocity = 0;
    }
    if (focused || externalViewActive) {
      if (focused) focused.object.getWorldPosition(focusLookAt);
      else focusLookAt.copy(sceneAnchor);
      const cp = Math.cos(pitch);
      const orbitDistance = focused ? focusDistance : externalViewDistance;
      cameraDesired.set(
        Math.sin(yaw) * cp * orbitDistance,
        Math.sin(pitch) * orbitDistance,
        Math.cos(yaw) * cp * orbitDistance,
      ).add(focusLookAt);
      targetDesired.copy(focusLookAt);
      const follow = 1 - Math.exp(-dt * 4.8);
      camera.position.lerp(cameraDesired, follow);
      const lookTarget = camera.userData.lookTarget || (camera.userData.lookTarget = targetDesired.clone());
      lookTarget.lerp(targetDesired, follow);
      camera.up.set(-Math.sin(yaw) * Math.sin(pitch), Math.cos(pitch), -Math.cos(yaw) * Math.sin(pitch)).normalize();
      camera.lookAt(lookTarget);
      return;
    }
    const drift = Math.sin(elapsed * .11) * .85;
    cameraDesired.set(basePosition.x + drift, basePosition.y + Math.sin(elapsed * .15) * .46, basePosition.z + Math.cos(elapsed * .09) * .72).add(freeDollyOffset);
    camera.position.lerp(cameraDesired, 1 - Math.exp(-dt * 1.1));
    camera.rotation.order = 'YXZ';
    camera.rotation.y = yaw;
    camera.rotation.x = pitch;
    camera.rotation.z = 0;
  }

  function setDragState(value) {
    dragging = value;
    canvas.classList.toggle('is-dragging', value);
    document.body.classList.toggle('is-dragging', value);
  }

  canvas.style.touchAction = 'none';
  canvas.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    suppressClick = false;
    const downOnObject = Boolean(pick(event.clientX, event.clientY));
    if (downOnObject && !focused) return;
    event.preventDefault();
    setDragState(true);
    dragDistance = 0;
    lastX = event.clientX; lastY = event.clientY; lastMoveTime = performance.now();
    yawVelocity = 0; pitchVelocity = 0;
    try { canvas.setPointerCapture(event.pointerId); } catch { /* capture is optional */ }
  });
  canvas.addEventListener('pointermove', (event) => {
    if (!dragging) {
      canvas.style.cursor = pick(event.clientX, event.clientY) ? 'pointer' : 'grab';
      return;
    }
    event.preventDefault();
    const now = performance.now();
    const dt = Math.max(.008, (now - lastMoveTime) / 1000);
    const dx = event.clientX - lastX;
    const dy = event.clientY - lastY;
    const yawDelta = -dx * .0031;
    const pitchDelta = dy * .0031;
    yaw = wrapAngle(yaw + yawDelta);
    pitch = wrapAngle(pitch + pitchDelta);
    yawVelocity = yawDelta / dt;
    pitchVelocity = pitchDelta / dt;
    dragDistance += Math.abs(dx) + Math.abs(dy);
    lastX = event.clientX; lastY = event.clientY; lastMoveTime = now;
  });
  function endDrag(event) {
    if (!dragging) return;
    setDragState(false);
    suppressClick = dragDistance > 7;
    window.setTimeout(() => { suppressClick = false; }, 190);
    dragDistance = 0;
    try { canvas.releasePointerCapture(event.pointerId); } catch { /* optional */ }
  }
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);
  canvas.addEventListener('click', (event) => {
    if (suppressClick) { suppressClick = false; return; }
    const data = pick(event.clientX, event.clientY);
    if (data && focused && data.key === focused.key) return;
    if (data) focusObject(data);
    else {
      focusObject(null);
      window.dispatchEvent(new Event('goho:cosmic-background-click'));
    }
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && focused) focusObject(null);
  });
  window.addEventListener('resize', resize, { passive: true });

  const clock = new THREE.Clock();
  let gameOverlayOpen = document.body.classList.contains('game-overlay-open');
  let animationQueued = false;
  function scheduleAnimate() {
    if (animationQueued || gameOverlayOpen || document.visibilityState === 'hidden') return;
    animationQueued = true;
    requestAnimationFrame(animate);
  }
  window.addEventListener('goho:game-overlay', (event) => {
    gameOverlayOpen = Boolean(event.detail?.open);
    scheduleAnimate();
  });
  function animate() {
    animationQueued = false;
    if (gameOverlayOpen || document.visibilityState === 'hidden') return;
    const dt = Math.min(.045, Math.max(.001, clock.getDelta()));
    accumulated += dt;
    if (document.visibilityState === 'hidden') return;
    renderAccumulator += dt;
    if (renderAccumulator < 1 / 30) {
      requestAnimationFrame(animate);
      return;
    }
    renderAccumulator = 0;
    resize();
    const elapsed = accumulated;
    for (const body of worldGroups) {
      body.object.rotation.y += body.spin * dt;
      const pulse = Math.sin(elapsed * .65 + body.radius) * .016;
      body.object.scale.setScalar(1 + pulse);
    }
    if (worldMode === 'solar') {
      solarSun.rotation.y += dt * .0009;
      solarBodies.forEach((body) => {
        body.orbitGroup.rotation.y += dt * body.object.userData.orbitRate;
        body.object.rotation.y += dt * .006;
      });
    }
    clouds.forEach((cloud, index) => { cloud.rotation.y += dt * (.008 + index * .001); });
    moonOrbit.rotation.y += dt * moonOrbit.userData.orbitSpeed;
    belt.rotation.y += dt * .00125;
    station.rotation.y += dt * .004;
    blackHole.diskMaterial.uniforms.uTime.value = elapsed;
    blackHole.group.rotation.y += dt * .003;
    nebula.rotation.z = Math.sin(elapsed * .012) * .012;
    dust.rotation.y += dt * .0009;
    stars.rotation.y += dt * .00011;
    midStarsLayer.rotation.y -= dt * .00017;
    bigSystemStars.rotation.y += dt * .00021;
    distantGalaxies.forEach((galaxy, index) => { galaxy.rotation.y += dt * (.00008 / (index + 1)); });
    biologicalRoots.forEach((cell) => {
      cell.rotation.y += cell.userData.spinSpeed * dt;
      cell.rotation.x = Math.sin(elapsed * .22 + cell.position.x) * .07;
    });
    quantumOrbits.forEach((orbit) => { orbit.rotation.z += orbit.userData.spinSpeed * dt; });
    const satellitePosition = moon.object.getWorldPosition(vec3());
    alternateWorlds.get('satellite')?.biological.position.copy(satellitePosition);
    alternateWorlds.get('satellite')?.quantum.position.copy(satellitePosition);
    themedRootByMode.forEach((roots, mode) => {
      const themed = themedWorlds.get(mode);
      if (!themed?.parent.visible) return;
      roots.forEach((root, key) => {
        if (key === 'satellite') root.position.copy(satellitePosition);
        root.rotation.y += root.userData.spinSpeed * dt;
      });
      if (mode === 'matrix') {
        themed.parent.traverse((object) => {
          if (object.userData.rainPhase === undefined) return;
          object.position.y = object.userData.rainBaseY + Math.sin(elapsed * .7 + object.userData.rainPhase) * 3.5;
        });
      }
    });

    ships.forEach((ship) => updateShip(ship, elapsed));
    targetForCamera(dt, elapsed);
    updatePlanetDetail();
    updateWorldLabels();
    composer.render(dt);
    renderMiniMap();
    scheduleAnimate();
  }
  resize();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      clock.start();
      scheduleAnimate();
    }
  });
  scheduleAnimate();
}
