import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const TAU = Math.PI * 2;
const focusTabByKey = Object.freeze({
  tools: 'update', eurorack: 'update', satellite: 'update',
  fx: 'usb', vst: 'usb', max: 'ble', macos: 'ble', neutron: 'ble',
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
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.24, 0.34, 0.88);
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
  addSphericalStars(starCount(15000, 8500), 4200, 4300, farStars, farStarColors);
  addSphericalStars(starCount(7000, 3400), 900, 2800, midStars, midStarColors);
  addSphericalStars(starCount(900, 420), 48, 260, nearDust, dustColors);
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
  const stars = addPointLayer(farStars, farStarColors, 7.6, .98);
  const midStarsLayer = addPointLayer(midStars, midStarColors, 3.1, .76);
  const dust = addPointLayer(nearDust, dustColors, .9, .46);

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
      position: worldPoint(31, 5200, 520), radius: 1550,
      count: starCount(9500, 5200), arms: 4, size: 7.2, opacity: .84,
      rotation: [.42, -.18, .15],
    }),
    makeSpiralGalaxy({
      position: worldPoint(-146, 7900, -750), radius: 1350,
      count: starCount(1900, 850), arms: 3, size: 6, opacity: .72,
      rotation: [-.34, .28, -.4],
    }),
    makeSpiralGalaxy({
      position: worldPoint(151, 10800, 850), radius: 1050,
      count: starCount(1400, 650), arms: 4, size: 5.6, opacity: .7,
      rotation: [.58, .62, .24],
    }),
  ];

  const nebulaTexture = makeNebulaTexture();
  const nebula = new THREE.Group();
  const nebulaPlane = new THREE.PlaneGeometry(1, 1);
  const nebulaLayers = [
    { direction: 128, distance: 620, height: 78, size: [320, 160], color: 0x8fa9ff, opacity: .22, rotation: [0, 0, -.13] },
    { direction: -122, distance: 650, height: -68, size: [280, 132], color: 0xd07db2, opacity: .14, rotation: [.08, .12, .36] },
    { direction: 72, distance: 1650, height: -120, size: [920, 470], color: 0x5e8eff, opacity: .12, rotation: [.32, -.2, -.68] },
    { direction: -34, distance: 3100, height: 280, size: [1650, 810], color: 0xff82c6, opacity: .095, rotation: [-.22, .45, .12] },
    { direction: 146, distance: 4950, height: -450, size: [2200, 980], color: 0x8b75ff, opacity: .11, rotation: [.4, -.55, .3] },
    { direction: -145, distance: 7200, height: 850, size: [2600, 1200], color: 0x5fbaff, opacity: .085, rotation: [-.48, .3, -.25] },
  ];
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
    const shell = new THREE.Mesh(new THREE.SphereGeometry(radius * 1.026, 80, 56), material);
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
    const planet = new THREE.Mesh(new THREE.SphereGeometry(radius, radius > 25 ? 128 : 88, radius > 25 ? 88 : 60), material);
    planet.rotation.z = .22 + random() * .35;
    group.add(planet);
    if (!gas && radius > 2) {
      const clouds = new THREE.Mesh(new THREE.SphereGeometry(radius * 1.009, 80, 56), new THREE.MeshStandardMaterial({
        map: cloudMap,
        transparent: true,
        opacity: .23,
        roughness: .95,
        metalness: 0,
        depthWrite: false,
      }));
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

  const primary = makePlanet({ key: 'tools', position: worldPoint(0, 155), radius: 20, palette: 'blue', atmosphere: 0x4caeff, spin: .0035 });
  const euro = makePlanet({ key: 'eurorack', position: worldPoint(-48, 280, -22), radius: 7, palette: 'copper', atmosphere: 0xff9c62, spin: -.0045 });
  const fx = makePlanet({ key: 'fx', position: worldPoint(52, 340, -12), radius: 3.5, palette: 'moon', atmosphere: 0xff64b8, spin: .006 });
  const vst = makePlanet({ key: 'vst', position: worldPoint(135, 455, 42), radius: 84, palette: 'gas', atmosphere: 0xaa8fff, rings: true, gas: true, spin: .0018 });
  const max = makePlanet({ key: 'max', position: worldPoint(-137, 330, 32), radius: 2.2, palette: 'ice', atmosphere: 0x79ffcf, spin: -.007 });
  const mac = makePlanet({ key: 'macos', position: worldPoint(96, 405, -34), radius: 9.5, palette: 'ice', atmosphere: 0x75baff, rings: true, spin: .003 });
  const neutron = makePlanet({ key: 'neutron', position: worldPoint(-95, 480, -40), radius: 1.35, palette: 'copper', atmosphere: 0xff71d4, spin: .008 });

  // A compact, tilted moon orbit makes the nearby system feel inhabited without
  // turning the opening view into a wall of objects.
  const moonOrbit = new THREE.Group();
  moonOrbit.position.copy(primary.position);
  moonOrbit.rotation.set(.22, .18, -.38);
  scene.add(moonOrbit);
  const moon = makePlanet({ key: 'satellite', position: vec3(0, 0, 0), radius: 1.9, palette: 'moon', atmosphere: 0x91baff, spin: .007 });
  scene.remove(moon.object);
  moonOrbit.add(moon.object);
  moon.object.position.set(49, 0, 0);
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
  const beltCount = 48;
  const asteroidInstances = new THREE.InstancedMesh(asteroidGeometry, asteroidMaterial, beltCount);
  asteroidInstances.instanceMatrix.setUsage(THREE.StaticDrawUsage);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < beltCount; i += 1) {
    const angle = (i / beltCount) * TAU + (random() - .5) * .16;
    const radius = 55 + (random() - .5) * 13;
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
    station.position.copy(worldPoint(-78, 290, 16));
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
    group.position.copy(worldPoint(183, 430, 10));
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
    const lensGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: makeGlowSprite(), color: 0xffa562, transparent: true, opacity: .28, blending: THREE.AdditiveBlending, depthWrite: false }));
    lensGlow.scale.set(30, 30, 1);
    group.add(lensGlow);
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
  const clouds = worldGroups.map((body) => body.object.userData.cloudLayer).filter(Boolean);
  const worldModeToggle = document.querySelector('#worldModeToggle');
  const worldLabelLayer = document.querySelector('#worldLabels');
  const starWash = document.querySelector('.star-wash');
  const themeBodyMeshes = [];
  const biologicalBodyMeshes = [];
  const quantumBodyMeshes = [];
  const biologicalRoots = [];
  const quantumRoots = [];
  const quantumOrbits = [];
  const labelEntries = [];
  const worldModeNames = ['Galaxy', 'Microbiology', 'Quantum'];
  const worldModeKeys = ['galaxy', 'microbiology', 'quantum'];
  const worldModeIcons = [
    '<path d="M14 3.4 16 9l5.6 2-5.6 2-2 5.6-2-5.6-5.6-2 5.6-2 2-5.6Z"/><path d="m21 17 1.2 3.1 3.1 1.2-3.1 1.1L21 25.5l-1.1-3.1-3.1-1.1 3.1-1.2L21 17Z"/><circle cx="6" cy="21" r="1"/>',
    '<circle cx="14" cy="14" r="9"/><circle cx="14" cy="14" r="3.3"/><circle cx="9" cy="10" r="1"/><circle cx="19" cy="17" r="1.2"/><path d="M4 7c1.1-2 2.7-3 5-3"/>',
    '<circle cx="14" cy="14" r="2.3"/><ellipse cx="14" cy="14" rx="10" ry="4.2"/><ellipse cx="14" cy="14" rx="10" ry="4.2" transform="rotate(60 14 14)"/><ellipse cx="14" cy="14" rx="10" ry="4.2" transform="rotate(120 14 14)"/><circle cx="23.2" cy="14" r="1.1"/>',
  ];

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

  const labelColors = {
    tools: 0x76dcff, eurorack: 0xffb17a, fx: 0xff83be, vst: 0xc0a5ff,
    max: 0x78f2d2, macos: 0x9bcaff, neutron: 0xff8ee1, satellite: 0xbad9ff,
  };
  function addWorldLabel({ text, focusData, root, key, color, cosmicOnly = false, lift = 1 }) {
    if (!worldLabelLayer) return;
    const element = document.createElement('div');
    element.className = 'world-label';
    element.textContent = text;
    element.style.setProperty('--world-color', formatColor(color));
    worldLabelLayer.append(element);
    labelEntries.push({ element, focusData, root, key, cosmicOnly, lift });
  }
  productWorlds.forEach((body) => {
    const focusData = body.object.userData.focusData;
    addWorldLabel({
      text: productNames[body.key] || body.key.toUpperCase(),
      focusData,
      root: body.object,
      key: body.key,
      color: labelColors[body.key] || 0x90dfff,
      lift: body.radius,
    });
  });
  addWorldLabel({ text: 'STATION', focusData: station.userData.focusData, root: station, key: 'station', color: 0x92d9ff, cosmicOnly: true, lift: 7 });
  addWorldLabel({ text: 'BLACK HOLE', focusData: blackHole.group.userData.focusData, root: blackHole.group, key: 'blackhole', color: 0xffaa76, cosmicOnly: true, lift: 25 });
  ships.forEach((ship) => addWorldLabel({ text: ship.name.toUpperCase(), focusData: ship.data, root: ship.group, key: ship.name, color: 0x9bcfff, cosmicOnly: true, lift: 3 }));

  const baseBodyMeshes = bodyMeshes.slice();
  const spaceVisuals = [stars, midStarsLayer, dust, ...distantGalaxies, nebula, ...productWorlds.map((body) => body.object), moonOrbit, belt, station, blackHole.group, ...ships.map((ship) => ship.group)];
  let worldMode = 'galaxy';
  function updateModeControl() {
    if (!worldModeToggle) return;
    const index = worldModeKeys.indexOf(worldMode);
    const nextIndex = (index + 1) % worldModeKeys.length;
    const name = worldModeNames[index];
    const nextName = worldModeNames[nextIndex];
    worldModeToggle.title = name;
    worldModeToggle.setAttribute('aria-label', `World mode: ${name}. Click to switch to ${nextName}.`);
    worldModeToggle.dataset.worldMode = worldMode;
    worldModeToggle.innerHTML = `<svg viewBox="0 0 28 28" aria-hidden="true">${worldModeIcons[index]}</svg><span class="mode-pips" aria-hidden="true">${worldModeKeys.map((mode) => `<i${mode === worldMode ? ' class="is-active"' : ''}></i>`).join('')}</span>`;
  }
  function setWorldMode(mode) {
    worldMode = worldModeKeys.includes(mode) ? mode : 'galaxy';
    const isGalaxy = worldMode === 'galaxy';
    spaceVisuals.forEach((object) => { object.visible = isGalaxy; });
    biologicalRoots.forEach((object) => { object.visible = worldMode === 'microbiology'; });
    quantumRoots.forEach((object) => { object.visible = worldMode === 'quantum'; });
    const activeMeshes = isGalaxy ? baseBodyMeshes : worldMode === 'microbiology' ? biologicalBodyMeshes : quantumBodyMeshes;
    bodyMeshes.splice(0, bodyMeshes.length, ...activeMeshes);
    scene.background.set(worldMode === 'microbiology' ? 0x06121a : worldMode === 'quantum' ? 0x0b071c : 0x02040b);
    scene.fog = isGalaxy ? new THREE.FogExp2(0x030612, 0.00012) : new THREE.FogExp2(worldMode === 'microbiology' ? 0x06121a : 0x0b071c, 0.00046);
    if (starWash) {
      starWash.style.background = worldMode === 'microbiology'
        ? 'radial-gradient(ellipse at 22% 48%, rgba(45, 210, 179, .09), transparent 38%), radial-gradient(ellipse at 82% 20%, rgba(82, 198, 255, .08), transparent 34%)'
        : worldMode === 'quantum'
          ? 'radial-gradient(ellipse at 24% 42%, rgba(155, 106, 255, .11), transparent 38%), radial-gradient(ellipse at 80% 25%, rgba(238, 100, 224, .075), transparent 35%)'
          : '';
    }
    document.body.dataset.worldMode = worldMode;
    labelEntries.forEach((entry) => {
      entry.element.hidden = entry.cosmicOnly && !isGalaxy;
    });
    updateModeControl();
  }
  worldModeToggle?.addEventListener('click', () => {
    const index = worldModeKeys.indexOf(worldMode);
    setWorldMode(worldModeKeys[(index + 1) % worldModeKeys.length]);
  });
  setWorldMode('galaxy');

  function updateWorldLabels() {
    if (!worldLabelLayer) return;
    camera.updateMatrixWorld();
    for (const entry of labelEntries) {
      if (entry.cosmicOnly && worldMode !== 'galaxy') continue;
      const root = entry.cosmicOnly ? entry.root : (worldMode === 'microbiology' ? alternateWorlds.get(entry.key)?.biological : worldMode === 'quantum' ? alternateWorlds.get(entry.key)?.quantum : entry.root);
      if (!root) continue;
      const labelPosition = root.getWorldPosition(vec3());
      const offset = root.userData.labelLift || clamp(entry.lift * .18, 2.6, 18);
      labelPosition.y += offset;
      labelPosition.project(camera);
      const onScreen = labelPosition.z > -1 && labelPosition.z < 1 && Math.abs(labelPosition.x) < 1.12 && Math.abs(labelPosition.y) < 1.12;
      entry.element.hidden = !onScreen || (entry.cosmicOnly && worldMode !== 'galaxy');
      if (!onScreen) continue;
      const x = (labelPosition.x * .5 + .5) * window.innerWidth;
      const y = (-labelPosition.y * .5 + .5) * window.innerHeight;
      entry.element.style.left = `${x.toFixed(1)}px`;
      entry.element.style.top = `${y.toFixed(1)}px`;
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
  let yawVelocity = .0085;
  let pitchVelocity = 0;
  let dragging = false;
  let downOnObject = false;
  let dragDistance = 0;
  let suppressClick = false;
  let lastX = 0, lastY = 0, lastMoveTime = 0;
  let accumulated = 0;
  let renderAccumulator = 0;
  let lastFlybyCycle = -1;
  let resizedWidth = 0, resizedHeight = 0;
  const cameraDesired = vec3();
  const targetDesired = vec3();
  const basePosition = sceneAnchor.clone();
  let warpFlash = 0;
  const warpPositions = [];
  const warpColors = [];
  for (let i = 0; i < 54; i += 1) {
    const angle = random() * TAU;
    const radius = 1.5 + random() * 13;
    const length = .8 + random() * 5.4;
    const aspectY = .62;
    warpPositions.push(Math.cos(angle) * radius, Math.sin(angle) * radius * aspectY, -18);
    warpPositions.push(Math.cos(angle) * (radius + length), Math.sin(angle) * (radius + length) * aspectY, -18);
    const color = random() > .7 ? [1, .64, .38] : [.52, .78, 1];
    warpColors.push(...color, ...color);
  }
  const warpGeometry = new THREE.BufferGeometry();
  warpGeometry.setAttribute('position', new THREE.Float32BufferAttribute(warpPositions, 3));
  warpGeometry.setAttribute('color', new THREE.Float32BufferAttribute(warpColors, 3));
  const warpMaterial = new THREE.LineBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthTest: false,
    depthWrite: false,
  });
  const warpLines = new THREE.LineSegments(warpGeometry, warpMaterial);
  warpLines.frustumCulled = false;
  camera.add(warpLines);

  let audioContext;
  let audioMaster;
  let ambientNodes = [];
  let audioEnabled = false;
  const soundButton = document.querySelector('#sceneSoundToggle');
  const soundVolumeSlider = document.querySelector('#sceneSoundVolume');
  let soundLevel = Number(soundVolumeSlider?.value ?? 33) / 100;
  soundVolumeSlider?.style.setProperty('--sound-level', `${soundLevel * 100}%`);

  function createImpulse(context, duration = 1.9) {
    const buffer = context.createBuffer(2, Math.floor(context.sampleRate * duration), context.sampleRate);
    for (let channel = 0; channel < buffer.numberOfChannels; channel += 1) {
      const values = buffer.getChannelData(channel);
      for (let i = 0; i < values.length; i += 1) {
        const fade = Math.pow(1 - i / values.length, 3.2);
        values[i] = (Math.random() * 2 - 1) * fade * .12;
      }
    }
    return buffer;
  }

  function startAmbient() {
    if (!audioContext) {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return false;
      audioContext = new AudioContextClass({ latencyHint: 'interactive' });
      audioMaster = audioContext.createGain();
      audioMaster.gain.value = 0;
      audioMaster.connect(audioContext.destination);

      const padFilter = audioContext.createBiquadFilter();
      padFilter.type = 'lowpass'; padFilter.frequency.value = 390; padFilter.Q.value = .45;
      const padGain = audioContext.createGain(); padGain.gain.value = .05;
      padFilter.connect(padGain); padGain.connect(audioMaster);
      for (const [frequency, type, volume] of [[55, 'sine', .46], [82.41, 'sine', .22], [110, 'triangle', .1], [164.81, 'sine', .055], [220, 'sine', .025]]) {
        const oscillator = audioContext.createOscillator();
        const gain = audioContext.createGain();
        oscillator.type = type;
        oscillator.frequency.value = frequency;
        oscillator.detune.value = (Math.random() - .5) * 4;
        gain.gain.value = volume;
        oscillator.connect(gain); gain.connect(padFilter); oscillator.start();
        ambientNodes.push(oscillator, gain);
      }
      const lfo = audioContext.createOscillator();
      const lfoGain = audioContext.createGain();
      lfo.frequency.value = .055; lfoGain.gain.value = 105;
      lfo.connect(lfoGain); lfoGain.connect(padFilter.frequency); lfo.start();
      ambientNodes.push(lfo, lfoGain, padFilter, padGain);
      audioContext.__whooshReverb = audioContext.createConvolver();
      audioContext.__whooshReverb.buffer = createImpulse(audioContext);
      const reverbGain = audioContext.createGain();
      reverbGain.gain.value = .32;
      audioContext.__whooshReverb.connect(reverbGain);
      reverbGain.connect(audioMaster);
      audioContext.__reverbGain = reverbGain;
    }
    audioContext.resume();
    const now = audioContext.currentTime;
    audioMaster.gain.cancelScheduledValues(now);
    audioMaster.gain.setTargetAtTime(.82 * soundLevel, now, .65);
    return true;
  }

  function stopAmbient() {
    if (!audioContext || !audioMaster) return;
    const context = audioContext;
    const now = context.currentTime;
    audioMaster.gain.cancelScheduledValues(now);
    audioMaster.gain.setTargetAtTime(0, now, .22);
    window.setTimeout(() => {
      if (!audioEnabled || context !== audioContext) return;
      ambientNodes.forEach((node) => { if (node.stop) { try { node.stop(); } catch { /* already stopped */ } } });
      context.close().catch(() => {});
      audioContext = undefined; audioMaster = undefined; ambientNodes = [];
    }, 900);
  }

  function playWhoosh(screenX = .5, isFlyby = false) {
    if (!audioEnabled || !audioContext || audioContext.state !== 'running') return;
    const context = audioContext;
    const now = context.currentTime;
    const duration = isFlyby ? 2.05 : 1.18;
    const pan = clamp((screenX - .5) * 1.7, -1, 1);
    const panner = context.createStereoPanner();
    panner.pan.setValueAtTime(isFlyby ? -1 : pan, now);
    if (isFlyby) panner.pan.linearRampToValueAtTime(1, now + duration);
    const envelope = context.createGain();
    envelope.gain.setValueAtTime(.0001, now);
    envelope.gain.exponentialRampToValueAtTime(isFlyby ? .038 : .058, now + .13);
    envelope.gain.exponentialRampToValueAtTime(.0001, now + duration);
    const noise = context.createBufferSource();
    const noiseBuffer = context.createBuffer(1, Math.floor(context.sampleRate * duration), context.sampleRate);
    const noiseData = noiseBuffer.getChannelData(0);
    for (let i = 0; i < noiseData.length; i += 1) {
      const fade = Math.sin(Math.PI * i / noiseData.length) ** (isFlyby ? .9 : 1.5);
      noiseData[i] = (Math.random() * 2 - 1) * fade;
    }
    noise.buffer = noiseBuffer;
    const filter = context.createBiquadFilter();
    filter.type = 'bandpass'; filter.Q.value = isFlyby ? .72 : .82;
    filter.frequency.setValueAtTime(isFlyby ? 350 : 980, now);
    filter.frequency.exponentialRampToValueAtTime(isFlyby ? 1900 : 145, now + duration * .42);
    filter.frequency.exponentialRampToValueAtTime(isFlyby ? 270 : 440, now + duration);
    noise.connect(filter); filter.connect(envelope); envelope.connect(panner); panner.connect(audioMaster);
    if (audioContext.__whooshReverb) envelope.connect(audioContext.__whooshReverb);
    noise.start(now); noise.stop(now + duration + .03);

    const tone = context.createOscillator();
    const toneGain = context.createGain();
    tone.type = 'sine';
    tone.frequency.setValueAtTime(isFlyby ? 104 : 270, now);
    tone.frequency.exponentialRampToValueAtTime(isFlyby ? 58 : 74, now + duration);
    toneGain.gain.setValueAtTime(.0001, now);
    toneGain.gain.exponentialRampToValueAtTime(isFlyby ? .022 : .031, now + .09);
    toneGain.gain.exponentialRampToValueAtTime(.0001, now + duration);
    tone.connect(toneGain); toneGain.connect(panner); tone.start(now); tone.stop(now + duration + .04);
  }

  function setSoundEnabled(enabled) {
    audioEnabled = enabled;
    soundButton?.classList.toggle('is-on', enabled);
    soundButton?.classList.toggle('is-muted', !enabled);
    soundButton?.setAttribute('aria-pressed', String(enabled));
    soundButton?.setAttribute('aria-label', enabled ? 'Turn space sound off' : 'Turn space sound on');
    soundButton?.setAttribute('title', enabled ? 'Space sound: on' : 'Space sound: off');
    if (enabled) {
      if (!startAmbient()) {
        audioEnabled = false;
        soundButton?.classList.remove('is-on');
        soundButton?.classList.add('is-muted');
        soundButton?.setAttribute('aria-pressed', 'false');
        soundButton?.setAttribute('aria-label', 'Turn space sound on');
        soundButton?.setAttribute('title', 'Space sound: off');
        return;
      }
    } else stopAmbient();
  }
  soundButton?.addEventListener('click', () => setSoundEnabled(!audioEnabled));
  soundVolumeSlider?.addEventListener('input', () => {
    soundLevel = Number(soundVolumeSlider.value) / 100;
    soundVolumeSlider.style.setProperty('--sound-level', `${soundLevel * 100}%`);
    if (!audioContext || !audioMaster) return;
    const now = audioContext.currentTime;
    audioMaster.gain.cancelScheduledValues(now);
    audioMaster.gain.setTargetAtTime(audioEnabled ? .82 * soundLevel : 0, now, .12);
  });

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
      if (data) return data;
    }
    return null;
  }

  function focusObject(data, screenX = .5) {
    if (!data) {
      focused = null;
      warpFlash = .38;
      yawVelocity = .0085;
      return;
    }
    warpFlash = 1;
    focused = data;
    const center = data.object.getWorldPosition(vec3());
    const initialDirection = camera.position.clone().sub(center).normalize();
    yaw = Math.atan2(initialDirection.x, initialDirection.z);
    pitch = Math.asin(clamp(initialDirection.y, -.98, .98));
    const alternate = worldMode === 'microbiology'
      ? alternateWorlds.get(data.key)?.biological
      : worldMode === 'quantum' ? alternateWorlds.get(data.key)?.quantum : undefined;
    focusDistance = alternate?.userData.focusDistance || data.focusDistance || Math.max(12, (data.radius || 3) * 3.6 + 4);
    yawVelocity = .0085;
    pitchVelocity = 0;
    if (data.key && worldTabs[data.key]) activateTab(worldTabs[data.key]);
    playWhoosh(screenX);
  }

  function targetForCamera(dt, elapsed) {
    if (!dragging) {
      yaw += yawVelocity * dt;
      pitch += pitchVelocity * dt;
      pitchVelocity *= Math.exp(-dt * 3.2);
      if (Math.abs(pitchVelocity) < .0001) pitchVelocity = 0;
    }
    if (focused) {
      focused.object.getWorldPosition(focusLookAt);
      const cp = Math.cos(pitch);
      cameraDesired.set(
        Math.sin(yaw) * cp * focusDistance,
        Math.sin(pitch) * focusDistance,
        Math.cos(yaw) * cp * focusDistance,
      ).add(focusLookAt);
      targetDesired.copy(focusLookAt);
      const follow = 1 - Math.exp(-dt * 4.8);
      camera.position.lerp(cameraDesired, follow);
      const lookTarget = camera.userData.lookTarget || (camera.userData.lookTarget = targetDesired.clone());
      lookTarget.lerp(targetDesired, follow);
      camera.lookAt(lookTarget);
      return;
    }
    const drift = Math.sin(elapsed * .11) * .85;
    cameraDesired.set(basePosition.x + drift, basePosition.y + Math.sin(elapsed * .15) * .46, basePosition.z + Math.cos(elapsed * .09) * .72);
    camera.position.lerp(cameraDesired, 1 - Math.exp(-dt * 1.1));
    camera.rotation.order = 'YXZ';
    camera.rotation.y = yaw;
    camera.rotation.x = clamp(pitch, -Math.PI * .83, Math.PI * .83);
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
    downOnObject = Boolean(pick(event.clientX, event.clientY));
    if (downOnObject) return;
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
    const yawDelta = dx * .0031;
    const pitchDelta = dy * .0031;
    yaw += yawDelta;
    const pitchLimit = focused ? 1.28 : Math.PI * .83;
    const nextPitch = clamp(pitch + pitchDelta, -pitchLimit, pitchLimit);
    const appliedPitchDelta = nextPitch - pitch;
    pitch = nextPitch;
    yawVelocity = yawDelta / dt;
    pitchVelocity = appliedPitchDelta / dt;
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
    if (data) focusObject(data, event.clientX / window.innerWidth);
    else if (!downOnObject) focusObject(null);
    downOnObject = false;
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && focused) focusObject(null);
  });
  window.addEventListener('resize', resize, { passive: true });

  const clock = new THREE.Clock();
  function animate() {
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
    distantGalaxies.forEach((galaxy, index) => { galaxy.rotation.y += dt * (.00008 / (index + 1)); });
    biologicalRoots.forEach((cell) => {
      cell.rotation.y += cell.userData.spinSpeed * dt;
      cell.rotation.x = Math.sin(elapsed * .22 + cell.position.x) * .07;
    });
    quantumOrbits.forEach((orbit) => { orbit.rotation.z += orbit.userData.spinSpeed * dt; });
    const satellitePosition = moon.object.getWorldPosition(vec3());
    alternateWorlds.get('satellite')?.biological.position.copy(satellitePosition);
    alternateWorlds.get('satellite')?.quantum.position.copy(satellitePosition);

    let flyby = false;
    ships.forEach((ship, index) => {
      const result = updateShip(ship, elapsed);
      if (index === 0) {
        const cycle = Math.floor(elapsed / ship.duration + ship.phase);
        if (cycle !== lastFlybyCycle && result.position.x > -1.4 && result.position.x < 1.4 && audioEnabled) {
          lastFlybyCycle = cycle;
          flyby = true;
        }
      }
    });
    if (flyby) playWhoosh(.5, true);
    warpMaterial.opacity = warpFlash * .34;
    warpFlash *= Math.exp(-dt * 2.8);
    targetForCamera(dt, elapsed);
    updateWorldLabels();
    composer.render(dt);
    requestAnimationFrame(animate);
  }
  resize();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      clock.start();
      requestAnimationFrame(animate);
    }
  });
  requestAnimationFrame(animate);
}
