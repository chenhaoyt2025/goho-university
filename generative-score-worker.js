// This module is also imported by the host. Keep these two functions self-contained
// so their source can run in a blob worker created inside the opaque origin.
export function scoreSchema() {
  const voices = 'sub haze glass wood alloy pulseBass ray anthem velvet chip reese rubber laser dub stack vowel keys'.split(' ');
  const drums = 'kick deepKick shortKick softKick tom snare clap hat metal rim bit'.split(' ');
  function number(value, label, min, max, integer = false) {
    if (!Number.isFinite(value) || value < min || value > max || (integer && !Number.isInteger(value))) {
      throw new Error(`${label} must be ${integer ? 'an integer' : 'a number'} in [${min}, ${max}].`);
    }
    return value;
  }
  function parameters(p) {
    if (typeof p.xyEnabled !== 'boolean') throw new Error('xyEnabled must be boolean.');
    return {
      bpm: number(p.bpm, 'bpm', 40, 220),
      transpose: number(p.transpose, 'transpose', -24, 24, true),
      bars: number(p.bars, 'bars', 1, 128, true),
      seed: number(p.seed, 'seed', -2147483648, 4294967295, true),
      level: number(p.level, 'level', 0.5, 1.5),
      room: number(p.room, 'room', 0, 10),
      echo: number(p.echo, 'echo', 0, p.bpm * 2 / 15),
      swing: number(p.swing, 'swing', 0, 1),
      xyEnabled: p.xyEnabled,
    };
  }
  const step = value => {
    number(value, 'step', 0, 16);
    if (value === 16) throw new Error('step must be below 16.');
    return value;
  };
  const note = value => number(value, 'MIDI note', 0, 127);
  const length = value => number(value, 'length', 0.001, 128);
  const amount = value => number(value, 'amount', 0, 2);
  const frequency = value => number(value, 'frequency', 1, 24000);
  function list(value, check) {
    if (!Array.isArray(value)) throw new Error('Expected an array.');
    const count = number(value.length, 'list size', 1, 64, true);
    const copy = [];
    for (let i = 0; i < count; i++) copy.push(check(value[i]));
    return copy;
  }
  function member(value, choices) {
    if (!choices.includes(value)) throw new Error('Unknown instrument.');
    return value;
  }
  function settings(value, chord) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid tone settings.');
    const ranges = { gain: [0, 2], visualGain: [0, 2], attack: [0, 10], release: [0, 10],
      cutoff: [1, 24000], endCutoff: [1, 24000], pan: [-1, 1], echo: [0, 1],
      fm: [0, 32] };
    if (chord) ranges.width = [0, 2];
    const copy = {};
    for (const key of Object.keys(value)) {
      if (!Object.hasOwn(ranges, key)) throw new Error('Unknown tone setting: ' + key);
      copy[key] = number(value[key], key, ...ranges[key]);
    }
    return copy;
  }
  function eventArgs(kind, args) {
    if (!Array.isArray(args)) throw new Error('Invalid event arguments.');
    const [a, b, c, d, e] = args;
    if (kind === 'hits' && args.length === 3) return [member(a, drums), list(b, step), amount(c)];
    if (kind === 'drum' && (args.length === 3 || args.length === 4)) {
      const values = [member(a, drums), step(b), amount(c)];
      if (d !== undefined) values.push(note(d));
      return values;
    }
    if ((kind === 'tone' || kind === 'chord') && (args.length === 4 || args.length === 5)) {
      const chord = kind === 'chord';
      const values = [step(a), chord ? list(b, note) : note(b), length(c), member(d, voices)];
      if (e !== undefined) values.push(settings(e, chord));
      return values;
    }
    if (kind === 'sweep' && args.length === 5) return [step(a), length(b), frequency(c), frequency(d), amount(e)];
    throw new Error('Unknown event or wrong argument count.');
  }
  function budget() {
    let total = 0;
    let barCount = 0;
    return {
      startBar() { barCount = 0; },
      add(kind, args) {
        const cost = kind === 'hits' || kind === 'chord' ? args[1].length : 1;
        total += cost;
        barCount += cost;
        if (total > 8192 || barCount > 256) throw new Error('Score exceeds the event budget.');
        return cost;
      },
    };
  }
  return { parameters, eventArgs, budget, number };
}

export function startScoreWorker(schema, buildTable) {
  'use strict';
  // Only the initialization message brings a reply capability into this realm.
  // Ordinary worker messages are never listened to by the host.
  self.addEventListener('message', ({ data: source, ports: [port] }) => {
    const send = port.postMessage.bind(port);
    const stringify = JSON.stringify;
    for (const name of ['Worker', 'SharedWorker', 'BroadcastChannel', 'postMessage']) {
      let owner = self;
      while (owner && !Object.hasOwn(owner, name)) owner = Object.getPrototypeOf(owner);
      if (owner) delete owner[name];
    }
    try {
      const score = (0, eval)('(() => {"use strict";\n' + source +
        '\nreturn {bpm,transpose,bars,seed,level,room,echo,swing,xyEnabled,arrange,' +
        'encodeStereoFrame:xyEnabled ? encodeStereoFrame : null};})()\n//# sourceURL=goho-live-score.js');
      const params = schema.parameters(score);
      if (typeof score.arrange !== 'function') throw new Error('Expected arrange(s, bar).');
      const events = [];
      const budget = schema.budget();
      for (let bar = 0; bar < params.bars; bar++) {
        budget.startBar();
        let state = (params.seed ^ Math.imul(bar + 1, 0x85ebca6b)) >>> 0 || 1;
        const random = () => {
          state ^= state << 13;
          state ^= state >>> 17;
          state ^= state << 5;
          return (state >>> 0) / 4294967296;
        };
        const entries = [];
        const draw = { random };
        for (const kind of ['tone', 'drum', 'hits', 'chord', 'sweep']) {
          draw[kind] = (...input) => {
            const frame = new Error().stack?.match(/goho-live-score\.js:(\d+):\d+/);
            const line = frame ? Number(frame[1]) - 2 : null;
            try {
              const args = schema.eventArgs(kind, input);
              const count = budget.add(kind, args);
              entries.push({ kind, args, line });
              if ((kind === 'drum' || kind === 'hits') && args[0] === 'bit') {
                for (let i = 0; i < count; i++) random();
              }
            } catch (error) {
              throw new Error(`Bar ${bar + 1}, line ${line === null ? '?' : line + 1}: ${error.message}`);
            }
          };
        }
        const result = score.arrange(Object.freeze(draw), bar);
        if (result?.then || result?.next) throw new Error('arrange must run synchronously.');
        events.push(entries);
      }
      let sampleTable;
      if (params.xyEnabled) {
        sampleTable = buildTable((angle, motion, beat) => {
          const { left, right, depth = 0 } = score.encodeStereoFrame(angle, motion, beat);
          return {
            x: schema.number(left, 'left', -100, 100),
            y: schema.number(right, 'right', -100, 100),
            z: schema.number(depth, 'depth', -100, 100),
          };
        });
      }
      const json = stringify({ ...params, events });
      if (json.length > 2000000) throw new Error('Score result is too large.');
      send({ json, sampleTable }, sampleTable ? [sampleTable.table.buffer] : []);
    } catch (error) {
      send({ error: String(error?.message ?? error).slice(0, 512) });
    }
  }, { once: true });
}
