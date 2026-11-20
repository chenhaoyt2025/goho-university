const plaitsJacks = [
  ["model", "MODEL", "input", 12.2, 75.1, "cv"], ["timbre_cv", "TIMBRE", "input", 31.2, 75.1, "cv"],
  ["fm", "FM", "input", 50, 75.1, "cv"], ["morph_cv", "MORPH", "input", 68.9, 75.1, "cv"],
  ["harmonics_cv", "HARMONICS", "input", 87.9, 75.1, "cv"], ["trig", "TRIG", "input", 12.2, 86.4, "gate"],
  ["level", "LEVEL", "input", 31.2, 86.4, "cv"], ["v_oct", "V/OCT", "input", 50, 86.4, "cv"],
  ["out", "OUT", "output", 68.9, 86.4, "audio"], ["aux", "AUX", "output", 87.9, 86.4, "audio"],
].map(([id, label, direction, x, y, kind]) => ({ id, label, direction, x, y, kind }));

const ringsJacks = [
  ["frequency_cv", "FREQUENCY", "input", 13.3, 75.1, "cv"], ["structure_cv", "STRUCTURE", "input", 31.6, 75.1, "cv"],
  ["brightness_cv", "BRIGHTNESS", "input", 50, 75.1, "cv"], ["damping_cv", "DAMPING", "input", 68.5, 75.1, "cv"],
  ["position_cv", "POSITION", "input", 86.6, 75.1, "cv"], ["strum", "STRUM", "input", 13.3, 86.4, "gate"],
  ["v_oct", "V/OCT", "input", 31.6, 86.4, "cv"], ["in", "IN", "input", 50, 86.4, "audio"],
  ["odd", "ODD", "output", 68.5, 86.4, "audio"], ["even", "EVEN", "output", 86.6, 86.4, "audio"],
].map(([id, label, direction, x, y, kind]) => ({ id, label, direction, x, y, kind }));

const cloudsJacks = [
  ["freeze", "FREEZE", "input", 9.95, 75.1, "gate"], ["trigger", "TRIG", "input", 25.97, 75.1, "gate"],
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
  ["position_cv", "POS", "input", 8, 80.4, "cv"], ["size_cv", "SIZE", "input", 19, 80.4, "cv"],
  ["v_oct", "V/OCT", "input", 30, 80.4, "cv"], ["density_cv", "DENS", "input", 41, 80.4, "cv"],
  ["shape_cv", "SHAPE", "input", 52, 80.4, "cv"], ["time_cv", "TIME", "input", 63, 80.4, "cv"],
  ["dry_wet_cv", "WET", "input", 74, 80.4, "cv"], ["reverb_cv", "REV", "input", 85, 80.4, "cv"],
  ["trigger", "TRIG", "input", 28, 83.2, "gate"], ["freeze", "FREEZE", "input", 72, 83.2, "gate"],
  ["in_l", "IN L", "input", 18.9, 86.1, "audio"], ["in_r", "IN R", "input", 31.1, 86.1, "audio"],
  ["out_l", "OUT L", "output", 69.2, 86.1, "audio"], ["out_r", "OUT R", "output", 81.2, 86.1, "audio"],
].map(([id, label, direction, x, y, kind]) => ({ id, label, direction, x, y, kind }));

const marblesJacks = [
  ["t_clock", "T CLOCK", "input", 9.8, 70.2, "gate"],
  ["x_clock", "X CLOCK", "input", 90.2, 70.2, "gate"],
  ["t1", "T1", "output", 11, 82.1, "gate"],
  ["t2", "T2", "output", 24, 82.1, "gate"],
  ["t3", "T3", "output", 37, 82.1, "gate"],
  ["y", "Y", "output", 51, 82.1, "cv"],
  ["x1", "X1", "output", 64, 82.1, "cv"],
  ["x2", "X2", "output", 77, 82.1, "cv"],
  ["x3", "X3", "output", 90, 82.1, "cv"],
].map(([id, label, direction, x, y, kind]) => ({ id, label, direction, x, y, kind }));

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
      { key: "harmonics_cv_amount", label: "Harmonics CV", x: 18, y: 62.7, size: "small" },
      { key: "timbre_cv_amount", label: "Timbre CV", x: 50, y: 62.7, size: "small" },
      { key: "morph_cv_amount", label: "Morph CV", x: 82, y: 62.7, size: "small" },
    ],
    staticKnobs: [],
    buttons: [],
    indicators: Array.from({ length: 16 }, (_, index) => ({
      x: index < 8 ? 42.6 : 57.4,
      y: 19.3 + (index % 8) * 3.3,
      size: "model-led", parameter: "engine", value: index,
      label: `Engine ${index + 1} LED`,
    })),
    jacks: plaitsJacks,
  },
  "mutable.rings": {
    hp: 14, title: "Rings", descriptor: "Resonator", asset: "rings.png", assetWidth: 1394,
    screws: [...screwPair(10.6), ...screwPair(89.5)],
    staticKnobs: [],
    knobs: [
      { key: "pitch", label: "Frequency", x: 26.7, y: 26, size: "large" },
      { key: "structure", label: "Structure", x: 73.5, y: 26, size: "large" },
      { key: "brightness", label: "Brightness", x: 16.4, y: 47.2, size: "small" },
      { key: "damping", label: "Damping", x: 50, y: 47.2, size: "small" },
      { key: "position", label: "Position", x: 83.6, y: 47.2, size: "small" },
      { key: "frequency_cv_amount", label: "Frequency CV", x: 13.3, y: 62.7, size: "small" },
      { key: "structure_cv_amount", label: "Structure CV", x: 31.6, y: 62.7, size: "small" },
      { key: "brightness_cv_amount", label: "Brightness CV", x: 50, y: 62.7, size: "small" },
      { key: "damping_cv_amount", label: "Damping CV", x: 68.5, y: 62.7, size: "small" },
      { key: "position_cv_amount", label: "Position CV", x: 86.6, y: 62.7, size: "small" },
    ],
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
  "mutable.marbles": {
    hp: 18, title: "GOHO Marbles", descriptor: "Random sampler", asset: "marbles.png", assetWidth: 8627, assetHeight: 12142,
    assetClipHeight: 0.92,
    screws: [],
    knobs: [
      { key: "deja_vu", label: "Deja Vu amount", x: 50, y: 17.2, size: "large" },
      { key: "t_rate", label: "T clock rate", x: 25.9, y: 27.2, size: "large" },
      { key: "x_spread", label: "X voltage spread", x: 74.5, y: 27.2, size: "large" },
      { key: "t_bias", label: "T gate bias", x: 10.3, y: 45.3, size: "small" },
      { key: "x_bias", label: "X voltage bias", x: 88.8, y: 45.3, size: "small" },
      { key: "t_jitter", label: "T clock jitter", x: 34.6, y: 57.2, size: "small" },
      { key: "x_steps", label: "X voltage steps", x: 65.4, y: 57.2, size: "small" },
    ],
    staticKnobs: [{ x: 50, y: 39.2, size: "large", label: "Loop length · fixed at 8 by the current Rack DSP" }],
    buttons: [
      { x: 7.7, y: 30.2, size: "button-small", label: "T gate distribution", action: { type: "cycle", parameter: "t_model" } },
      { x: 18, y: 13.8, size: "button-large", label: "T section Deja Vu enable" },
      { x: 82, y: 13.8, size: "button-large", label: "X section Deja Vu enable" },
      { x: 92.3, y: 30.2, size: "button-small", label: "X channel diversity", action: { type: "cycle", parameter: "x_control_mode" } },
      { x: 70.6, y: 46.8, size: "button-small", label: "X voltage range", action: { type: "cycle", parameter: "x_range" }, color: "amber" },
      { x: 50, y: 52.5, size: "button-small", label: "External CV processing mode" },
    ],
    indicators: [
      ...[
        { label: "T clock range · ÷4", color: "teal" },
        { label: "T clock range · ×1", color: "amber" },
        { label: "T clock range · ×4", color: "rose" },
      ].map((option, value) => ({
        x: 29.2, y: 25.6 + value * 2.8, size: "marbles-led", parameter: "t_range", value,
        label: option.label, color: option.color, selectable: true,
      })),
      ...[
        { label: "X voltage range · +2 V", color: "teal" },
        { label: "X voltage range · +5 V", color: "amber" },
        { label: "X voltage range · ±5 V", color: "rose" },
      ].map((option, value) => ({
        x: 70.6, y: 25.6 + value * 2.8, size: "marbles-led", parameter: "x_range", value,
        label: option.label, color: option.color, selectable: true,
      })),
    ],
    auxiliaryKnobs: [
      { key: "t_pulse_width", label: "T gate width" },
      { key: "t_pulse_width_std", label: "T gate width variation" },
      { key: "y_divider", label: "Y clock division" },
      { key: "y_spread", label: "Y voltage spread" },
      { key: "y_bias", label: "Y voltage bias" },
      { key: "y_steps", label: "Y voltage steps" },
    ],
    jacks: marblesJacks,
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
    auxiliaryKnobs: Object.freeze((design.auxiliaryKnobs || []).map(Object.freeze)),
    jacks: Object.freeze(design.jacks.map(Object.freeze)),
  }),
])));

export function modulePanelSvg(type, instanceId = "panel") {
  const design = PANEL_DESIGNS[type];
  if (!design) return "";
  const uid = String(instanceId).replace(/[^a-z0-9_-]/gi, "-");
  const assetHeight = design.assetHeight ?? 2530;
  const assetHref = design.assetPath ?? `./assets/mutable-panels/${design.asset}?v=goho-web-online-011`;
  const clip = Number.isFinite(design.assetClipHeight) ? `<defs><clipPath id="panel-art-clip-${uid}"><rect x="0" y="0" width="${design.assetWidth}" height="${Math.round(assetHeight * design.assetClipHeight)}" /></clipPath></defs>` : "";
  const clipAttribute = clip ? ` clip-path="url(#panel-art-clip-${uid})"` : "";
  return `<svg class="mutable-panel-art" viewBox="0 0 ${design.assetWidth} ${assetHeight}" preserveAspectRatio="none" role="img" aria-labelledby="panel-title-${uid}" focusable="false">
    <title id="panel-title-${uid}">${design.title} original panel artwork</title>
    ${clip}<image href="${assetHref}" x="0" y="0" width="${design.assetWidth}" height="${assetHeight}" preserveAspectRatio="none"${clipAttribute} />
  </svg>`;
}

export function modulePanelControlLayout(type) {
  return PANEL_DESIGNS[type] || null;
}
