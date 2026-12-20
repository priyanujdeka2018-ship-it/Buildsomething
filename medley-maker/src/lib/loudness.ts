/**
 * Integrated loudness (ITU-R BS.1770-4 / EBU R128), for any sample rate.
 * K-weighting filters use libebur128's formulation, which reproduces the standard's 48 kHz
 * coefficients exactly and adapts them to other sample rates.
 */

interface Biquad { b: [number, number, number]; a: [number, number, number] }

function highShelf(fs: number): Biquad {
  const f0 = 1681.974450955533, G = 3.999843853973347, Q = 0.7071752369554196;
  const K = Math.tan((Math.PI * f0) / fs);
  const Vh = 10 ** (G / 20), Vb = Vh ** 0.4996667741545416;
  const a0 = 1 + K / Q + K * K;
  return {
    b: [(Vh + (Vb * K) / Q + K * K) / a0, (2 * (K * K - Vh)) / a0, (Vh - (Vb * K) / Q + K * K) / a0],
    a: [1, (2 * (K * K - 1)) / a0, (1 - K / Q + K * K) / a0],
  };
}

function highPass(fs: number): Biquad {
  const f0 = 38.13547087602444, Q = 0.5003270373238773;
  const K = Math.tan((Math.PI * f0) / fs);
  const a0 = 1 + K / Q + K * K;
  return { b: [1, -2, 1], a: [1, (2 * (K * K - 1)) / a0, (1 - K / Q + K * K) / a0] };
}

function filter(x: Float32Array, f: Biquad): Float64Array {
  const y = new Float64Array(x.length);
  const [b0, b1, b2] = f.b, [, a1, a2] = f.a;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const xi = x[i];
    const yi = b0 * xi + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    y[i] = yi; x2 = x1; x1 = xi; y2 = y1; y1 = yi;
  }
  return y;
}

function filterChain(x: Float32Array, fs: number): Float64Array {
  const shelf = filter(x, highShelf(fs));
  // second stage on the Float64 result
  const hp = highPass(fs);
  const y = new Float64Array(shelf.length);
  const [b0, b1, b2] = hp.b, [, a1, a2] = hp.a;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < shelf.length; i++) {
    const xi = shelf[i];
    const yi = b0 * xi + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    y[i] = yi; x2 = x1; x1 = xi; y2 = y1; y1 = yi;
  }
  return y;
}

/** Returns integrated loudness in LUFS, or -Infinity for silence. */
export function integratedLoudness(channels: Float32Array[], fs: number): number {
  const weighted = channels.map((c) => filterChain(c, fs));
  const length = weighted[0]?.length ?? 0;
  const block = Math.round(0.4 * fs), step = Math.round(0.1 * fs);
  const powers: number[] = [];
  if (length < block) {
    // Shorter than one gating block: ungated mean square.
    let sum = 0;
    for (const w of weighted) { let s = 0; for (let i = 0; i < length; i++) s += w[i] * w[i]; sum += length ? s / length : 0; }
    return sum > 0 ? -0.691 + 10 * Math.log10(sum) : -Infinity;
  }
  for (let start = 0; start + block <= length; start += step) {
    let sum = 0;
    for (const w of weighted) { let s = 0; for (let i = start; i < start + block; i++) s += w[i] * w[i]; sum += s / block; }
    powers.push(sum);
  }
  const lufs = (p: number) => -0.691 + 10 * Math.log10(p);
  const absGated = powers.filter((p) => p > 0 && lufs(p) > -70);
  if (!absGated.length) return -Infinity;
  const relThreshold = lufs(absGated.reduce((a, b) => a + b, 0) / absGated.length) - 10;
  const relGated = absGated.filter((p) => lufs(p) > relThreshold);
  return lufs(relGated.reduce((a, b) => a + b, 0) / relGated.length);
}

export function peakDb(channels: Float32Array[]): number {
  let peak = 0;
  for (const c of channels) for (let i = 0; i < c.length; i++) { const v = Math.abs(c[i]); if (v > peak) peak = v; }
  return peak > 0 ? 20 * Math.log10(peak) : -Infinity;
}

/** Gain in dB that brings a clip to the target loudness without its peak going over the limit. */
export function normalisingGainDb(channels: Float32Array[], fs: number, targetLufs: number, peakLimitDb: number): number {
  const measured = integratedLoudness(channels, fs);
  if (!Number.isFinite(measured)) return 0;
  const gain = targetLufs - measured;
  const peak = peakDb(channels);
  return Number.isFinite(peak) ? Math.min(gain, peakLimitDb - peak) : gain;
}
