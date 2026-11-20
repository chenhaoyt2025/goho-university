const plaitsJacks = [
  ["model", "MODEL", "input", 12.2, 75.1, "cv"], ["timbre_cv", "TIMBRE", "input", 31.2, 75.1, "cv"],
  ["fm", "FM", "input", 50, 75.1, "cv"], ["morph_cv", "MORPH", "input", 68.9, 75.1, "cv"],
  ["harmonics_cv", "HARMONICS", "input", 87.9, 75.1, "cv"], ["trig", "TRIG", "input", 12.2, 86.4, "cv"],
  ["level", "LEVEL", "input", 31.2, 86.4, "cv"], ["v_oct", "V/OCT", "input", 50, 86.4, "cv"],
  ["out", "OUT", "output", 68.9, 86.4, "audio"], ["aux", "AUX", "output", 87.9, 86.4, "audio"],
].map(([id, label, direction, x, y, kind]) => ({ id, label, direction, x, y, kind }));

const ringsJacks = [
  ["frequency_cv", "FREQUENCY", "input", 13.3, 75.1, "cv"], ["structure_cv", "STRUCTURE", "input", 31.6, 75.1, "cv"],
  ["brightness_cv", "BRIGHTNESS", "input", 50, 75.1, "cv"], ["damping_cv", "DAMPING", "input", 68.5, 75.1, "cv"],
  ["position_cv", "POSITION", "input", 86.6, 75.1, "cv"], ["strum", "STRUM", "input", 13.3, 86.4, "cv"],
  ["v_oct", "V/OCT", "input", 31.6, 86.4, "cv"], ["in", "IN", "input", 50, 86.4, "audio"],
  ["odd", "ODD", "output", 68.5, 86.4, "audio"], ["even", "EVEN", "output", 86.6, 86.4, "audio"],
].map(([id, label, direction, x, y, kind]) => ({ id, label, direction, x, y, kind }));

const cloudsJacks = [
  ["freeze", "FREEZE", "input", 9.95, 75.1, "cv"], ["trigger", "TRIG", "input", 25.97, 75.1, "cv"],
  ["position_cv", "POS", "input", 42, 75.1, "cv"], ["size_cv", "SIZE", "input", 57.95, 75.1, "cv"],
  ["v_oct", "V/OCT", "input", 73.9, 75.1, "cv"], ["blend_cv", "BLEND", "input", 89.9, 75.1, "cv"],
  ["in_l", "IN L", "input", 9.95, 86.4, "audio"], ["in_r", "IN R", "input", 25.97, 86.4, "audio"],
  ["density_cv", "DENS", "input", 42, 86.4, "cv"], ["texture_cv", "TEXT", "input", 57.95, 86.4, "cv"],
  ["out_l", "OUT L", "output", 73.9, 86.4, "audio"], ["out_r", "OUT R", "output", 89.9, 86.4, "audio"],
].map(([id, label, direction, x, y, kind]) => ({ id, label, direction, x, y, kind }));

const warpsJacks = [
  ["carrier_level_cv", "LEVEL 1", "input", 14, 75.1, "cv"], ["modulator_level_cv", "LEVEL 2", "input", 38, 75.1, "cv"],
  ["algorithm_cv", "ALGO", "input", 62, 75.1, "cv"], ["timbre_cv", "TIMBRE", "input", 86, 75.1, "cv"],
  ["carrier", "IN 1", "input", 14, 86.4, "audio"], ["modulator", "IN 2", "input", 38, 86.4, "audio"],
  ["out", "OUT", "output", 62, 86.4, "audio"], ["aux", "AUX", "output", 86, 86.4, "audio"],
].map(([id, label, direction, x, y, kind]) => ({ id, label, direction, x, y, kind }));

const giftJacks = [
  ["in_l", "IN L", "input", 18.9, 86.1], ["in_r", "IN R", "input", 31.1, 86.1],
  ["out_l", "OUT L", "output", 69.2, 86.1], ["out_r", "OUT R", "output", 81.2, 86.1],
].map(([id, label, direction, x, y]) => ({ id, label, direction, x, y, kind: "audio" }));

const screwPair = (x) => [
  { x, y: 2.3 },
  { x, y: 97.6 },
];

const definitions = {
  "mutable.plaits": {
    hp: 12, title: "Plaits", descriptor: "Macro oscillator", asset: "plaits.png", assetWidth: 1193,
    screws: [...screwPair(12.4), ...screwPair(87.8)],
    knobs: [
      { key: "pitch", label: "Frequency", x: 20.2, y: 22.7, size: "large" },
      { key: "harmonics", label: "Harmonics", x: 79.8, y: 22.7, size: "large" },
      { key: "timbre", label: "Timbre", x: 18, y: 43.9, size: "small" },
      { key: "morph", label: "Morph", x: 82, y: 43.9, size: "small" },
    ],
    staticKnobs: [18, 50, 82].map((x) => ({ x, y: 62.7, size: "small", label: "CV attenuverter" })),
    buttons: [],
    indicators: Array.from({ length: 8 }, (_, index) => ({ x: 50, y: 19.2 + index * 4.2, size: "model-led" })),
    jacks: plaitsJacks,
  },
  "mutable.rings": {
    hp: 14, title: "Rings", descriptor: "Resonator", asset: "rings.png", assetWidth: 1394,
    screws: [...screwPair(10.6), ...screwPair(89.5)],
    knobs: [
      { key: "pitch", label: "Frequency", x: 26.7, y: 26, size: "large" },
      { key: "structure", label: "Structure", x: 73.5, y: 26, size: "large" },
      { key: "brightness", label: "Brightness", x: 16.4, y: 47.2, size: "small" },
      { key: "damping", label: "Damping", x: 50, y: 47.2, size: "small" },
      { key: "position", label: "Position", x: 83.6, y: 47.2, size: "small" },
    ],
    staticKnobs: [13.3, 31.6, 50, 68.5, 86.6].map((x) => ({ x, y: 62.7, size: "small", label: "CV attenuverter" })),
    buttons: [
      { x: 10.5, y: 12.5, size: "button-large", label: "Polyphony selector", action: { type: "cycle", parameter: "polyphony" } },
      { x: 19.5, y: 12.5, size: "button-small", label: "Resonator model selector", action: { type: "cycle", parameter: "model" } },
      { x: 37.2, y: 12.5, size: "button-small", label: "Mode control" },
      { x: 74, y: 12.5, size: "button-small", label: "Mode control" },
      { x: 80.5, y: 12.5, size: "button-small", label: "Mode control" },
      { x: 89.5, y: 12.5, size: "button-large", label: "Resonator selector" },
    ],
    indicators: [
      { x: 37.2, y: 12.5, size: "small-led" }, { x: 74, y: 12.5, size: "small-led" },
      { x: 80.5, y: 12.5, size: "small-led" },
    ],
    jacks: ringsJacks,
  },
  "mutable.clouds": {
    hp: 18, title: "Clouds", descriptor: "Texture synthesizer", asset: "clouds.png", assetWidth: 1798,
    screws: [...screwPair(8.2), ...screwPair(91.6)],
    knobs: [
      { key: "position", label: "Position", x: 19.7, y: 31.6, size: "large" },
      { key: "size", label: "Size", x: 50.3, y: 31.6, size: "large" },
      { key: "pitch", label: "Pitch", x: 80.2, y: 31.6, size: "large" },
      { key: "density", label: "Density", x: 42, y: 53.3, size: "small" },
      { key: "texture", label: "Texture", x: 62.1, y: 53.3, size: "small" },
      { key: "blend", label: "Blend", x: 86.5, y: 53.3, size: "small" },
    ],
    staticKnobs: [{ x: 13.5, y: 53.3, size: "small", label: "Input gain · not exposed by Rack 010 ABI" }],
    buttons: [
      { x: 10, y: 15.2, size: "button-large", label: "Freeze", action: { type: "toggle", parameter: "freeze" } },
      { x: 32.4, y: 15.2, size: "button-small", label: "Blend parameter / quality" },
      { x: 44, y: 15.2, size: "button-small", label: "Granular mode", action: { type: "set", parameter: "mode", value: 0 } },
      { x: 55.7, y: 15.2, size: "button-small", label: "Looping delay mode", action: { type: "set", parameter: "mode", value: 1 } },
      { x: 67.3, y: 15.2, size: "button-small", label: "Spectral mode", action: { type: "set", parameter: "mode", value: 2 } },
      { x: 80.7, y: 15.2, size: "button-small", label: "Spectral looping mode", action: { type: "set", parameter: "mode", value: 3 } },
      { x: 91.4, y: 15.2, size: "button-large", label: "Load / Save" },
    ],
    indicators: [
      { x: 32.4, y: 10.9, size: "small-led" }, { x: 44, y: 10.9, size: "small-led" },
      { x: 55.7, y: 10.9, size: "small-led" }, { x: 67.3, y: 10.9, size: "small-led" },
      { x: 80.7, y: 10.9, size: "small-led" },
      { x: 91.4, y: 10.9, size: "small-led" },
    ],
    jacks: cloudsJacks,
  },
  "mutable.warps": {
    hp: 10, title: "Warps", descriptor: "Meta-modulator", asset: "warps.png", assetWidth: 996,
    screws: [...screwPair(14.8), ...screwPair(85.3)],
    knobs: [
      { key: "algorithm", label: "Algorithm", x: 49.9, y: 26, size: "large" },
      { key: "timbre", label: "Timbre", x: 76.3, y: 50.9, size: "large" },
      { key: "carrier_level", label: "Level 1", x: 16, y: 58.6, size: "small" },
      { key: "modulator_level", label: "Level 2", x: 41.7, y: 58.6, size: "small" },
    ],
    staticKnobs: [],
    buttons: [{ x: 14, y: 50, size: "button-small", label: "Carrier shape", action: { type: "cycle", parameter: "carrier_shape" } }],
    indicators: [{ x: 49.9, y: 18.5, size: "led-large" }, { x: 14, y: 45, size: "led-medium" }],
    jacks: warpsJacks,
  },
  "mutable.beads": {
    hp: 18, title: "GOHO GIFT · Beads", descriptor: "Granular processor",
    asset: "GIFT.png", assetPath: "../../assets/images/GIFT.png?v=goho-web-online-011-gift-knobs-r01", assetWidth: 1086, assetHeight: 1448,
    screws: [],
    knobs: [
      { key: "freq", label: "FREQ", x: 19, y: 15.2, size: "large", diameter: 91 },
      { key: "tone", label: "TONE", x: 27.2, y: 28.7, size: "large", diameter: 124 },
      { key: "env", label: "ENV", x: 49.4, y: 32.5, size: "large", diameter: 104 },
      { key: "position", label: "POS", x: 33.4, y: 45.1, size: "large", diameter: 112 },
      { key: "size", label: "SIZE", x: 54.9, y: 48.7, size: "large", diameter: 105 },
      { key: "density", label: "DENS", x: 49.7, y: 65, size: "large", diameter: 166 },
      { key: "t1", label: "T1", x: 64.8, y: 26.2, size: "small", diameter: 69 },
      { key: "wet_dry", label: "W/D", x: 70.9, y: 41.3, size: "small", diameter: 70 },
      { key: "width", label: "WIDTH", x: 18.4, y: 48.1, size: "small", diameter: 69 },
      { key: "t2", label: "T2", x: 81.2, y: 54, size: "small", diameter: 65 },
      { key: "feedback", label: "FB", x: 81.3, y: 64.3, size: "small", diameter: 67 },
      { key: "reverb", label: "REVB", x: 81.2, y: 74.6, size: "small", diameter: 69 },
    ],
    staticKnobs: [],
    buttons: [
      { x: 43.7, y: 86.1, size: "button-large", label: "Freeze", action: { type: "toggle", parameter: "freeze" } },
      { x: 56.2, y: 86.1, size: "button-large", label: "Seed / trigger", action: { type: "trigger" } },
      { x: 35, y: 63.9, size: "button-small", label: "Media quality", action: { type: "cycle", parameter: "media" } },
      { x: 64.9, y: 63.9, size: "button-small", label: "Assign", action: null },
    ],
    indicators: [],
    jacks: giftJacks,
  },
};

export const PANEL_DESIGNS = Object.freeze(Object.fromEntries(Object.entries(definitions).map(([type, design]) => [
  type,
  Object.freeze({
    ...design,
    screws: Object.freeze(design.screws),
    knobs: Object.freeze(design.knobs.map(Object.freeze)),
    staticKnobs: Object.freeze(design.staticKnobs.map(Object.freeze)),
    buttons: Object.freeze(design.buttons.map(Object.freeze)),
    indicators: Object.freeze(design.indicators.map(Object.freeze)),
    jacks: Object.freeze(design.jacks.map(Object.freeze)),
  }),
])));

export function modulePanelSvg(type, instanceId = "panel") {
  const design = PANEL_DESIGNS[type];
  if (!design) return "";
  const uid = String(instanceId).replace(/[^a-z0-9_-]/gi, "-");
  const assetHeight = design.assetHeight ?? 2530;
  const assetHref = design.assetPath ?? `./assets/mutable-panels/${design.asset}?v=goho-web-online-011`;
  return `<svg class="mutable-panel-art" viewBox="0 0 ${design.assetWidth} ${assetHeight}" preserveAspectRatio="none" role="img" aria-labelledby="panel-title-${uid}" focusable="false">
    <title id="panel-title-${uid}">${design.title} original panel artwork</title>
    <image href="${assetHref}" x="0" y="0" width="${design.assetWidth}" height="${assetHeight}" preserveAspectRatio="none" />
  </svg>`;
}

export function modulePanelControlLayout(type) {
  return PANEL_DESIGNS[type] || null;
}
