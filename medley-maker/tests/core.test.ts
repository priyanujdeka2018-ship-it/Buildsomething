import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { parseTime, formatTime } from '../src/lib/time';
import { planMix } from '../src/lib/plan';
import { integratedLoudness, normalisingGainDb } from '../src/lib/loudness';
import { addClip, createOutput, sliceSource, limitMaster, clipsInWindow } from '../src/lib/mixer';
import { mixFromCsv, mixToCsv, parseCsv } from '../src/lib/csv';
import { matchFile } from '../src/lib/match';
import { songsFromCsv } from '../src/lib/seed';
import type { Song } from '../src/lib/types';

const read = (p: string) => readFileSync(new URL(`../samples/sangeet/${p}`, import.meta.url), 'utf8');
const songs: Song[] = songsFromCsv(read('songs.csv'));
const medley = (n: number) => mixFromCsv(read(`medley-${n}.csv`), `Medley ${n}`, songs);
const SR = 8000; // small rate keeps the mixing tests fast

function tone(freq: number, seconds: number, amp: number, sr = SR): Float32Array[] {
  const x = new Float32Array(Math.round(seconds * sr));
  for (let i = 0; i < x.length; i++) x[i] = amp * Math.sin((2 * Math.PI * freq * i) / sr);
  return [x, x.slice()];
}
const rms = (x: Float32Array, a: number, b: number) => {
  let s = 0; for (let i = a; i < b; i++) s += x[i] * x[i]; return Math.sqrt(s / (b - a));
};

describe('time', () => {
  it('parses and formats', () => {
    expect(parseTime('1:12')).toBe(72);
    expect(parseTime('0:01:12.5')).toBe(72.5);
    expect(parseTime('1m12')).toBeNull();
    expect(formatTime(72)).toBe('1:12');
    expect(formatTime(72.44)).toBe('1:12.4');
    expect(formatTime(59.96)).toBe('1:00');
    expect(formatTime(5.5)).toBe('0:05.5');
  });
});

describe('sample cue lists', () => {
  it.each([[1, 265], [2, 255], [3, 240]])('medley %i matches the Notion length', (n, total) => {
    const { mix, newSongs, warnings } = medley(n);
    expect(newSongs).toEqual([]);
    expect(warnings).toEqual([]);
    const plan = planMix(mix, songs);
    expect(plan.issues).toEqual([]);
    expect(plan.total).toBe(total);
  });

  it('keeps every block on its planned time despite crossfades', () => {
    const plan = planMix(medley(1).mix, songs);
    expect(plan.clips.map((c) => c.start)).toEqual([0, 40, 70, 100, 125, 140, 175, 215]);
    expect(plan.clips[0].renderLength).toBe(41); // 1 s crossfade overlap
    expect(plan.clips[0].sourceIn).toBe(72);     // KKHH instrumental from 1:12
    expect(plan.clips[4].fadeIn.seconds).toBe(1); // after the 2 s fade down
  });

  it('flags a fade longer than its block', () => {
    const { mix } = medley(1);
    mix.clips[4].transition = 'crossfade'; mix.clips[4].seconds = 20;
    expect(planMix(mix, songs).issues[0].message).toMatch(/longer than/);
  });
});

describe('loudness', () => {
  it('matches BS.1770 reference values', () => {
    // 997 Hz full-scale sine in both channels reads 0 LUFS; in one channel -3.01 LUFS.
    const [l] = tone(997, 5, 1, 48000);
    expect(integratedLoudness([l, l], 48000)).toBeCloseTo(0, 1);
    expect(integratedLoudness([l, new Float32Array(l.length)], 48000)).toBeCloseTo(-3.01, 1);
    const [l44] = tone(997, 5, 1, 44100);
    expect(integratedLoudness([l44, l44], 44100)).toBeCloseTo(0, 1);
  });

  it('brings quiet and loud clips to the same level, respecting the peak limit', () => {
    const quiet = tone(1000, 5, 0.03, 48000), loud = tone(1000, 5, 0.9, 48000);
    const gq = normalisingGainDb(quiet, 48000, -16, -1.5), gl = normalisingGainDb(loud, 48000, -16, -1.5);
    expect(20 * Math.log10(0.03) + gq).toBeCloseTo(20 * Math.log10(0.9) + gl, 1);
    const peaky = tone(1000, 5, 0.9, 48000);
    expect(normalisingGainDb(peaky, 48000, 0, -1.5)).toBeLessThanOrEqual(-1.5 - 20 * Math.log10(0.9) + 1e-4);
  });
});

describe('mixer', () => {
  it('places each song in its slot and makes the exact total length', () => {
    const mix = { id: 'm', title: 't', endFade: 1, clips: [
      { id: 'a', kind: 'song' as const, songId: 'suno-na', length: 4, transition: 'crossfade' as const, seconds: 1 },
      { id: 'b', kind: 'silence' as const, length: 1, transition: 'cut' as const, seconds: 0 },
      { id: 'c', kind: 'song' as const, songId: 'koi-mil-gaya', length: 3, transition: 'cut' as const, seconds: 0 },
    ] };
    const plan = planMix(mix, songs);
    const out = createOutput(plan.total, SR);
    expect(out[0].length).toBe(8 * SR);
    const a = tone(300, 60, 0.5), c = tone(700, 60, 0.5);
    addClip(out, sliceSource(a, plan.clips[0], SR), plan.clips[0], SR, 0);
    addClip(out, sliceSource(c, plan.clips[2], SR), plan.clips[2], SR, 0);
    expect(rms(out[0], 1 * SR, 3 * SR)).toBeCloseTo(0.5 / Math.SQRT2, 2);   // song A, full level
    expect(rms(out[0], 4.2 * SR, 4.4 * SR)).toBeGreaterThan(0.25);          // A still fading over the silence slot
    expect(rms(out[0], 4.9 * SR, 4.99 * SR)).toBeLessThan(0.05);            // A almost gone, C not started
    expect(rms(out[0], 5.02 * SR, 5.5 * SR)).toBeCloseTo(0.5 / Math.SQRT2, 2); // C starts exactly at 5 s
    expect(rms(out[0], 7.95 * SR, 8 * SR)).toBeLessThan(0.05);              // end fade
  });

  it('renders only a window for previews', () => {
    const plan = planMix(medley(1).mix, songs);
    const win = { from: 35, to: 45 };
    expect(clipsInWindow(plan.clips, win).map((c) => c.songId)).toEqual(['kkhh-instrumental', 'kkhh-title']);
  });

  it('pulls the master down when it peaks over the limit', () => {
    const out = [new Float32Array([0.5, -1.2, 0.3]), new Float32Array([0.1, 0.2, 0.3])];
    expect(limitMaster(out, -1)).toBeLessThan(0);
    expect(Math.max(...out[0].map(Math.abs))).toBeCloseTo(10 ** (-1 / 20), 5);
  });
});

describe('csv', () => {
  it('round-trips a mix through export and import', () => {
    const { mix } = medley(2);
    const again = mixFromCsv(mixToCsv(mix, songs), 'again', songs).mix;
    expect(again.clips.map((c) => [c.songId, c.length, c.transition, c.seconds]))
      .toEqual(mix.clips.map((c, i) => [c.songId, c.length, i === mix.clips.length - 1 ? 'cut' : c.transition,
        i === mix.clips.length - 1 || c.transition === 'cut' ? 0 : c.seconds]));
  });

  it('accepts lengths, silence, unknown songs and quoted commas', () => {
    const csv = 'song,length,transition,seconds\n"Tujhe Dekha To, DDLJ",0:30,fade down,3\nsilence,0:02,,\nkoi mil gaya,0:40,,\n';
    const { mix, newSongs } = mixFromCsv(csv, 'x', songs);
    expect(newSongs.map((s) => s.title)).toEqual(['Tujhe Dekha To, DDLJ']);
    expect(mix.clips.map((c) => c.kind)).toEqual(['song', 'silence', 'song']);
    expect(mix.clips[0].transition).toBe('fadedown');
    expect(mix.clips[2].songId).toBe('koi-mil-gaya');
  });

  it('gives a row number on bad input', () => {
    expect(() => mixFromCsv('song,length\nsuno-na,abc\n', 'x', songs)).toThrow(/Row 2/);
    expect(parseCsv('a;b\n1;2').length).toBe(2);
  });
});

describe('file matching', () => {
  it('matches exact names, titles inside file names, and skips taken songs', () => {
    expect(matchFile('koi-mil-gaya.m4a', songs)?.id).toBe('koi-mil-gaya');
    expect(matchFile('01 - Koi Mil Gaya (From KKHH) [320kbps].mp3', songs)?.id).toBe('koi-mil-gaya');
    expect(matchFile('Ladki Badi Anjani Hai.mp3', songs, new Set(['ladki-badi-anjani']))).toBeNull();
    expect(matchFile('random voice note.m4a', songs)).toBeNull();
  });
});
