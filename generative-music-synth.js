const midiHz = (note) => 440 * 2 ** ((note - 69) / 12);
const stepTime = (track) => 15 / track.bpm;
const barTime = (track) => stepTime(track) * 16;
const processorLoads = new WeakMap();

function ensureCurveProcessor(context) {
  if (!context.audioWorklet?.addModule || typeof AudioWorkletNode !== 'function') {
    return Promise.reject(new Error('This browser does not support the stereo AudioWorklet required for curve-encoded music.'));
  }
  if (!processorLoads.has(context)) {
    const moduleUrl = new URL('./generative-music-xy-processor.js?v=0.1.4', import.meta.url);
    processorLoads.set(context, context.audioWorklet.addModule(moduleUrl.href));
  }
  return processorLoads.get(context);
}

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

function makePlayer(context, output, track, onCue, startPositionSeconds = 0) {
  const music = context.createGain();
  const limiter = context.createDynamicsCompressor();
  limiter.threshold.value = -10;
  limiter.ratio.value = 5;
  const curveProcessor = new AudioWorkletNode(context, 'goho-generative-xy', {
    numberOfInputs: 1,
    numberOfOutputs: 1,
    outputChannelCount: [2],
    channelCount: 2,
    channelCountMode: 'explicit',
    processorOptions: {
      trackId: track.id,
      bpm: track.bpm,
      transpose: track.transpose || 0,
      level: track.level ?? 1,
      startPositionSeconds: Math.max(0, startPositionSeconds),
      xyEnabled: track.xyEnabled ?? (track.xyAudio !== false),
      sampleTable: track.sampleTable?.table || null,
      sampleTablePhaseCount: track.sampleTable?.phaseCount || 0,
      sampleTableMotionCount: track.sampleTable?.motionCount || 1,
      sampleTableBeatCount: track.sampleTable?.beatCount || 1,
      equationTable: track.equationTable || null,
    },
  });
  music.connect(limiter).connect(curveProcessor).connect(output);

  const room = context.createConvolver();
  const impulse = context.createBuffer(2, Math.max(1, Math.round(context.sampleRate * track.room)), context.sampleRate);
  for (let channel = 0; channel < 2; channel++) {
    const data = impulse.getChannelData(channel);
    const random = randomFor(track.seed + channel * 7919);
    for (let i = 0; i < data.length; i++) data[i] = (random() * 2 - 1) * (1 - i / data.length) ** 3;
  }
  room.buffer = impulse;
  if (track.room > 0) room.connect(music);

  const delay = context.createDelay(Math.max(2, stepTime(track) * track.echo));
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
  let closed = false;

  function startStop(source, start, stop) {
    if (closed) return;
    live.add(source);
    source.onended = () => live.delete(source);
    source.start(start);
    source.stop(stop);
  }

  function tone(when, note, length, voice, settings = {}) {
    if (closed) return;
    note += Number(track.transpose) || 0;
    const duration = stepTime(track) * length;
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
    }[voice] ?? ['triangle', 0.1, 0.1];
    const amp = context.createGain();
    const peak = (settings.gain ?? settingsForVoice[1]) * (settings.visualGain ?? 1);
    const attack = settings.attack ?? 0.008;
    const release = settings.release ?? settingsForVoice[2];
    const stop = when + duration + release + 0.02;
    amp.gain.setValueAtTime(0, when);
    amp.gain.linearRampToValueAtTime(peak, when + attack);
    amp.gain.setValueAtTime(peak * 0.72, when + duration);
    amp.gain.exponentialRampToValueAtTime(0.0001, stop);
    amp.gain.linearRampToValueAtTime(0, stop + 0.005);

    const filter = context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = settings.cutoff ?? (voice === 'sub' ? 420 : voice === 'haze' ? 1600 : 5000);
    filter.Q.value = voice === 'rubber' ? 2.2 : 0.65;
    if (settings.endCutoff) filter.frequency.exponentialRampToValueAtTime(settings.endCutoff, when + duration);
    filter.connect(amp);

    if (settings.pan && context.createStereoPanner) {
      const panner = context.createStereoPanner();
      panner.pan.value = settings.pan;
      amp.connect(panner).connect(music);
    } else amp.connect(music);
    if (settings.echo && track.echo > 0) {
      const send = context.createGain();
      send.gain.value = settings.echo;
      amp.connect(send).connect(delay);
    }
    else if (['glass', 'keys', 'haze', 'velvet'].includes(voice)) amp.connect(context.createGain()).connect(room);

    const oscillator = context.createOscillator();
    oscillator.type = settingsForVoice[0];
    oscillator.frequency.value = midiHz(note);
    if (settings.fm) {
      const modulator = context.createOscillator();
      const depth = context.createGain();
      modulator.frequency.value = midiHz(note) * settings.fm;
      depth.gain.value = midiHz(note) * 0.25;
      modulator.connect(depth).connect(oscillator.frequency);
      startStop(modulator, when, stop);
    }
    if (voice === 'haze' || voice === 'reese' || voice === 'stack' || voice === 'anthem') {
      oscillator.detune.value = -9;
      const doubled = context.createOscillator();
      doubled.type = oscillator.type;
      doubled.frequency.value = midiHz(note);
      doubled.detune.value = 9;
      doubled.connect(context.createGain()).connect(filter);
      startStop(doubled, when, stop);
    }
    oscillator.connect(filter);
    startStop(oscillator, when, stop);
  }

  function drum(when, kind, amount, note, random, pan = 0, visualGain = 1) {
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
      amp.gain.setValueAtTime(amount * (kind === 'softKick' ? 0.48 : 0.72) * visualGain, when);
      amp.gain.exponentialRampToValueAtTime(0.0001, when + (kind === 'deepKick' ? 0.38 : 0.24));
      if (context.createStereoPanner) {
        const panner = context.createStereoPanner();
        panner.pan.value = pan;
        osc.connect(amp).connect(panner).connect(music);
      } else osc.connect(amp).connect(music);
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
    amp.gain.setValueAtTime(amount * (kind === 'hat' ? 0.19 : kind === 'metal' ? 0.25 : 0.44) * visualGain, when);
    amp.gain.exponentialRampToValueAtTime(0.0001, when + duration);
    if (context.createStereoPanner) {
      const panner = context.createStereoPanner();
      panner.pan.value = pan;
      source.connect(filter).connect(amp).connect(panner).connect(music);
    } else source.connect(filter).connect(amp).connect(music);
    if (kind === 'clap' || kind === 'rim' || kind === 'snare') amp.connect(context.createGain()).connect(room);
    startStop(source, when, when + duration + 0.02);
  }

  return {
    schedule(bar, time, notBefore = -Infinity) {
      if (closed) return;
      const random = randomFor(track.seed ^ Math.imul(bar + 1, 0x85ebca6b));
      const at = (step) => time + stepTime(track) * (step + (Math.floor(step) % 2 ? track.swing ?? 0 : 0));
      const isDue = (step) => at(step) >= notBefore - 0.003;
      const visualSettings = (_step, _note, settings = {}) => settings;
      const panForDrum = () => ({ pan: 0, gain: 1 });
      const sourceLine = () => {
        const match = new Error().stack?.match(/generative-music-tracks\.js(?:\?[^:\n)]*)?:(\d+):\d+/);
        return match ? Number(match[1]) : null;
      };
      let scoreLine;
      const cue = (kind, step, note) => onCue?.({
        kind, step, note, when: at(step), contextTime: context.currentTime, sourceLine: scoreLine ?? sourceLine(),
      });
      const draw = {
        random,
        tone: (step, note, length, voice, settings) => {
          if (isDue(step)) { cue('tone', step, note); tone(at(step), note, length, voice, visualSettings(step, note, settings)); }
        },
        drum: (kind, step, amount, note) => {
          if (isDue(step)) { const visual = panForDrum(step); cue(kind, step, note); drum(at(step), kind, amount, note, random, visual.pan, visual.gain); }
        },
        hits: (kind, steps, amount) => steps.forEach((step) => {
          if (isDue(step)) { const visual = panForDrum(step); cue(kind, step); drum(at(step), kind, amount, undefined, random, visual.pan, visual.gain); }
        }),
        chord: (step, notes, length, voice, settings = {}) => {
          if (!isDue(step)) return;
          cue('chord', step, notes[0]);
          notes.forEach((note, index) => tone(at(step), note, length, voice, visualSettings(step, note, {
            ...settings,
            pan: (settings.pan ?? 0) + (settings.width ?? 0.5) * (2 * index / Math.max(1, notes.length - 1) - 1),
          })));
        },
        sweep: (step, length, cutoff, finish, level) => {
          if (isDue(step)) { cue('sweep', step); tone(at(step), 74, length, 'haze', visualSettings(step, 74, {
            gain: level, cutoff, endCutoff: finish, echo: 0.4,
          })); }
        },
      };
      if (track.events) {
        for (const event of track.events[bar]) {
          scoreLine = event.line;
          draw[event.kind](...event.args);
        }
      } else track.arrange(draw, bar);
    },
    stop() {
      if (closed) return;
      closed = true;
      for (const source of live) {
        try { source.stop(); } catch { /* A voice can end between scheduler ticks. */ }
      }
      live.clear();
      music.disconnect();
      curveProcessor.disconnect();
      curveProcessor.port.close();
    },
  };
}


export function startTrack(context, output, track, { onProgress, onCue } = {}) {
  let duration = barTime(track);
  let loopDuration = duration * track.bars;
  let player;
  let timer;
  let origin = 0;
  let nextBar = 0;
  let offset = 0;
  let status = 'stopped';
  let activeCodeLine = null;
  const pendingCodeCues = [];
  let disposed = false;

  const position = () => {
    if (status === 'playing') {
      const elapsed = Math.max(0, context.currentTime - origin);
      return ((elapsed % loopDuration) + loopDuration) % loopDuration;
    }
    return ((offset % loopDuration) + loopDuration) % loopDuration;
  };

  const notify = () => {
    const now = context.currentTime;
    while (pendingCodeCues.length && pendingCodeCues[0].when <= now + 0.002) {
      const cue = pendingCodeCues.shift();
      if (Number.isInteger(cue.sourceLine)) activeCodeLine = cue.sourceLine;
    }
    const current = position();
    const bar = Math.floor(current / duration) % track.bars;
    const withinBar = current - bar * duration;
    onProgress?.({
      status,
      position: current,
      duration: loopDuration,
      bar,
      step: Math.max(0, Math.min(15.999, withinBar / stepTime(track))),
      bpm: track.bpm,
      contextTime: now,
      codeLine: activeCodeLine,
      scoreLine: Boolean(track.events),
    });
  };

  const clearPlayer = () => {
    if (timer) clearInterval(timer);
    timer = undefined;
    player?.stop();
    player = undefined;
    pendingCodeCues.length = 0;
  };

  const setParameters = (changes) => {
    const next = { ...track, ...changes };
    const nextDuration = barTime(next);
    const nextLoop = nextDuration * next.bars;
    const stepPosition = position() / stepTime(track);
    const nextOffset = (stepPosition * stepTime(next)) % nextLoop;
    const firstBar = Math.floor(nextOffset / nextDuration);
    let nextPlayer;
    const initialCues = [];
    let committed = false;
    let nextOrigin = context.currentTime - nextOffset;
    if (player) {
      try {
        nextPlayer = makePlayer(context, output, next, cue => {
          if (committed) collectCue(cue);
          else initialCues.push(cue);
        }, nextOffset);
        nextOrigin = context.currentTime + 0.015 - nextOffset;
        nextPlayer.schedule(firstBar, nextOrigin + firstBar * nextDuration, context.currentTime);
      } catch (error) {
        nextPlayer?.stop();
        throw error;
      }
    }
    player?.stop();
    player = nextPlayer;
    Object.assign(track, next);
    duration = nextDuration;
    loopDuration = nextLoop;
    offset = nextOffset;
    origin = nextOrigin;
    nextBar = firstBar + (nextPlayer ? 1 : 0);
    activeCodeLine = null;
    pendingCodeCues.length = 0;
    committed = true;
    initialCues.sort((a, b) => a.when - b.when).forEach(collectCue);
    schedule();
  };

  const schedule = () => {
    if (disposed || status !== 'playing' || context.state !== 'running' || !player) {
      notify();
      return;
    }
    const now = context.currentTime;
    const currentBar = Math.max(0, Math.floor(Math.max(0, now - origin) / duration));
    nextBar = Math.max(nextBar, currentBar);
    while (origin + nextBar * duration < now + 0.95) {
      player.schedule(nextBar % track.bars, origin + nextBar * duration, now);
      pendingCodeCues.sort((a, b) => a.when - b.when);
      nextBar++;
    }
    notify();
  };

  const collectCue = (cue) => {
    if (cue && Number.isFinite(cue.when)) pendingCodeCues.push(cue);
    onCue?.(cue);
  };

  const play = () => {
    if (disposed || status === 'playing') return;
    origin = context.currentTime + 0.04 - offset;
    nextBar = Math.max(0, Math.floor(offset / duration));
    status = 'playing';
    schedule();
    timer = setInterval(schedule, 40);
    notify();
    void ensureCurveProcessor(context).then(() => {
      if (disposed || status !== 'playing' || player) return;
      player = makePlayer(context, output, track, collectCue, offset);
      schedule();
    }).catch((error) => {
      status = 'paused';
      if (timer) clearInterval(timer);
      timer = undefined;
      onProgress?.({ status, position: offset, duration: loopDuration, bar: 0, step: 0, bpm: track.bpm, error: error.message });
      console.error('GOHO generated stereo curve audio could not start:', error);
    });
  };

  const pause = () => {
    if (disposed || status !== 'playing') return;
    offset = position();
    clearPlayer();
    status = 'paused';
    notify();
  };

  const stop = () => {
    if (disposed) return;
    if (status === 'playing') offset = position();
    clearPlayer();
    offset = 0;
    activeCodeLine = null;
    status = 'stopped';
    notify();
  };

  play();



  return {
    play,
    pause,
    stop,
    setParameters,
    toggle() {
      if (status === 'playing') pause();
      else play();
    },
    getPosition: position,
    getState: () => {
      const current = position();
      const bar = Math.floor(current / duration) % track.bars;
      const withinBar = current - bar * duration;
      return {
        status,
        position: current,
        duration: loopDuration,
        bar,
        step: Math.max(0, Math.min(15.999, withinBar / stepTime(track))),
        bpm: track.bpm,
        codeLine: activeCodeLine,
      scoreLine: Boolean(track.events),
      };
    },
    dispose() {
      if (disposed) return;
      stop();
      disposed = true;
    },
  };
}
