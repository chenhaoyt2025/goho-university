export function analyzePcmFrequency(samples, sampleRate) {
  if (!(samples instanceof Float32Array) || samples.length < 4 || !Number.isFinite(sampleRate) || sampleRate <= 0) {
    throw new TypeError("PCM frequency analysis needs Float32Array samples and a positive sample rate.");
  }

  let mean = 0;
  for (const sample of samples) mean += sample;
  mean /= samples.length;

  let sumSquares = 0;
  let peak = 0;
  const crossings = [];
  let previous = samples[0] - mean;
  sumSquares += previous * previous;
  peak = Math.abs(previous);
  for (let index = 1; index < samples.length; index += 1) {
    const current = samples[index] - mean;
    sumSquares += current * current;
    peak = Math.max(peak, Math.abs(current));
    if (previous <= 0 && current > 0) {
      const fraction = -previous / (current - previous);
      crossings.push(index - 1 + fraction);
    }
    previous = current;
  }

  const periods = crossings.length - 1;
  const frequencyHz = periods > 0
    ? periods * sampleRate / (crossings.at(-1) - crossings[0])
    : null;
  return {
    frequencyHz,
    rms: Math.sqrt(sumSquares / samples.length),
    peak,
    sampleCount: samples.length,
    sampleRate,
    positiveCrossings: crossings.length,
    measuredPeriods: Math.max(0, periods),
    windowMs: samples.length / sampleRate * 1000
  };
}

export function isStableFrequency(measurements, targetHz, toleranceHz = 2) {
  if (!Array.isArray(measurements) || measurements.length < 3 || !Number.isFinite(targetHz)) return false;
  const recent = measurements.slice(-3).map((measurement) => measurement.frequencyHz);
  if (recent.some((frequency) => !Number.isFinite(frequency) || Math.abs(frequency - targetHz) > toleranceHz)) return false;
  return Math.max(...recent) - Math.min(...recent) <= toleranceHz;
}
