import test from 'node:test';
import assert from 'node:assert/strict';
import { tracks } from '../generative-music-tracks.js';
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
  }
  connect() { return this; }
  disconnect() {}
  start() {}
  stop() { queueMicrotask(() => this.onended?.()); }
}

class AudioContextMock {
  currentTime = 0;
  sampleRate = 48000;
  state = 'running';
  panners = [];
  createGain() { return new AudioNodeMock(); }
  createDynamicsCompressor() { return new AudioNodeMock(); }
  createConvolver() { return new AudioNodeMock(); }
  createDelay() { return new AudioNodeMock(); }
  createBufferSource() { return new AudioNodeMock(); }
  createBiquadFilter() { return new AudioNodeMock(); }
  createOscillator() { return new AudioNodeMock(); }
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

test('transport pauses, resumes, applies live tempo and transpose, and restarts from zero', async () => {
  const context = new AudioContextMock();
  const runtimeTrack = { ...tracks[0] };
  const states = [];
  const player = startTrack(context, new AudioNodeMock(), runtimeTrack, { onProgress: (state) => states.push(state) });
  assert.equal(player.getState().status, 'playing');
  assert(context.panners.length > 0, 'XY motif should modulate stereo panning in real music voices');
  assert(new Set(context.panners.map((node) => node.pan.value)).size > 1, 'track motif should create a changing stereo field');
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
