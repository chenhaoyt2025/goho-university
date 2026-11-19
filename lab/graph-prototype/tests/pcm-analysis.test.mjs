import test from "node:test";
import assert from "node:assert/strict";
import { analyzePcmFrequency, isStableFrequency } from "../audio/pcm-analysis.mjs";

function tone(frequencyHz, sampleRate = 48000, sampleCount = 8192) {
  return Float32Array.from({ length: sampleCount }, (_, index) => Math.sin(2 * Math.PI * frequencyHz * index / sampleRate));
}

test("PCM frequency analysis measures 220 Hz and 440 Hz from distinct stable windows", () => {
  const at220 = analyzePcmFrequency(tone(220), 48000);
  const at440 = analyzePcmFrequency(tone(440), 48000);
  assert.ok(Math.abs(at220.frequencyHz - 220) <= 0.1, `${at220.frequencyHz} Hz`);
  assert.ok(Math.abs(at440.frequencyHz - 440) <= 0.1, `${at440.frequencyHz} Hz`);
  assert.equal(at220.sampleCount, 8192);
  assert.equal(at440.sampleRate, 48000);
});

test("frequency settling requires three consecutive measurements within tolerance", () => {
  assert.equal(isStableFrequency([{ frequencyHz: 440 }, { frequencyHz: 439.5 }, { frequencyHz: 440.5 }], 440, 2), true);
  assert.equal(isStableFrequency([{ frequencyHz: 220 }, { frequencyHz: 440 }, { frequencyHz: 440 }], 440, 2), false);
  assert.equal(isStableFrequency([{ frequencyHz: 440 }, { frequencyHz: 442.5 }, { frequencyHz: 440 }], 440, 2), false);
});
