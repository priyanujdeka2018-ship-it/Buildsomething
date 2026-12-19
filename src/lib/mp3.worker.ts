/// <reference lib="webworker" />
import { Mp3Encoder } from '@breezystack/lamejs';

const CHUNK = 1152 * 20;

function toInt16(src: Float32Array, start: number, end: number): Int16Array {
  const out = new Int16Array(end - start);
  for (let i = start; i < end; i++) {
    const v = Math.max(-1, Math.min(1, src[i]));
    out[i - start] = v < 0 ? v * 0x8000 : v * 0x7fff;
  }
  return out;
}

self.onmessage = (e: MessageEvent<{ left: Float32Array; right: Float32Array; sampleRate: number; kbps: number }>) => {
  try {
    const { left, right, sampleRate, kbps } = e.data;
    const encoder = new Mp3Encoder(2, sampleRate, kbps);
    const parts: Uint8Array[] = [];
    let lastReport = 0;
    for (let i = 0; i < left.length; i += CHUNK) {
      const end = Math.min(left.length, i + CHUNK);
      const data = encoder.encodeBuffer(toInt16(left, i, end), toInt16(right, i, end));
      if (data.length) parts.push(new Uint8Array(data));
      const fraction = end / left.length;
      if (fraction - lastReport > 0.02) { self.postMessage({ type: 'progress', fraction }); lastReport = fraction; }
    }
    const tail = encoder.flush();
    if (tail.length) parts.push(new Uint8Array(tail));
    self.postMessage({ type: 'done', blob: new Blob(parts as BlobPart[], { type: 'audio/mpeg' }) });
  } catch (err) {
    self.postMessage({ type: 'error', message: err instanceof Error ? err.message : String(err) });
  }
};
