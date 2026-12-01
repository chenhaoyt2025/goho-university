const midiHz = (note) => 440 * 2 ** ((note - 69) / 12);
const stepTime = (track) => 15 / track.bpm;
const barTime = (track) => stepTime(track) * 16;

function randomFor(seed) {
  let value = seed >>> 0 || 1;
  return () => {
    value ^= value << 13;
    value ^= value >>> 17;
    value ^= value << 5;
    return (value >>> 0) / 4294967296;
  };
}

function makeNoise(context, seed) {
  const buffer = context.createBuffer(1, context.sampleRate, context.sampleRate);
  const data = buffer.getChannelData(0);
  const random = randomFor(seed);
  for (let i = 0; i < data.length; i++) data[i] = random() * 2 - 1;
  return buffer;
}

function makePlayer(context, output, track) {
  const music = context.createGain();
  const limiter = context.createDynamicsCompressor();
  limiter.threshold.value = -10;
  limiter.ratio.value = 5;
  music.gain.value = track.level;
  music.connect(limiter);
  let tail = limiter;
  const cleanups = [];
  try {
    for (const [name, build] of track.effects) {
      const next = context.createGain();
      const cleanup = build({ ctx: context, input: tail, output: next, beat: 60 / track.bpm });
      if (typeof cleanup === 'function') cleanups.push(cleanup);
      tail = next;
    }
    tail.connect(output);
  } catch (error) {
    for (const cleanup of cleanups) { try { cleanup(); } catch {} }
    tail.disconnect();
    throw error;
  }

  const room = context.createConvolver();
  const impulse = context.createBuffer(2, context.sampleRate * track.room, context.sampleRate);
  for (let channel = 0; channel < 2; channel++) {
    const data = impulse.getChannelData(channel);
    const random = randomFor(track.seed + channel * 7919);
    for (let i = 0; i < data.length; i++) data[i] = (random() * 2 - 1) * (1 - i / data.length) ** 3;
  }
  room.buffer = impulse;
  room.connect(context.createGain()).connect(music);

  const delay = context.createDelay(16);
  delay.delayTime.value = stepTime(track) * track.echo;
  const echo = context.createGain();
  echo.gain.value = 0.28;
  delay.connect(echo).connect(delay);
  const echoOut = context.createGain();
  echoOut.gain.value = 0.44;
  delay.connect(echoOut).connect(music);
  delay.connect(context.createGain()).connect(room);

  const noise = makeNoise(context, track.seed + 101);
  const live = new Set();
  const failedPatterns = new Set();
  let lastRelease = 0;
  let closed = false;

  function startStop(source, start, stop) {
    if (closed) return;
    if (!Number.isFinite(start) || !Number.isFinite(stop) || stop < start) throw new Error("音源起止时间无效");
    lastRelease = Math.max(lastRelease, stop);
    live.add(source);
    source.onended = () => live.delete(source);
    source.start(start);
    source.stop(stop);
  }

  function tone(when, note, length, voice, settings = {}) {
    if (closed) return;
    const duration = stepTime(track) * length;
    const custom = track.synths.get(voice);
    if (custom) {
      const bus = context.createGain();
      bus.connect(music);
      custom({ ctx: context, out: bus, time: when, note, hz: midiHz(note), duration,
        start: startStop, params: settings });
      return;
    }
    const settingsForVoice = {
      sub: ['sine', 0.2, 0],
      haze: ['triangle', 0.065, 2.2],
      glass: ['sine', 0.12, 0.8],
      wood: ['triangle', 0.13, 0.1],
      alloy: ['triangle', 0.12, 0.12],
      pulseBass: ['sawtooth', 0.2, 0.04],
      ray: ['sawtooth', 0.11, 0.12],
      anthem: ['sawtooth', 0.11, 0.12],
      velvet: ['triangle', 0.07, 0.4],
      chip: ['square', 0.13, 0.01],
      reese: ['sawtooth', 0.15, 0.06],
      rubber: ['sawtooth', 0.24, 0.08],
      laser: ['square', 0.12, 0.12],
      dub: ['square', 0.095, 0.14],
      stack: ['sawtooth', 0.075, 0.08],
      vowel: ['triangle', 0.095, 0.1],
      keys: ['sine', 0.14, 0.55],
    }[voice];
    if (!settingsForVoice) throw new Error('未知音色 ' + voice);
    const amp = context.createGain();
    const peak = settings.gain ?? settingsForVoice[1];
    const attack = settings.attack ?? 0.008;
    const release = settings.release ?? settingsForVoice[2];
    const stop = when + duration + release + 0.02;
    amp.gain.setValueAtTime(0, when);
    amp.gain.linearRampToValueAtTime(peak, when + Math.min(attack, duration));
    amp.gain.setValueAtTime(peak * 0.72, when + duration);
    amp.gain.exponentialRampToValueAtTime(0.0001, stop);
    amp.gain.linearRampToValueAtTime(0, stop + 0.005);

    const filter = context.createBiquadFilter();
    filter.type = settings.filterType ?? 'lowpass';
    filter.frequency.setValueAtTime(settings.cutoff ?? (voice === 'sub' ? 420 : voice === 'haze' ? 1600 : 5000), when);
    filter.Q.value = settings.resonance ?? (voice === 'rubber' ? 2.2 : 0.65);
    if (settings.endCutoff) filter.frequency.exponentialRampToValueAtTime(settings.endCutoff, when + duration);
    filter.connect(amp);

    if (settings.pan && context.createStereoPanner) {
      const panner = context.createStereoPanner();
      panner.pan.value = settings.pan;
      amp.connect(panner).connect(music);
    } else amp.connect(music);
    if (settings.echo) {
      const send = context.createGain();
      send.gain.value = settings.echo;
      amp.connect(send).connect(delay);
    }
    else if (['glass', 'keys', 'haze', 'velvet'].includes(voice)) amp.connect(context.createGain()).connect(room);

    const oscillator = context.createOscillator();
    oscillator.type = settings.wave ?? settingsForVoice[0];
    oscillator.detune.value = settings.detune ?? 0;
    oscillator.frequency.value = midiHz(note);
    if (voice === 'haze' || voice === 'reese' || voice === 'stack' || voice === 'anthem') {
      oscillator.detune.value -= 9;
      const doubled = context.createOscillator();
      doubled.type = oscillator.type;
      doubled.frequency.value = midiHz(note);
      doubled.detune.value = (settings.detune ?? 0) + 9;
      doubled.connect(context.createGain()).connect(filter);
      startStop(doubled, when, stop);
    }
    if (settings.fm) {
      const mod = context.createOscillator();
      mod.frequency.value = midiHz(note) * settings.fm;
      const depth = context.createGain();
      depth.gain.setValueAtTime(midiHz(note) * (settings.index ?? 1.5), when);
      depth.gain.exponentialRampToValueAtTime(0.01, stop);
      mod.connect(depth).connect(oscillator.frequency);
      startStop(mod, when, stop);
    }
    oscillator.connect(filter);
    startStop(oscillator, when, stop);
  }

  function drum(when, kind, amount, note, random) {
    if (closed) return;
    if (kind === 'kick' || kind === 'deepKick' || kind === 'shortKick' || kind === 'softKick' || kind === 'tom') {
      const osc = context.createOscillator();
      const amp = context.createGain();
      const startHz = kind === 'tom' ? midiHz(note ?? 38) * 2.5 : kind === 'softKick' ? 110 : 165;
      const endHz = kind === 'tom' ? midiHz(note ?? 38) : kind === 'deepKick' ? 41 : 48;
      const time = kind === 'deepKick' ? 0.095 : 0.06;
      osc.type = kind === 'tom' ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(startHz, when);
      osc.frequency.exponentialRampToValueAtTime(endHz, when + time);
      amp.gain.setValueAtTime(amount * (kind === 'softKick' ? 0.48 : 0.72), when);
      amp.gain.exponentialRampToValueAtTime(0.0001, when + (kind === 'deepKick' ? 0.38 : 0.24));
      osc.connect(amp).connect(music);
      startStop(osc, when, when + 0.42);
      return;
    }

    const duration = kind === 'snare' || kind === 'clap' ? 0.16 : kind === 'hat' || kind === 'metal' ? 0.055 : 0.09;
    const source = context.createBufferSource();
    source.buffer = noise;
    source.loop = true;
    source.playbackRate.value = kind === 'bit' ? 0.6 + random() * 1.7 : 1;
    const filter = context.createBiquadFilter();
    filter.type = kind === 'snare' || kind === 'rim' ? 'bandpass' : 'highpass';
    filter.frequency.value = kind === 'hat' || kind === 'metal' ? 7600 : kind === 'snare' ? 2100 : kind === 'bit' ? 1800 + (note ?? 0) * 75 : 1400;
    const amp = context.createGain();
    amp.gain.setValueAtTime(amount * (kind === 'hat' ? 0.19 : kind === 'metal' ? 0.25 : 0.44), when);
    amp.gain.exponentialRampToValueAtTime(0.0001, when + duration);
    source.connect(filter).connect(amp).connect(music);
    if (kind === 'clap' || kind === 'rim' || kind === 'snare') amp.connect(context.createGain()).connect(room);
    startStop(source, when, when + duration + 0.02);
  }

  return {
    get lastRelease() { return lastRelease; },
    schedule(bar, time, onPatternError) {
      if (closed) return;
      const random = randomFor(track.seed ^ Math.imul(bar + 1, 0x85ebca6b));
      const at = (step) => time + stepTime(track) * (step + (Math.floor(step) % 2 ? track.swing ?? 0 : 0));
      const draw = {
        random,
        tone: (step, note, length, voice, settings) => tone(at(step), note, length, voice, settings),
        drum: (kind, step, amount, note) => drum(at(step), kind, amount, note, random),
        hits: (kind, steps, amount) => steps.forEach((step) => drum(at(step), kind, amount, undefined, random)),
        chord: (step, notes, length, voice, settings = {}) => notes.forEach((note, index) => tone(at(step), note, length, voice, {
          ...settings,
          pan: (settings.pan ?? 0) + (settings.width ?? 0.5) * (2 * index / Math.max(1, notes.length - 1) - 1),
        })),
        sweep: (step, length, cutoff, finish, level) => tone(at(step), 74, length, 'haze', {
          gain: level, cutoff, endCutoff: finish, echo: 0.4,
        }),
      };
      for (const [name, write] of track.patterns) {
        if (failedPatterns.has(name) || track.muted.has(name) || (track.solo && track.solo !== name)) continue;
        try { write(draw, bar); }
        catch (error) {
          const failure = new Error(name + ' · ' + error.message);
          if (!onPatternError) throw failure;
          failedPatterns.add(name);
          onPatternError(failure);
        }
      }
    },
    stop() {
      if (closed) return;
      closed = true;
      for (const source of live) {
        try { source.stop(); } catch { /* A voice can end between scheduler ticks. */ }
      }
      live.clear();
      music.disconnect();
      tail.disconnect();
      delay.disconnect();
      echo.disconnect();
      room.disconnect();
      for (const cleanup of cleanups) { try { cleanup(); } catch {} }
    },
  };
}

