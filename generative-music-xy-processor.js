import { tracks } from './generative-music-tracks.js?v=0.1.6';

const trackById = new Map(tracks.map((track) => [track.id, track]));
const CURVE_MIX = 0.78;
const MUSIC_MIX = 0.16;
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

class GohoGenerativeXYProcessor extends AudioWorkletProcessor {
  constructor({ processorOptions = {} } = {}) {
    super();
    const trackId = String(processorOptions.trackId || '').replace(/^original-/, '');
    this.track = trackById.get(trackId);
    this.xyEnabled = processorOptions.xyEnabled !== false;
    this.sampleTable = processorOptions.sampleTable instanceof Float32Array ? processorOptions.sampleTable : null;
    this.equationTable = processorOptions.equationTable instanceof Float32Array ? processorOptions.equationTable : null;
    this.sampleTablePhaseCount = Math.max(0, Number(processorOptions.sampleTablePhaseCount) || 0);
    this.sampleTableMotionCount = Math.max(1, Number(processorOptions.sampleTableMotionCount) || 1);
    this.sampleTableBeatCount = Math.max(1, Number(processorOptions.sampleTableBeatCount) || 1);

    this.bpm = clamp(Number(processorOptions.bpm) || 120, 40, 220);
    this.transpose = clamp(Number(processorOptions.transpose) || 0, -24, 24);
    this.level = processorOptions.level ?? 1;
    this.beatPosition = Math.max(0, Number(processorOptions.startPositionSeconds) || 0) * this.bpm / 60;
    this.inputEnvelope = 0;
    this.startFrame = currentFrame + Math.round(sampleRate * 0.04);
    this.active = true;

    const shape = this.track?.visual;
    let peak = 0;
    if (this.xyEnabled && !this.sampleTable && !this.equationTable && typeof shape?.sample === 'function') {
      for (let motionIndex = 0; motionIndex <= 8; motionIndex += 1) {
        const motion = motionIndex / 2;
        for (let beatIndex = 0; beatIndex <= 4; beatIndex += 1) {
          const beat = beatIndex / 4;
          for (let index = 0; index < 1024; index += 1) {
            const point = shape.sample((index / 1024) * Math.PI * 2, motion, beat, 0);
            peak = Math.max(peak, Math.abs(point.x), Math.abs(point.y));
          }
        }
      }
    }
    this.shapeGain = peak > 1e-6 ? 0.72 / peak : 0;
    if ((this.sampleTable && this.sampleTablePhaseCount > 0) || this.equationTable) this.shapeGain = 1;

    this.port.onmessage = ({ data }) => {
      if (data?.type === 'pause') this.active = false;
      if (data?.type === 'play') {
        this.beatPosition = Math.max(0, Number(data.positionSeconds) || 0) * this.bpm / 60;
        this.startFrame = currentFrame + Math.round(sampleRate * 0.04);
        this.active = true;
      }
      if (data?.type === 'stop') {
        this.beatPosition = 0;
        this.inputEnvelope = 0;
        this.active = false;
      }
    };
  }

  process(inputs, outputs) {
    const output = outputs[0];
    if (!output?.[0] || !output?.[1]) return true;
    const left = output[0];
    const right = output[1];
    left.fill(0);
    right.fill(0);
    if (!this.active) return true;

    const input = inputs[0] || [];
    const inputLeft = input[0];
    const inputRight = input[1] || inputLeft;
    // ORIGINAL STEREO editions must stay bit-for-bit on their source channels.
    // Do this before consulting any optional equation/sample table so a stale UI
    // selection can never overwrite the restored stereo arrangement.
    if (!this.xyEnabled) {
      if (inputLeft) left.set(inputLeft.subarray(0, left.length));
      if (inputRight) right.set(inputRight.subarray(0, right.length));
      if (this.level !== 1) {
        for (let i = 0; i < left.length; i++) { left[i] *= this.level; right[i] *= this.level; }
      }
      return true;
    }
    if (!this.sampleTable && !this.equationTable && typeof this.track?.visual?.sample !== 'function') return true;
    const phaseScale = 2 ** (this.transpose / 12);
    const cyclesPerBeat = 14 * phaseScale;
    const beatIncrement = this.bpm / (60 * sampleRate);

    for (let index = 0; index < left.length; index += 1) {
      if (currentFrame + index < this.startFrame) continue;
      const sourceLeft = inputLeft?.[index] || 0;
      const sourceRight = inputRight?.[index] || 0;
      const sourceLevel = Math.min(1, (Math.abs(sourceLeft) + Math.abs(sourceRight)) * 0.5);
      const coefficient = sourceLevel > this.inputEnvelope ? 0.015 : 0.0012;
      this.inputEnvelope += (sourceLevel - this.inputEnvelope) * coefficient;

      const beatFraction = this.beatPosition % 1;
      const beatPulse = Math.exp(-beatFraction * 4.2);
      const motion = this.beatPosition / 4;
      const phase = Math.PI * 2 * this.beatPosition * cyclesPerBeat + (sourceLeft + sourceRight) * 0.0125;
      let point;
      if (this.equationTable) {
        const pointCount = Math.floor(this.equationTable.length / 3);
        const equationPosition = (((phase / (Math.PI * 2)) * 32 + motion * 8) % pointCount + pointCount) % pointCount;
        const pointIndex = Math.floor(equationPosition) * 3;
        point = { x: this.equationTable[pointIndex], y: this.equationTable[pointIndex + 1], z: this.equationTable[pointIndex + 2] };
      } else if (this.sampleTable && this.sampleTablePhaseCount > 0) {
        const phasePosition = (((phase / (Math.PI * 2)) % 1) + 1) % 1 * this.sampleTablePhaseCount;
        const phaseIndex = Math.floor(phasePosition) % this.sampleTablePhaseCount;
        const motionIndex = Math.min(this.sampleTableMotionCount - 1, Math.floor(clamp(motion / 8, 0, 1) * this.sampleTableMotionCount));
        const beatIndex = Math.min(this.sampleTableBeatCount - 1, Math.floor(clamp(beatPulse, 0, 1) * this.sampleTableBeatCount));
        const pointIndex = ((motionIndex * this.sampleTableBeatCount + beatIndex) * this.sampleTablePhaseCount + phaseIndex) * 3;
        point = { x: this.sampleTable[pointIndex], y: this.sampleTable[pointIndex + 1], z: this.sampleTable[pointIndex + 2] };
      } else point = this.track.visual.sample(phase, motion, beatPulse, 0);
      if (!this.xyEnabled) {
        left[index] = sourceLeft;
        right[index] = sourceRight;
        this.beatPosition += beatIncrement;
        continue;
      }
      const musicalDynamics = 0.84 + beatPulse * 0.1 + Math.min(0.06, this.inputEnvelope * 0.6);
      const zContour = Math.max(0.82, Math.min(1.08, 0.95 + (Number(point.z) || 0) * 0.13));
      const gain = this.shapeGain * musicalDynamics * zContour;
      left[index] = (point.x * gain * CURVE_MIX + sourceLeft * MUSIC_MIX) * this.level;
      right[index] = (point.y * gain * CURVE_MIX + sourceRight * MUSIC_MIX) * this.level;
      this.beatPosition += beatIncrement;
    }
    return true;
  }
}

registerProcessor('goho-generative-xy', GohoGenerativeXYProcessor);
