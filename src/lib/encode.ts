/** WAV is written directly; MP3 is encoded in a worker so the page stays responsive. */

export function encodeWav(channels: Float32Array[], sampleRate: number): Blob {
  const n = channels[0].length, numCh = channels.length, bytes = n * numCh * 2;
  const view = new DataView(new ArrayBuffer(44 + bytes));
  const text = (o: number, s: string) => [...s].forEach((ch, i) => view.setUint8(o + i, ch.charCodeAt(0)));
  text(0, 'RIFF'); view.setUint32(4, 36 + bytes, true); text(8, 'WAVE'); text(12, 'fmt ');
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, numCh, true);
  view.setUint32(24, sampleRate, true); view.setUint32(28, sampleRate * numCh * 2, true);
  view.setUint16(32, numCh * 2, true); view.setUint16(34, 16, true); text(36, 'data'); view.setUint32(40, bytes, true);
  let o = 44;
  for (let i = 0; i < n; i++) {
    for (let c = 0; c < numCh; c++) {
      const v = Math.max(-1, Math.min(1, channels[c][i]));
      view.setInt16(o, v < 0 ? v * 0x8000 : v * 0x7fff, true); o += 2;
    }
  }
  return new Blob([view.buffer], { type: 'audio/wav' });
}

export function encodeMp3(
  channels: [Float32Array, Float32Array], sampleRate: number, kbps: number,
  onProgress: (fraction: number) => void = () => {},
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./mp3.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e: MessageEvent) => {
      if (e.data.type === 'progress') onProgress(e.data.fraction);
      else if (e.data.type === 'done') { worker.terminate(); resolve(e.data.blob as Blob); }
      else if (e.data.type === 'error') { worker.terminate(); reject(new Error(e.data.message)); }
    };
    worker.onerror = (e) => { worker.terminate(); reject(new Error(e.message || 'MP3 encoder failed.')); };
    const left = channels[0].slice(), right = channels[1].slice();
    worker.postMessage({ left, right, sampleRate, kbps }, [left.buffer, right.buffer]);
  });
}
