import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { tracks, playlistTracks } from '../generative-music-tracks.js';
import { equations, buildEquationTable } from '../generative-equations.js';
import { buildTrackSampleTable, compileGenerativeSampleSource } from '../generative-music-code.js';
import { startTrack } from '../generative-music-synth.js';

class Param {
  constructor(value = 0) { this.value = value; }
  setValueAtTime(value) { this.value = value; }
  linearRampToValueAtTime(value) { this.value = value; }
  exponentialRampToValueAtTime(value) { this.value = value; }
  cancelScheduledValues() {}
  setTargetAtTime(value) { this.value = value; }
}

class AudioNodeMock {
  constructor() {
    for (const key of ['gain', 'frequency', 'detune', 'delayTime', 'pan', 'playbackRate', 'threshold', 'knee', 'ratio', 'attack', 'release', 'Q']) {
      this[key] = new Param();
    }
    this.type = 'sine';
    this.loop = false;
    this.connections = [];
  }
  connect(destination, output = 0, input = 0) {
    this.connections.push({ destination, output, input });
    return destination;
  }
  setPeriodicWave(wave) { this.periodicWave = wave; }
  disconnect() {}
  start() {}
  stop() { queueMicrotask(() => this.onended?.()); }
}

class AudioWorkletNodeMock extends AudioNodeMock {
  static instances = [];
  constructor(context, name, options) {
    super();
    this.context = context;
    this.name = name;
    this.options = options;
    this.port = { close() {}, postMessage() {} };
    AudioWorkletNodeMock.instances.push(this);
  }
}
globalThis.AudioWorkletNode = AudioWorkletNodeMock;

class AudioContextMock {
  currentTime = 0;
  sampleRate = 48000;
  state = 'running';
  audioWorklet = { addModule: async () => {} };
  panners = [];
  oscillators = [];
  mergers = [];
  periodicWaves = [];
  createGain() { return new AudioNodeMock(); }
  createDynamicsCompressor() { return new AudioNodeMock(); }
  createConvolver() { return new AudioNodeMock(); }
  createDelay() { return new AudioNodeMock(); }
  createBufferSource() { return new AudioNodeMock(); }
  createBiquadFilter() { return new AudioNodeMock(); }
  createOscillator() {
    const oscillator = new AudioNodeMock();
    this.oscillators.push(oscillator);
    return oscillator;
  }
  createChannelMerger() {
    const merger = new AudioNodeMock();
    this.mergers.push(merger);
    return merger;
  }
  createStereoPanner() {
    const node = new AudioNodeMock();
    this.panners.push(node);
    return node;
  }
  createBuffer(_channels, length, sampleRate) {
    return { duration: length / sampleRate, getChannelData: () => new Float32Array(length) };
  }
}

test('each generated track has deterministic XY-art code with finite coordinates', () => {
  assert.equal(tracks.length, 10);
  for (const track of tracks) {
    assert.equal(typeof track.visual?.sample, 'function', `${track.id} visual formula`);
    assert.match(track.arrange.toString(), /s\./, `${track.id} arrangement source`);
    for (const angle of [0, 0.7, Math.PI, 11.2]) {
      const point = track.visual.sample(angle, 1.3, 0.6, 1);
      assert(Number.isFinite(point.x) && Number.isFinite(point.y), `${track.id} finite point`);
      assert(Math.abs(point.x) < 2.5 && Math.abs(point.y) < 2.5, `${track.id} bounded art`);
    }
  }
});


test('XY artwork is synthesized in the final stereo AudioWorklet signal, not a canvas overlay', async () => {
  AudioWorkletNodeMock.instances.length = 0;
  for (const sourceTrack of tracks) {
    const context = new AudioContextMock();
    const player = startTrack(context, new AudioNodeMock(), { ...sourceTrack });
    await new Promise((resolve) => setImmediate(resolve));
    const processor = AudioWorkletNodeMock.instances.at(-1);
    assert.equal(processor.name, 'goho-generative-xy');
    assert.equal(processor.options.processorOptions.trackId, sourceTrack.id);
    assert.deepEqual(processor.options.outputChannelCount, [2]);
    assert(processor.connections.length > 0, `${sourceTrack.id} processor reaches the final output`);
    player.dispose();
  }
});

test('transport pauses, resumes, applies live tempo and transpose, and restarts from zero', async () => {
  const context = new AudioContextMock();
  const runtimeTrack = { ...tracks[0] };
  const states = [];
  const player = startTrack(context, new AudioNodeMock(), runtimeTrack, { onProgress: (state) => states.push(state) });
  assert.equal(player.getState().status, 'playing');
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(AudioWorkletNodeMock.instances.at(-1).name, 'goho-generative-xy');
  context.currentTime = 0.32;
  await new Promise((resolve) => setTimeout(resolve, 60));
  assert(player.getPosition() > 0.1);

  player.pause();
  const pausePosition = player.getPosition();
  context.currentTime += 2;
  await new Promise((resolve) => setTimeout(resolve, 50));
  assert.equal(player.getPosition(), pausePosition);

  player.play();
  context.currentTime += 0.3;
  await new Promise((resolve) => setTimeout(resolve, 50));
  assert(player.getPosition() > pausePosition);

  player.setParameters({ bpm: 96, transpose: 5 });
  assert.equal(player.getState().bpm, 96);
  assert.equal(runtimeTrack.transpose, 5);
  const editedPosition = player.getPosition();
  context.currentTime += 0.2;
  await new Promise((resolve) => setTimeout(resolve, 50));
  assert(player.getPosition() > editedPosition);

  player.stop();
  assert.equal(player.getPosition(), 0);
  player.play();
  assert(player.getPosition() < 0.01);
  player.dispose();
  assert.equal(states.at(-1).status, 'stopped');
});


test('playlist restores ten original stereo arrangements before ten XY PCM editions', () => {
  assert.equal(playlistTracks.length, 20);
  assert.deepEqual(playlistTracks.slice(0, 10).map((track) => track.edition), Array(10).fill('ORIGINAL STEREO'));
  assert(playlistTracks.slice(0, 10).every((track) => track.xyAudio === false));
  assert(playlistTracks.slice(10).every((track) => track.edition === 'XY PCM' && track.xyAudio === true));
  assert.deepEqual(playlistTracks.slice(0, 10).map((track) => track.id.replace(/^original-/, '')), tracks.map((track) => track.id));
});

test('all forty equation presets produce bounded finite XYZ PCM tables', () => {
  assert.equal(equations.length, 40);
  for (const equation of equations) {
    const table = buildEquationTable(equation.id, 512);
    assert.equal(table.length, 512 * 3, equation.id);
    assert(table.every(Number.isFinite), equation.id);
    assert(table.every((value) => Math.abs(value) <= 1), equation.id);
  }
});

test('all ten built-in track XY formulas compile in the safe live editor', () => {
  for (const track of tracks) {
    const source = track.visual.sample.toString().replace(/^sample\s*\(/, 'function sample(');
    const sample = compileGenerativeSampleSource(source);
    const table = buildTrackSampleTable(sample, { phaseCount: 128, motionCount: 2, beatCount: 2 });
    assert(table.table.every(Number.isFinite), track.id);
  }
});

test('AudioWorklet encodes equation X/Y as distinct live stereo PCM and preserves original stereo', async () => {
  const processorSource = (await readFile(new URL('../generative-music-xy-processor.js', import.meta.url), 'utf8'))
    .replace(/^import\s+\{\s*tracks\s*\}\s+from\s+['"][^'"]+['"];?\s*/m, '');
  let Processor;
  const scope = {
    AudioWorkletProcessor: class { constructor() { this.port = { onmessage: null }; } },
    Float32Array, Math, Number, sampleRate: 48000, currentFrame: 0, tracks,
    registerProcessor(_name, processorClass) { Processor = processorClass; },
  };
  vm.runInNewContext(processorSource, scope, { filename: 'generative-music-xy-processor.js' });
  const render = (trackId, xyEnabled, equationTable) => {
    const processor = new Processor({ processorOptions: { trackId, xyEnabled, equationTable } });
    scope.currentFrame = processor.startFrame;
    const inputLeft = Float32Array.from({ length: 128 }, (_, index) => Math.sin(index * 0.07) * 0.2);
    const inputRight = Float32Array.from({ length: 128 }, (_, index) => Math.cos(index * 0.11) * 0.17);
    const output = [new Float32Array(128), new Float32Array(128)];
    processor.process([[inputLeft, inputRight]], [output]);
    return { inputLeft, inputRight, left: output[0], right: output[1] };
  };
  const lissajous = render(tracks[0].id, true, buildEquationTable('lissajous-3d', 128));
  const lorenzPCM = render(tracks[0].id, true, buildEquationTable('lorenz-63', 128));
  assert.notDeepEqual(Array.from(lissajous.left), Array.from(lissajous.right), 'X and Y create different channels');
  assert.notDeepEqual(Array.from(lissajous.left), Array.from(lorenzPCM.left), 'choosing a different equation changes actual PCM');
  const original = render(`original-${tracks[0].id}`, false, buildEquationTable('lorenz-63', 128));
  assert.deepEqual(Array.from(original.left), Array.from(original.inputLeft), 'original left PCM remains intact');
  assert.deepEqual(Array.from(original.right), Array.from(original.inputRight), 'original right PCM remains intact');
});

test('safe live formula changes generated PCM samples and rejects executable JavaScript', () => {
  const first = compileGenerativeSampleSource('function sample(angle, motion, beat, strand = 0) { return { x: Math.sin(angle), y: Math.cos(angle), z: 0 }; }');
  const second = compileGenerativeSampleSource('function sample(angle, motion, beat, strand = 0) { return { x: Math.sin(angle * 2), y: Math.cos(angle * 3), z: 0 }; }');
  const firstTable = buildTrackSampleTable(first, { phaseCount: 64, motionCount: 1, beatCount: 1 }).table;
  const secondTable = buildTrackSampleTable(second, { phaseCount: 64, motionCount: 1, beatCount: 1 }).table;
  assert.notDeepEqual(Array.from(firstTable), Array.from(secondTable));
  assert.throws(() => compileGenerativeSampleSource('function sample(angle, motion, beat, strand = 0) { window.alert(1); return { x: 0, y: 0 }; }'), /Unsupported|Only|sample/);
});
