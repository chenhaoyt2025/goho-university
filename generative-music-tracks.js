// One step is a sixteenth note. Bar functions are shared by playback and WAV rendering.
export const tracks = [
  {
    id: 'iron-relay', title: 'Iron Relay', genre: 'Techno', bpm: 132, bars: 32,
    key: 'C♯ minor', color: '#ef704f', seed: 1791, level: 0.91, room: 1.35, echo: 3,
    description: '硬朗四拍、金属 FM 切分和低鼓滚奏。',
    arrange(s, bar) {
      const breakdown = bar >= 16 && bar < 20;
      const full = bar >= 4 && !breakdown;
      const lift = bar >= 20 && bar < 28;
      const root = [37, 37, 37, 35][bar % 4];
      if (!breakdown) s.hits('kick', [0, 4, 8, 12], 0.95);
      if (full) {
        s.hits('metal', [2, 6, 10, 14], 0.68);
        s.hits('clap', [4, 12], 0.65);
        for (const step of [3, 7, 11, 15]) s.drum('tom', step, 0.45, root);
      }
      for (const [step, offset] of [[1, 0], [6, 12], [9, 0], [14, 7]]) {
        if (bar >= 2 || step === 9) {
          s.tone(step, root + 12 + offset, 0.85, 'alloy', {
            cutoff: 1100 + bar % 8 * 250, echo: breakdown ? 0.5 : 0.22,
            pan: step < 8 ? -0.28 : 0.28,
          });
        }
      }
      if (lift) {
        for (const step of [0, 5, 10]) s.tone(step, 73 + (step === 10 ? 2 : 0), 0.7, 'alloy', { gain: 0.09, fm: 3.25 });
      }
      if (bar % 8 === 7 && bar !== 31) s.sweep(12, 4, 550, 6100, 0.075);
      if (bar === 31) s.hits('tom', [13, 14, 15], 0.55);
    },
  },
  {
    id: 'tidal-glass', title: 'Tidal Glass', genre: 'Ambience', bpm: 67, bars: 16,
    key: 'E Lydian', color: '#80c9bc', seed: 2417, level: 1.27, room: 4.2, echo: 6,
    description: '缓慢叠合的泛音、风声与零星的玻璃音。',
    arrange(s, bar) {
      const chords = [[40, 59, 63, 66, 70], [37, 56, 59, 63, 66],
        [42, 54, 61, 64, 68], [35, 57, 61, 63, 66]];
      const chord = chords[Math.floor(bar / 2) % 4];
      if (bar % 2 === 0) {
        s.tone(0, chord[0], 28, 'sub', { gain: 0.14, attack: 2.3, release: 2.5 });
        chord.slice(1).forEach((note, i) => {
          s.tone(i * 1.8, note, 26, 'haze', {
            attack: 2.4 + i * 0.55, cutoff: 850 + i * 240, endCutoff: 450 + i * 155, pan: (i - 1.5) * 0.45,
          });
        });
      }
      if (bar % 4 === 1) s.sweep(2, 13, 650, 2400, 0.025);
      for (const step of [3, 10, 14]) {
        if (s.random() < 0.41) {
          const note = chord[1 + Math.floor(s.random() * 4)] + 12;
          s.tone(step + s.random(), note, 3.4, 'glass', { gain: 0.065, pan: s.random() * 1.6 - 0.8 });
        }
      }
    },
  },
  {
    id: 'small-hours', title: 'Small Hours', genre: 'Minimal', bpm: 112, bars: 24,
    key: 'A Dorian', color: '#dbc088', seed: 3917, level: 1.02, room: 1.1, echo: 5, swing: 0.19,
    description: '带摇摆的轻鼓点，和留出空拍的三音短句。',
    arrange(s, bar) {
      s.hits('softKick', bar % 4 === 3 ? [0, 10] : [0, 8], 0.8);
      s.hits('rim', [5, 13], 0.57);
      if (bar >= 2) s.hits('hat', [2, 7, 11, 14], 0.38);
      s.tone(2, bar % 8 > 5 ? 43 : 45, 2.6, 'sub', { gain: 0.25 });
      if (bar % 2 === 0) s.tone(11, 52, 1.5, 'sub', { gain: 0.22 });
      const phrase = bar % 4 < 2 ? [[3, 69], [9, 72], [15, 66]] : [[1, 64], [6, 69], [12, 67]];
      for (const [step, note] of phrase) {
        if (bar !== 0 && bar !== 12 && (step < 12 || s.random() > 0.25)) {
          s.tone(step, note, 0.95, 'wood', { pan: step < 8 ? 0.35 : -0.42 });
        }
      }
      if (bar >= 16 && bar < 22) s.tone(7, 76, 1.2, 'wood', { gain: 0.075, echo: 0.42 });
    },
  },
  {
    id: 'afterimage', title: 'Afterimage', genre: 'Trance', bpm: 140, bars: 32,
    key: 'B minor', color: '#a7a5fa', seed: 4471, level: 0.88, room: 2.6, echo: 3,
    description: '持续推进的十六分贝斯与上扬琶音，经过间奏再回归。',
    arrange(s, bar) {
      const roots = [35, 31, 38, 33];
      const chords = [[59, 62, 66, 73], [59, 62, 67, 69], [57, 62, 66, 69], [57, 61, 64, 71]];
      const change = Math.floor(bar / 2) % 4;
      const chord = chords[change];
      const breakdown = bar >= 12 && bar < 20;
      if (!breakdown) {
        s.hits('kick', [0, 4, 8, 12], 0.85);
        s.hits('hat', [2, 6, 10, 14], 0.62);
        if (bar >= 4) s.hits('clap', [4, 12], 0.8);
        for (const step of [1, 2, 3, 5, 6, 7, 9, 10, 11, 13, 14, 15]) {
          s.tone(step, roots[change] + (step % 4 === 3 ? 12 : 0), 0.82, 'pulseBass', { gain: step % 2 ? 0.17 : 0.23 });
        }
      }
      const arp = [0, 1, 2, 3, 1, 2, 3, 2];
      for (let i = 0; i < arp.length; i++) {
        if (bar >= 2 || i % 2 === 0) {
          s.tone(i * 2, chord[arp[i]] + 12, 1.28, 'ray', {
            cutoff: 1600 + (breakdown ? (bar - 12) * 420 : 1900), pan: i % 2 ? 0.3 : -0.3,
          });
        }
      }
      if (breakdown) s.chord(0, chord, 16, 'velvet', { gain: 0.048, attack: 0.26 });
      if (bar >= 20 && bar < 28) {
        const melody = [[78, 81], [83, 85], [81, 78], [76, 73]][(bar - 20) % 4];
        s.tone(0, melody[0], 6, 'anthem');
        s.tone(8, melody[1], 5, 'anthem');
      }
      if ([11, 19, 27].includes(bar)) s.sweep(0, 16, 400, 9500, 0.12);
    },
  },
  {
    id: 'packet-loss', title: 'Packet Loss', genre: 'Glitch', bpm: 108, bars: 24,
    key: 'G Phrygian', color: '#f28ba6', seed: 5711, level: 1.04, room: 0.85, echo: 2.5,
    description: '碎鼓、变速噪声和突然重触发的数字短音。',
    arrange(s, bar) {
      const spaced = bar >= 8 && bar < 12;
      s.hits('softKick', spaced ? [0] : bar % 2 ? [0, 6, 11] : [0, 7, 10], 0.91);
      if (!spaced) s.hits('snare', [4, 12], 0.65);
      const notes = [55, 56, 60, 65, 68, 79];
      for (const step of [1, 2.5, 5, 8.5, 9, 13, 14.5]) {
        if (s.random() < (spaced ? 0.44 : 0.72)) {
          const note = notes[Math.floor(s.random() * notes.length)];
          const repeats = 1 + Math.floor(s.random() * 4);
          const pan = s.random() * 1.5 - 0.75;
          for (let i = 0; i < repeats; i++) {
            s.tone(step + i * 0.21, note + (i === 3 ? 12 : 0), 0.17, 'chip', { gain: 0.16 / (1 + i * 0.36), pan });
            s.drum('bit', step + i * 0.21, 0.7 / (1 + i * 0.28), 33 + note % 12);
          }
        }
      }
      if (bar % 2 === 0) s.tone(7, 31, 2.8, 'pulseBass', { cutoff: 210, gain: 0.2 });
      if (bar >= 16) s.tone(11.5, 43 + (bar % 4 === 2 ? 1 : 0), 1.4, 'chip', { cutoff: 680, gain: 0.15 });
    },
  },
  {
    id: 'night-courier', title: 'Night Courier', genre: 'Drum and Bass', bpm: 174, bars: 32,
    key: 'F♯ minor', color: '#b1db73', seed: 6521, level: 0.9, room: 1.45, echo: 3,
    description: '高速断拍、军鼓鬼音和分层 Reese 贝斯。',
    arrange(s, bar) {
      const breakdown = bar >= 12 && bar < 16;
      const root = [30, 30, 33, 28][Math.floor(bar / 2) % 4];
      if (!breakdown) {
        s.hits('shortKick', bar % 4 === 3 ? [0, 7, 10, 15] : [0, 10], 0.97);
        s.hits('snare', [4, 12], 1.0);
        s.hits('rim', bar % 2 ? [6, 9, 14.5] : [3.5, 9, 14], 0.69);
        s.hits('metal', [2, 6, 10, 14], 0.46);
        for (const step of [1, 3, 5, 7, 9, 11, 13, 15]) {
          s.drum('hat', step + 0.08, 0.35 + s.random() * 0.17);
        }
        for (const [step, offset, length] of [[0, 0, 3], [5, 0, 4], [10, 7, 1.8], [13, 0, 2.6]]) {
          s.tone(step, root + offset, length, 'sub', { gain: 0.27, attack: 0.014 });
          if (bar >= 4) s.tone(step, root + offset + 12, length, 'reese', { cutoff: 460 + bar % 4 * 160 });
        }
      }
      if (breakdown || bar % 4 < 2) {
        s.chord(0, [54, 57, 61, 68].map((note) => note + (root - 30)), breakdown ? 14 : 5, 'velvet', {
          gain: breakdown ? 0.052 : 0.032, attack: 0.22,
        });
      }
      if (bar === 15 || bar === 23) {
        s.sweep(2, 14, 260, 7700, 0.09);
        s.hits('snare', [11, 12, 13, 14, 15, 15.5], 0.57);
      }
    },
  },
  {
    id: 'voltage-club', title: 'Voltage Club', genre: 'Electro House', bpm: 128, bars: 24,
    key: 'G minor', color: '#faa763', seed: 7393, level: 0.87, room: 1.25, echo: 3,
    description: '四拍鼓点、弹跳低音和问答式的电声钩子。',
    arrange(s, bar) {
      const breakBar = bar >= 8 && bar < 12;
      if (!breakBar) {
        s.hits('kick', [0, 4, 8, 12], 1);
        s.hits('clap', [4, 12], 0.95);
        s.hits('metal', [2, 6, 10, 14], 0.59);
        const root = [31, 31, 34, 29][bar % 4];
        for (const [step, offset, length] of [[1, 0, 2], [5, 0, 0.75], [7, 12, 0.75], [9, 0, 2.1], [13, 7, 1.5]]) {
          s.tone(step, root + offset, length, 'rubber', { cutoff: 780 + offset * 67 });
          s.tone(step, root + offset, length, 'sub', { gain: 0.14 });
        }
      }
      const call = bar % 2 === 0 ? [[2, 67], [5, 70], [9, 74], [11, 72]] : [[0, 65], [3, 67], [8, 62], [14, 65]];
      if (bar >= 2) {
        for (const [step, note] of call) s.tone(step, note, 1.65, 'laser', { cutoff: breakBar ? 1150 : 3400 });
      }
      if (bar >= 12 && bar < 20) s.chord(6, [55, 58, 62], 1.4, 'dub', { gain: 0.07, cutoff: 2300 });
      if (bar === 11 || bar === 19) s.sweep(8, 8, 700, 8100, 0.12);
    },
  },
  {
    id: 'concrete-loop', title: 'Concrete Loop', genre: 'Minimal Techno', bpm: 126, bars: 32,
    key: 'D minor', color: '#81b7ed', seed: 8011, level: 0.93, room: 2.5, echo: 3,
    description: '深沉四拍与反复出现的窄滤波和弦，变化藏在回声里。',
    arrange(s, bar) {
      const stripped = bar >= 16 && bar < 20;
      if (!stripped) s.hits('deepKick', [0, 4, 8, 12], 0.96);
      if (bar >= 2) s.hits('hat', [2, 6, 10, 14], stripped ? 0.35 : 0.59);
      if (bar >= 8 && !stripped) s.hits('rim', [4, 12], 0.48);
      if (!stripped) {
        for (const step of [2, 6, 10, 14]) s.tone(step, 38, 1.6, 'sub', { gain: 0.18 });
      }
      const chord = bar % 8 === 7 ? [50, 57, 60, 64] : [50, 53, 57, 60];
      const cutoff = 470 + 430 * (1 - Math.cos(bar * Math.PI / 8));
      for (const step of bar % 4 === 3 ? [3, 9, 13] : [3, 11]) {
        s.chord(step, chord, 1.15, 'dub', {
          cutoff, echo: stripped ? 0.72 : 0.48, pan: step < 8 ? -0.28 : 0.22,
        });
      }
      if (bar >= 20 && s.random() > 0.6) s.tone(13, 74, 1.1, 'wood', { gain: 0.07, echo: 0.63, pan: 0.54 });
    },
  },
  {
    id: 'soft-landing', title: 'Soft Landing', genre: 'Future Bass', bpm: 150, bars: 32,
    key: 'B♭ major', color: '#ed91e1', seed: 9161, level: 0.84, room: 2.25, echo: 3,
    description: '半拍重鼓、门控宽声场和弦和短促的合成器旋律。',
    arrange(s, bar) {
      const roots = [31, 27, 34, 29];
      const chords = [[58, 62, 65, 67], [55, 58, 62, 65], [57, 60, 62, 65], [57, 60, 65, 67]];
      const change = bar % 4;
      const drop = (bar >= 8 && bar < 16) || bar >= 20;
      if (drop) {
        s.hits('shortKick', change % 2 ? [0, 5, 11, 14] : [0, 6, 12], 0.96);
        s.hits('clap', [8], 1.0);
        s.hits('snare', [8], 0.82);
        s.hits('hat', [2, 5, 7, 10, 13, 14.5, 15], 0.61);
        const rhythm = change % 2 ? [[0.65, 2.8], [5.5, 2], [9, 2], [12.5, 2.75]]
          : [[0.7, 3.6], [5.5, 1.5], [9, 1.7], [12.5, 3.1]];
        for (const [step, length] of rhythm) {
          s.chord(step, chords[change], length, 'stack', { cutoff: 3000 + s.random() * 3700, width: 0.82 });
          s.tone(step, roots[change], length, 'sub', { gain: 0.31, attack: 0.035 });
        }
        if (bar >= 24) s.tone(10.5, [82, 79, 77, 81][change], 2.4, 'vowel', { gain: 0.13 });
      } else {
        s.chord(0, chords[change], 14, 'velvet', { gain: 0.063 });
        s.tone(3, [74, 77, 79, 72][change], 3.4, 'glass', { gain: 0.12 });
        if (bar >= 4 && bar < 8) s.hits('rim', [4, 8, 12], 0.5);
      }
      if (bar === 7 || bar === 19) s.sweep(0, 16, 380, 9000, 0.105);
    },
  },
  {
    id: 'paper-constellations', title: 'Paper Constellations', genre: 'Melodic Ambience', bpm: 74, bars: 24,
    key: 'C major', color: '#dfbd98', seed: 10007, level: 1.15, room: 3.5, echo: 6,
    description: '八小节旋律、交错的分解和弦和缓慢消散的尾音。',
    arrange(s, bar) {
      const bass = [48, 45, 41, 43];
      const chords = [[55, 60, 64, 67], [52, 57, 60, 64], [53, 57, 60, 67], [55, 59, 62, 65]];
      const change = Math.floor(bar / 2) % 4;
      const chord = chords[change];
      const melody = [
        [[0, 76, 4], [6, 79, 3], [11, 81, 4]], [[1, 79, 5], [9, 76, 3], [13, 74, 2]],
        [[0, 72, 4], [7, 76, 3], [12, 79, 3]], [[2, 81, 4], [8, 84, 5]],
        [[0, 79, 5], [7, 77, 3], [12, 76, 3]], [[0, 72, 7], [10, 69, 3]],
        [[1, 71, 4], [7, 74, 3], [12, 77, 4]], [[0, 76, 6], [9, 74, 4], [14, 71, 2]],
      ];
      if (bar % 2 === 0) {
        s.tone(0, bass[change] - 12, 29, 'sub', { gain: 0.12, attack: 0.85, release: 1.5 });
        s.chord(0, chord, 27, 'velvet', { gain: 0.041, attack: 0.9, release: 2.25, width: 0.72 });
      }
      const arpeggio = bar % 2 ? [1, 0, 2, 1] : [0, 2, 1, 3];
      arpeggio.forEach((i, n) => {
        s.tone(n * 4 + 0.4 + s.random() * 0.25, chord[i], 3.7, 'keys', { gain: 0.105, pan: n % 2 ? -0.35 : 0.28 });
      });
      if (bar >= 4 || bar < 2) {
        for (const [step, note, length] of melody[bar % 8]) {
          s.tone(step, note, length, 'keys', { gain: 0.17, pan: 0.1 });
          if (bar >= 16) s.tone(step + 0.5, note - 12, length, 'glass', { gain: 0.049, pan: -0.47 });
        }
      }
    },
  },
];

// Each score is synthesized into the final stereo PCM signal: x(t) becomes left and y(t) becomes right; the scope draws no separate art layer.
const xyPatterns = {
  'iron-relay': {
    name: 'FERROUS SPIROGRAPH', formula: 'Seven/six harmonic spirograph with metallic high-order interference.', hue: 18,
    sample(angle, motion, beat, strand = 0) {
      const t = angle + motion * 0.17 + strand * 0.021;
      const twist = 0.12 * Math.sin(motion * 0.31) + beat * 0.08;
      return {
        x: 0.68 * Math.sin(7 * t + twist) + 0.22 * Math.sin(19 * t - motion * 0.12) + 0.08 * Math.sin(31 * t),
        y: 0.70 * Math.sin(6 * t - twist) + 0.20 * Math.sin(17 * t + motion * 0.1) + 0.07 * Math.cos(29 * t),
      };
    },
  },
  'tidal-glass': {
    name: 'TIDAL ROSE / INTERFERENCE', formula: 'Five-petal rose curve with slowly drifting harmonic radius.', hue: 166,
    sample(angle, motion, beat, strand = 0) {
      const t = angle + strand * 0.014;
      const petals = 5 + Math.sin(motion * 0.09) * 0.45;
      const radius = 0.66 + 0.19 * Math.cos(petals * t + motion * 0.13) + 0.07 * Math.sin(13 * t - motion * 0.08);
      return { x: radius * Math.cos(t + motion * 0.04), y: radius * Math.sin(t) + beat * 0.035 * Math.sin(3 * t) };
    },
  },
  'small-hours': {
    name: 'SOFT SUPERELLIPSE', formula: 'Rounded superellipse whose exponent breathes with the phrase.', hue: 42,
    sample(angle, motion, beat, strand = 0) {
      const t = angle + motion * 0.08 + strand * 0.012;
      const power = 0.72 + 0.13 * Math.sin(motion * 0.12) + beat * 0.05;
      return { x: Math.sign(Math.cos(t)) * Math.pow(Math.abs(Math.cos(t)), power), y: Math.sign(Math.sin(t * 1.5 + 0.08)) * Math.pow(Math.abs(Math.sin(t * 1.5 + 0.08)), power) * 0.86 };
    },
  },
  'afterimage': {
    name: 'AFTERIMAGE HEART ORBIT', formula: 'Parametric heart contour woven with a second orbit.', hue: 255,
    sample(angle, motion, beat, strand = 0) {
      const t = angle + motion * 0.1 + strand * 0.018;
      const pulse = 1 + beat * 0.12 + 0.04 * Math.sin(motion * 0.2);
      const heartX = 16 * Math.pow(Math.sin(t), 3) / 18;
      const heartY = (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) / 18;
      return { x: heartX * pulse * 0.76 + 0.12 * Math.sin(9 * t + motion * 0.3), y: heartY * pulse * 0.76 + 0.13 * Math.cos(8 * t - motion * 0.22) };
    },
  },
  'packet-loss': {
    name: 'PACKET FRACTAL / FOLDED LATTICE', formula: 'Nested 3×/9×/27×/81× sine folds form a bounded fractal-like lattice.', hue: 285,
    sample(angle, motion, beat, strand = 0) {
      const t = angle + strand * 0.01;
      const fold = Math.sin(3 * t + motion * 0.2) + 0.48 * Math.sin(9 * t - motion * 0.37) + 0.22 * Math.sin(27 * t + motion * 0.61) + 0.1 * Math.sin(81 * t - motion * 0.17);
      const cross = Math.cos(4 * t - motion * 0.14) + 0.4 * Math.cos(12 * t + motion * 0.29) + 0.18 * Math.sin(36 * t + motion * 0.53);
      return { x: Math.tanh(fold * (1.05 + beat * 0.13)) * 0.88, y: Math.tanh(cross * 0.92) * 0.88 };
    },
  },
  'night-courier': {
    name: 'NOCTURNAL BUTTERFLY', formula: 'Butterfly curve with phrase-shifted satellite wings.', hue: 205,
    sample(angle, motion, beat, strand = 0) {
      const t = angle * 2 + motion * 0.06 + strand * 0.013;
      const wing = Math.exp(Math.cos(t)) - 2 * Math.cos(4 * t) - Math.pow(Math.sin(t / 12), 5);
      const scale = 0.18 + beat * 0.018;
      return { x: Math.sin(t) * wing * scale + 0.09 * Math.sin(13 * t + motion * 0.2), y: Math.cos(t) * wing * scale + 0.08 * Math.cos(11 * t - motion * 0.14) };
    },
  },
  'voltage-club': {
    name: 'VOLTAGE SUPERSHAPE', formula: 'Gielis-style superformula morphing between 7- and 9-fold stars.', hue: 322,
    sample(angle, motion, beat, strand = 0) {
      const t = angle + strand * 0.008;
      const m = 7 + Math.round(2 * (0.5 + 0.5 * Math.sin(motion * 0.11)));
      const n1 = 0.55 + beat * 0.2;
      const n2 = 1.7 + 0.35 * Math.sin(motion * 0.17);
      const n3 = 1.2 + 0.3 * Math.cos(motion * 0.13);
      const sum = Math.pow(Math.abs(Math.cos(m * t / 4)), n2) + Math.pow(Math.abs(Math.sin(m * t / 4)), n3);
      const r = Math.min(1.25, Math.pow(Math.max(0.001, sum), -1 / n1));
      return { x: r * Math.cos(t) * 0.72, y: r * Math.sin(t) * 0.72 };
    },
  },
  'concrete-loop': {
    name: 'CONCRETE HYPOTROCHOID', formula: 'Slow hypotrochoid over a breathing circular orbit.', hue: 12,
    sample(angle, motion, beat, strand = 0) {
      const t = angle + strand * 0.016;
      const ratio = 3.7 + 0.26 * Math.sin(motion * 0.08);
      const r = 0.68 + 0.11 * Math.cos(5 * t + motion * 0.15) + beat * 0.07;
      return { x: r * Math.cos(t) + 0.18 * Math.cos(ratio * t - motion * 0.19), y: r * Math.sin(t) - 0.18 * Math.sin(ratio * t + motion * 0.13) };
    },
  },
  'soft-landing': {
    name: 'SOFT LANDING / BREATHING HEART', formula: 'Low-order heart harmonics with a breath envelope.', hue: 190,
    sample(angle, motion, beat, strand = 0) {
      const t = angle + motion * 0.055 + strand * 0.017;
      const swell = 0.84 + 0.1 * Math.sin(motion * 0.17) + beat * 0.13;
      const heart = 0.72 * Math.sin(t) + 0.22 * Math.sin(2 * t) + 0.1 * Math.sin(5 * t + motion * 0.12);
      return { x: swell * heart, y: swell * (0.68 * Math.cos(t) - 0.28 * Math.cos(2 * t) + 0.12 * Math.sin(4 * t - motion * 0.1)) };
    },
  },
  'paper-constellations': {
    name: 'CONSTELLATION LEMNISCATE', formula: 'Two-lobed lemniscate with high-order constellation filaments.', hue: 52,
    sample(angle, motion, beat, strand = 0) {
      const t = angle + strand * 0.012;
      const orbit = 0.78 / (1 + 0.36 * Math.pow(Math.sin(2 * t), 2));
      const dust = 0.055 * Math.sin(17 * t + motion * 0.12) + 0.025 * Math.sin(43 * t - motion * 0.07);
      return { x: orbit * Math.cos(t) + dust + beat * 0.035 * Math.cos(7 * t), y: orbit * Math.sin(2 * t) * 0.58 + 0.8 * dust * Math.sin(3 * t) };
    },
  },
};

for (const track of tracks) track.visual = xyPatterns[track.id];



let sourceTextPromise;
export async function getTrackSourceInfo(track) {
  if (!sourceTextPromise) {
    sourceTextPromise = fetch(import.meta.url).then((response) => {
      if (!response.ok) throw new Error(`Cannot read music source: HTTP ${response.status}`);
      return response.text();
    });
  }
  const sourceText = await sourceTextPromise;
  const source = track.arrange.toString();
  const offset = sourceText.indexOf(source);
  const trackStartLine = sourceText.indexOf(`id: '${track.id}'`);
  const firstLine = offset < 0 ? 0 : sourceText.slice(0, offset).split('\n').length;
  return { source, sourceText, lines: source.split('\n'), firstLine, trackStartLine: trackStartLine < 0 ? 0 : sourceText.slice(0, trackStartLine).split('\n').length - 1 };
}

// The restored originals keep the pre-XY stereo arrangement; current IDs retain the XY-PCM editions.
export const playlistTracks = [
  ...tracks.map((track) => ({
    ...track,
    id: `original-${track.id}`,
    title: `${track.title} · ORIGINAL STEREO`,
    visual: track.visual ? { ...track.visual } : null,
    xyAudio: false,
    edition: 'ORIGINAL STEREO',
  })),
  ...tracks,
].map((track) => ({ xyAudio: true, edition: 'XY PCM', ...track }));
