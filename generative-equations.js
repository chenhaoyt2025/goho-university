const TAU = Math.PI * 2;
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

const parametric = (id, label, family, sample, source) => ({ id, label, family, type: 'parametric', sample, source });
const lorenz = (sigma, rho, beta, initial = [0.1, 0, 0]) => ({
  initial,
  derivative: ([x, y, z]) => [sigma * (y - x), x * (rho - z) - y, x * y - beta * z],
});
const rossler = (a = 0.2, b = 0.2, c = 5.7, initial = [0.1, 0, 0]) => ({
  initial,
  derivative: ([x, y, z]) => [-y - z, x + a * y, b + z * (x - c)],
});
const rk4 = (state, derivative, dt) => {
  const k1 = derivative(state);
  const k2 = derivative(state.map((value, index) => value + k1[index] * dt * 0.5));
  const k3 = derivative(state.map((value, index) => value + k2[index] * dt * 0.5));
  const k4 = derivative(state.map((value, index) => value + k3[index] * dt));
  return state.map((value, index) => value + dt * (k1[index] + 2 * k2[index] + 2 * k3[index] + k4[index]) / 6);
};

/**
 * Compact preset catalog for 3D paths and time-dependent dynamical systems.
 * Audio projects XY directly into L/R PCM; Z adds a small gain contour.
 */
export const equations = [
  parametric('lissajous-3d', 'Lissajous 3:4:5', 'Parametric', (t, m) => ({ x: Math.sin(3 * t), y: Math.sin(4 * t + 0.3), z: 0.62 * Math.sin(5 * t + m * 0.2) }), 'x=sin(3t); y=sin(4t+0.3); z=0.62sin(5t+0.2m)'),
  parametric('rose-5', 'Five-petal Rose', 'Parametric', (t, m) => ({ x: Math.cos(t) * Math.cos(5 * t + m * 0.05), y: Math.sin(t) * Math.cos(5 * t + m * 0.05), z: 0.42 * Math.sin(5 * t) }), 'x=cos(t)cos(5t); y=sin(t)cos(5t); z=0.42sin(5t)'),
  parametric('superellipse', 'Breathing Superellipse', 'Parametric', (t, m) => { const p = 0.58 + 0.12 * Math.sin(m * 0.11); return { x: Math.sign(Math.cos(t)) * Math.abs(Math.cos(t)) ** p, y: Math.sign(Math.sin(t)) * Math.abs(Math.sin(t)) ** p, z: 0.4 * Math.sin(3 * t + m * 0.1) }; }, 'x=sgn(cos t)|cos t|^p; y=sgn(sin t)|sin t|^p; z=0.4sin(3t)'),
  parametric('spirograph', 'Spirograph', 'Parametric', (t, m) => ({ x: 0.72 * Math.cos(t) + 0.25 * Math.cos(7 * t + m * 0.04), y: 0.72 * Math.sin(t) - 0.25 * Math.sin(7 * t + m * 0.04), z: 0.22 * Math.sin(5 * t) }), 'x=0.72cos(t)+0.25cos(7t); y=0.72sin(t)-0.25sin(7t); z=0.22sin(5t)'),
  parametric('butterfly', 'Butterfly Curve', 'Parametric', (t, m) => { const q = Math.exp(Math.cos(t)) - 2 * Math.cos(4 * t) - Math.sin(t / 12) ** 5; return { x: 0.17 * Math.sin(t) * q, y: 0.17 * Math.cos(t) * q, z: 0.28 * Math.sin(2 * t + m * 0.04) }; }, 'x=0.17sin(t)(e^cos(t)-2cos(4t)-sin^5(t/12)); y=0.17cos(t)(...)'),
  parametric('lemniscate', 'Lemniscate of Bernoulli', 'Parametric', (t, m) => { const d = 1 + Math.sin(t) ** 2; return { x: Math.cos(t) / d, y: Math.sin(t) * Math.cos(t) / d, z: 0.3 * Math.sin(2 * t + m * 0.04) }; }, 'x=cos(t)/(1+sin²t); y=sin(t)cos(t)/(1+sin²t); z=0.3sin(2t)'),
  parametric('astroid', 'Astroid', 'Parametric', (t, m) => ({ x: Math.cos(t) ** 3, y: Math.sin(t) ** 3, z: 0.32 * Math.sin(4 * t + m * 0.04) }), 'x=cos³(t); y=sin³(t); z=0.32sin(4t)'),
  parametric('hypocycloid-5', 'Four-cusp Hypocycloid', 'Parametric', (t, m) => { const k = 4; return { x: ((k - 1) * Math.cos(t) + Math.cos((k - 1) * t)) / k, y: ((k - 1) * Math.sin(t) - Math.sin((k - 1) * t)) / k, z: 0.18 * Math.sin(5 * t + m * 0.03) }; }, 'x=(4cos t+cos 4t)/5; y=(4sin t-sin 4t)/5; z=0.18sin(5t)'),
  parametric('epicycloid-4', 'Four-cusp Epicycloid', 'Parametric', (t, m) => ({ x: (5 * Math.cos(t) - Math.cos(5 * t)) / 6, y: (5 * Math.sin(t) - Math.sin(5 * t)) / 6, z: 0.22 * Math.sin(4 * t + m * 0.04) }), 'x=(5cos t-cos 5t)/6; y=(5sin t-sin 5t)/6; z=0.22sin(4t)'),
  parametric('hypotrochoid-7', 'Hypotrochoid', 'Parametric', (t, m) => ({ x: 0.64 * Math.cos(t) + 0.28 * Math.cos(5.6 * t + m * 0.04), y: 0.64 * Math.sin(t) - 0.28 * Math.sin(5.6 * t + m * 0.04), z: 0.22 * Math.sin(7 * t) }), 'x=0.64cos(t)+0.28cos(5.6t); y=0.64sin(t)-0.28sin(5.6t); z=0.22sin(7t)'),
  parametric('nephroid', 'Nephroid', 'Parametric', (t, m) => ({ x: (3 * Math.cos(t) - Math.cos(3 * t)) / 4, y: (3 * Math.sin(t) - Math.sin(3 * t)) / 4, z: 0.26 * Math.sin(2 * t + m * 0.05) }), 'x=(3cos t-cos 3t)/4; y=(3sin t-sin 3t)/4; z=0.26sin(2t)'),
  parametric('deltoid', 'Deltoid', 'Parametric', (t, m) => ({ x: (2 * Math.cos(t) + Math.cos(2 * t)) / 3, y: (2 * Math.sin(t) - Math.sin(2 * t)) / 3, z: 0.26 * Math.sin(3 * t + m * 0.05) }), 'x=(2cos t+cos 2t)/3; y=(2sin t-sin 2t)/3; z=0.26sin(3t)'),
  parametric('cardioid', 'Cardioid', 'Parametric', (t, m) => { const r = 0.5 * (1 - Math.cos(t)); return { x: r * Math.cos(t), y: r * Math.sin(t), z: 0.24 * Math.sin(2 * t + m * 0.05) }; }, 'r=0.5(1-cos t); x=r cos t; y=r sin t; z=0.24sin(2t)'),
  parametric('limacon', 'Limaçon', 'Parametric', (t, m) => { const r = 0.52 + 0.34 * Math.cos(t); return { x: r * Math.cos(t), y: r * Math.sin(t), z: 0.2 * Math.sin(3 * t + m * 0.04) }; }, 'r=0.52+0.34cos t; x=r cos t; y=r sin t; z=0.2sin(3t)'),
  parametric('viviani', 'Viviani Curve', 'Parametric', (t, m) => ({ x: 0.5 * (1 + Math.cos(t)), y: 0.5 * Math.sin(t), z: 0.5 * Math.sin(t) }), 'x=0.5(1+cos t); y=0.5sin t; z=0.5sin t'),
  parametric('helix', 'Double Helix', 'Parametric', (t, m) => ({ x: Math.cos(2 * t), y: Math.sin(2 * t), z: 0.74 * Math.sin(t + m * 0.04) }), 'x=cos(2t); y=sin(2t); z=0.74sin(t)'),
  parametric('trefoil-knot', 'Trefoil Knot', 'Knot', (t, m) => ({ x: Math.sin(t) + 2 * Math.sin(2 * t), y: Math.cos(t) - 2 * Math.cos(2 * t), z: -Math.sin(3 * t + m * 0.03) }), 'x=sin(t)+2sin(2t); y=cos(t)-2cos(2t); z=-sin(3t)'),
  parametric('torus-knot-2-3', 'Torus Knot (2,3)', 'Knot', (t, m) => ({ x: (1 + 0.42 * Math.cos(3 * t)) * Math.cos(2 * t), y: (1 + 0.42 * Math.cos(3 * t)) * Math.sin(2 * t), z: 0.42 * Math.sin(3 * t + m * 0.03) }), 'x=(1+0.42cos 3t)cos 2t; y=(1+0.42cos 3t)sin 2t; z=0.42sin 3t'),
  parametric('torus-knot-3-5', 'Torus Knot (3,5)', 'Knot', (t, m) => ({ x: (1 + 0.35 * Math.cos(5 * t)) * Math.cos(3 * t), y: (1 + 0.35 * Math.cos(5 * t)) * Math.sin(3 * t), z: 0.35 * Math.sin(5 * t + m * 0.02) }), 'x=(1+0.35cos 5t)cos 3t; y=(1+0.35cos 5t)sin 3t; z=0.35sin 5t'),
  parametric('spherical-spiral', 'Spherical Spiral', 'Parametric', (t, m) => ({ x: Math.cos(t) * Math.cos(11 * t), y: Math.sin(t) * Math.cos(11 * t), z: Math.sin(11 * t) }), 'x=cos(t)cos(11t); y=sin(t)cos(11t); z=sin(11t)'),
  parametric('mobius-center', 'Möbius Centreline', 'Surface Trace', (t, m) => ({ x: Math.cos(t) + 0.32 * Math.cos(t) * Math.cos(t / 2), y: Math.sin(t) + 0.32 * Math.sin(t) * Math.cos(t / 2), z: 0.32 * Math.sin(t / 2) }), 'x=cos(t)+0.32cos(t)cos(t/2); y=sin(t)+0.32sin(t)cos(t/2); z=0.32sin(t/2)'),
  parametric('clifford-torus', 'Clifford Torus Projection', 'Parametric', (t, m) => ({ x: 0.7 * Math.cos(3 * t), y: 0.7 * Math.sin(3 * t), z: 0.7 * Math.cos(5 * t + m * 0.02) }), 'x=0.7cos(3t); y=0.7sin(3t); z=0.7cos(5t)'),
  parametric('gielis-superformula', 'Gielis Superformula', 'Parametric', (t, m) => { const n1 = 0.55 + 0.12 * Math.sin(m * 0.06); const r = (Math.abs(Math.cos(3 * t / 4)) ** 4 + Math.abs(Math.sin(3 * t / 4)) ** 4) ** (-1 / n1); return { x: Math.cos(t) * r * 0.56, y: Math.sin(t) * r * 0.56, z: 0.28 * Math.sin(7 * t) }; }, 'x=r cos t; y=r sin t; r=(|cos(3t/4)|⁴+|sin(3t/4)|⁴)^(-1/n); z=0.28sin(7t)'),
  parametric('spherical-harmonic', 'Spherical Harmonic Weave', 'Parametric', (t, m) => { const r = 0.64 + 0.28 * Math.sin(4 * t + m * 0.03); return { x: r * Math.cos(7 * t), y: r * Math.sin(7 * t), z: 0.48 * Math.cos(4 * t) }; }, 'r=0.64+0.28sin(4t); x=r cos 7t; y=r sin 7t; z=0.48cos 4t'),
  parametric('fermat-spiral', 'Fermat Spiral Loop', 'Parametric', (t, m) => { const r = 0.12 + 0.82 * (t / TAU); return { x: r * Math.cos(5 * t), y: r * Math.sin(5 * t), z: 0.55 * Math.sin(2 * t + m * 0.04) }; }, 'r=0.12+0.82(t/2π); x=r cos 5t; y=r sin 5t; z=0.55sin 2t'),
  parametric('rose-7', 'Seven-petal Rose', 'Parametric', (t, m) => ({ x: Math.cos(t) * Math.cos(7 * t), y: Math.sin(t) * Math.cos(7 * t), z: 0.3 * Math.sin(9 * t + m * 0.03) }), 'x=cos(t)cos(7t); y=sin(t)cos(7t); z=0.3sin(9t)'),
  parametric('spiral-lattice', 'Spiral Lattice', 'Parametric', (t, m) => ({ x: (0.18 + 0.72 * t / TAU) * Math.cos(13 * t), y: (0.18 + 0.72 * t / TAU) * Math.sin(13 * t), z: 0.7 * Math.sin(3 * t) }), 'r=0.18+0.72(t/2π); x=r cos 13t; y=r sin 13t; z=0.7sin 3t'),
  parametric('interference-grid', 'Interference Grid', 'Parametric', (t, m, b) => ({ x: 0.72 * Math.sin(5 * t + 0.2 * Math.sin(m)), y: 0.72 * Math.sin(7 * t + 0.3 * Math.cos(m)), z: 0.65 * Math.sin(11 * t + b) }), 'x=0.72sin(5t+0.2sin m); y=0.72sin(7t+0.3cos m); z=0.65sin(11t+b)'),
  parametric('dragon-fold', 'Dragon Fold Harmonics', 'Fractal-inspired', (t, m) => ({ x: 0.62 * Math.sin(3 * t) + 0.26 * Math.sin(9 * t + m * 0.05) + 0.12 * Math.sin(27 * t), y: 0.62 * Math.cos(4 * t) - 0.25 * Math.cos(12 * t + m * 0.04) + 0.13 * Math.sin(36 * t), z: 0.24 * Math.sin(16 * t) }), 'x=0.62sin 3t+0.26sin 9t+0.12sin 27t; y=0.62cos 4t-0.25cos 12t+0.13sin 36t'),
  parametric('orbit-weave', 'Orbit Weave', 'Parametric', (t, m) => ({ x: 0.72 * Math.cos(2 * t) + 0.2 * Math.cos(9 * t + m * 0.02), y: 0.72 * Math.sin(3 * t) + 0.2 * Math.sin(8 * t), z: 0.62 * Math.sin(5 * t + m * 0.04) }), 'x=0.72cos 2t+0.2cos 9t; y=0.72sin 3t+0.2sin 8t; z=0.62sin 5t'),
  parametric('braided-orbits', 'Braided Orbits', 'Parametric', (t, m) => ({ x: Math.cos(3 * t) * (0.72 + 0.2 * Math.cos(7 * t)), y: Math.sin(3 * t) * (0.72 + 0.2 * Math.cos(7 * t)), z: 0.2 * Math.sin(7 * t + m * 0.03) }), 'x=cos 3t(0.72+0.2cos 7t); y=sin 3t(...); z=0.2sin 7t'),
  parametric('rolling-sphere', 'Rolling Sphere Trace', 'Parametric', (t, m) => ({ x: Math.sin(t) * Math.cos(6 * t), y: Math.sin(t) * Math.sin(6 * t), z: Math.cos(t) }), 'x=sin t cos 6t; y=sin t sin 6t; z=cos t'),
  parametric('wavefront', 'Wavefront Interference', 'Parametric', (t, m) => ({ x: Math.sin(4 * t) + 0.22 * Math.sin(19 * t + m * 0.02), y: Math.cos(5 * t) + 0.22 * Math.cos(17 * t - m * 0.02), z: 0.38 * Math.sin(9 * t) }), 'x=sin 4t+0.22sin 19t; y=cos 5t+0.22cos 17t; z=0.38sin 9t'),
  parametric('knot-figure-eight', 'Figure-eight Knot', 'Knot', (t, m) => ({ x: (2 + Math.cos(2 * t)) * Math.cos(3 * t), y: (2 + Math.cos(2 * t)) * Math.sin(3 * t), z: Math.sin(4 * t + m * 0.02) }), 'x=(2+cos 2t)cos 3t; y=(2+cos 2t)sin 3t; z=sin 4t'),
  parametric('rose-9', 'Nine-petal Rose', 'Parametric', (t, m) => ({ x: Math.cos(t) * Math.cos(9 * t), y: Math.sin(t) * Math.cos(9 * t), z: 0.3 * Math.sin(11 * t + m * 0.02) }), 'x=cos t cos 9t; y=sin t cos 9t; z=0.3sin 11t'),
  parametric('polyharmonic', 'Polyharmonic Figure', 'Parametric', (t, m) => ({ x: 0.48 * Math.sin(3 * t) + 0.32 * Math.sin(8 * t + m * 0.02) + 0.16 * Math.sin(13 * t), y: 0.5 * Math.cos(4 * t) + 0.3 * Math.cos(9 * t) + 0.18 * Math.sin(15 * t + m * 0.03), z: 0.45 * Math.cos(6 * t) }), 'x=0.48sin 3t+0.32sin(8t)+0.16sin 13t; y=0.5cos 4t+0.3cos 9t+0.18sin 15t'),
  parametric('lorenz-butterfly', 'Lorenz Butterfly Projection', 'Chaotic Trace', (t, m) => { const r = 0.52 + 0.28 * Math.sin(3 * t + 0.1 * Math.sin(m)); return { x: r * Math.sin(t) + 0.08 * Math.sin(9 * t), y: r * Math.sin(2 * t), z: 0.72 * Math.cos(t + 0.03 * m) }; }, 'butterfly-like bounded projection; exact ODE preset also available below'),
  { id: 'lorenz-63', label: 'Lorenz Attractor (1963)', family: 'Chaotic ODE', type: 'ode', system: lorenz(10, 28, 8 / 3), source: 'dx/dt=10(y-x); dy/dt=x(28-z)-y; dz/dt=xy-(8/3)z' },
  { id: 'rossler', label: 'Rössler Attractor', family: 'Chaotic ODE', type: 'ode', system: rossler(), source: 'dx/dt=-y-z; dy/dt=x+0.2y; dz/dt=0.2+z(x-5.7)' },
  { id: 'thomas', label: 'Thomas Attractor', family: 'Chaotic ODE', type: 'ode', system: { initial: [0.1, 0, 0], derivative: ([x, y, z]) => [Math.sin(y) - 0.208186 * x, Math.sin(z) - 0.208186 * y, Math.sin(x) - 0.208186 * z] }, source: 'dx/dt=sin(y)-0.208186x; dy/dt=sin(z)-0.208186y; dz/dt=sin(x)-0.208186z' },
  { id: 'halvorsen', label: 'Halvorsen Attractor', family: 'Chaotic ODE', type: 'ode', system: { initial: [-1.48, -1.51, 2.04], derivative: ([x, y, z]) => [-1.4 * x - 4 * y - 4 * z - y * y, -1.4 * y - 4 * z - 4 * x - z * z, -1.4 * z - 4 * x - 4 * y - x * x] }, source: 'dx/dt=-1.4x-4y-4z-y²; dy/dt=-1.4y-4z-4x-z²; dz/dt=-1.4z-4x-4y-x²' },
  { id: 'aizawa', label: 'Aizawa Attractor', family: 'Chaotic ODE', type: 'ode', system: { initial: [0.1, 0, 0], derivative: ([x, y, z]) => [(z - 0.7) * x - 3.5 * y, 3.5 * x + (z - 0.7) * y, 0.6 + 0.95 * z - z ** 3 / 3 - (x * x + y * y) * (1 + 0.25 * z) + 0.1 * z * x ** 3] }, source: 'dx/dt=(z-0.7)x-3.5y; dy/dt=3.5x+(z-0.7)y; dz/dt=0.6+0.95z-z³/3-(x²+y²)(1+0.25z)+0.1zx³' },
  { id: 'chen', label: 'Chen Attractor', family: 'Chaotic ODE', type: 'ode', system: { initial: [0.1, 0, 0], derivative: ([x, y, z]) => [35 * (y - x), (28 - 35) * x - x * z + 28 * y, x * y - 3 * z] }, source: 'dx/dt=35(y-x); dy/dt=-7x-xz+28y; dz/dt=xy-3z' },
  { id: 'chen-lee', label: 'Chen–Lee Attractor', family: 'Chaotic ODE', type: 'ode', system: { initial: [1, 1, 1], derivative: ([x, y, z]) => [5 * x - y * z, -10 * y + x * z, -3.8 * z + x * y / 3] }, source: 'dx/dt=5x-yz; dy/dt=-10y+xz; dz/dt=-3.8z+xy/3' },
  { id: 'chua', label: 'Chua Circuit', family: 'Chaotic ODE', type: 'ode', system: { initial: [0.2, 0, 0], derivative: ([x, y, z]) => { const f = -0.7 * x + 0.5 * (Math.abs(x + 1) - Math.abs(x - 1)); return [9 * (y - x - f), x - y + z, -14.286 * y]; } }, source: 'dx/dt=9(y-x-f(x)); dy/dt=x-y+z; dz/dt=-14.286y' },
  { id: 'sprott-l', label: 'Sprott L System', family: 'Chaotic ODE', type: 'ode', system: { initial: [0.1, 0.1, 0.1], derivative: ([x, y, z]) => [y + 0.9 * x * y + x * z, 1 - 0.9 * x * x + y * z, x - x * x - y * y] }, source: 'dx/dt=y+0.9xy+xz; dy/dt=1-0.9x²+yz; dz/dt=x-x²-y²' },
  { id: 'nose-hoover', label: 'Nose–Hoover Oscillator', family: 'Chaotic ODE', type: 'ode', system: { initial: [0.1, 0, 0], derivative: ([x, y, z]) => [y, -x + y * z, 1 - y * y] }, source: 'dx/dt=y; dy/dt=-x+yz; dz/dt=1-y²' },
  { id: 'three-body-lagrange', label: 'Three-body Lagrange Orbit', family: 'N-body ODE', type: 'ode', threeBody: true, source: 'Newton: d²rᵢ/dt² = Σⱼ≠ᵢ Gmⱼ(rⱼ-rᵢ)/|rⱼ-rᵢ|³; equal-mass rotating equilateral initial state' },
].filter((equation) => !new Set(['spherical-spiral', 'mobius-center', 'clifford-torus', 'spherical-harmonic', 'fermat-spiral', 'spiral-lattice', 'rolling-sphere', 'wavefront']).has(equation.id));

export function buildEquationTable(id, sampleCount = 2048) {
  const equation = equations.find((item) => item.id === id);
  if (!equation) throw new Error(`Unknown equation preset: ${id}`);
  const count = Math.max(128, Math.min(16384, Math.floor(sampleCount)));
  const points = new Array(count);
  if (equation.type === 'ode') {
    if (equation.threeBody) {
      const omega = Math.sqrt(3 / (Math.sqrt(3) ** 3));
      let state = [1, 0, 0, -0.5, Math.sqrt(3) / 2, 0, -0.5, -Math.sqrt(3) / 2, 0,
        0, omega, 0, -Math.sqrt(3) * omega / 2, -omega / 2, 0, Math.sqrt(3) * omega / 2, -omega / 2, 0];
      const derivative = (s) => {
        const out = new Array(18).fill(0);
        for (let body = 0; body < 3; body += 1) {
          const p = body * 3;
          out[p] = s[9 + p]; out[p + 1] = s[10 + p]; out[p + 2] = s[11 + p];
          for (let other = 0; other < 3; other += 1) {
            if (body === other) continue;
            const q = other * 3;
            const dx = s[q] - s[p]; const dy = s[q + 1] - s[p + 1]; const dz = s[q + 2] - s[p + 2];
            const radiusSq = Math.max(0.0001, dx * dx + dy * dy + dz * dz);
            const scale = 1 / (radiusSq * Math.sqrt(radiusSq));
            out[9 + p] += dx * scale; out[10 + p] += dy * scale; out[11 + p] += dz * scale;
          }
        }
        return out;
      };
      const dt = (8 * TAU / count);
      for (let index = 0; index < count; index += 1) {
        points[index] = { x: state[0], y: state[1], z: state[2] };
        state = rk4(state, derivative, dt);
      }
    } else {
      const { initial, derivative } = equation.system;
      let state = [...initial];
      const dt = equation.id === 'aizawa' ? 0.005 : equation.id === 'halvorsen' ? 0.0025 : 0.004;
      for (let index = 0; index < count; index += 1) {
        points[index] = { x: state[0], y: state[1], z: state[2] };
        state = rk4(state, derivative, dt);
        if (!state.every(Number.isFinite) || Math.max(...state.map(Math.abs)) > 1e5) throw new Error(`${equation.label} diverged; choose another preset.`);
      }
    }
  } else {
    for (let index = 0; index < count; index += 1) points[index] = equation.sample(index * TAU / count, 0, 0);
  }
  const peak = Math.max(0.000001, ...points.map((point) => Math.max(Math.abs(point.x), Math.abs(point.y), Math.abs(point.z || 0))));
  const scale = 0.84 / peak;
  const table = new Float32Array(count * 3);
  points.forEach((point, index) => {
    table[index * 3] = clamp(point.x * scale, -1, 1);
    table[index * 3 + 1] = clamp(point.y * scale, -1, 1);
    table[index * 3 + 2] = clamp((point.z || 0) * scale, -1, 1);
  });
  return table;
}

export const equationById = new Map(equations.map((equation) => [equation.id, equation]));
