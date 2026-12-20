import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { planMix } from '../src/lib/plan';
import { mixFromCsv } from '../src/lib/csv';
import { songsFromCsv } from '../src/lib/seed';
import { applySpeed, clampSpeed, practiceSeconds, speedLabel } from '../src/lib/speed';
import { buildCueSheet, cueSheetText } from '../src/lib/cuesheet';
import { precacheList } from '../src/lib/precache';

const read = (p: string) => readFileSync(new URL(`../samples/sangeet/${p}`, import.meta.url), 'utf8');
const songs = songsFromCsv(read('songs.csv'));
const medley1 = mixFromCsv(read('medley-1.csv'), 'Medley 1', songs).mix;
medley1.target = 265;

describe('practice speed', () => {
  it('keeps speeds within 80–100% in 5% steps', () => {
    expect(clampSpeed(0.9)).toBe(0.9);
    expect(clampSpeed(0.5)).toBe(0.8);
    expect(clampSpeed(1.5)).toBe(1);
    expect(clampSpeed(0.87)).toBe(0.85);
    expect(clampSpeed('0.95')).toBe(0.95);
    expect(clampSpeed('junk')).toBe(1);
    expect(clampSpeed(null)).toBe(1);
    expect(speedLabel(0.85)).toBe('85%');
  });
  it('works out how long a practice run takes', () => {
    expect(practiceSeconds(265, 0.8)).toBeCloseTo(331.25);
    expect(practiceSeconds(265, 1)).toBe(265);
  });
  it('sets the rate with pitch kept, including prefixed names', () => {
    const el = {} as HTMLMediaElement & Record<string, unknown>;
    applySpeed(el, 0.9);
    expect(el.playbackRate).toBe(0.9);
    expect(el.defaultPlaybackRate).toBe(0.9);
    expect(el.preservesPitch).toBe(true);
    expect(el.webkitPreservesPitch).toBe(true);
    applySpeed(el, 3);
    expect(el.playbackRate).toBe(1);
  });
});

describe('cue sheet', () => {
  const sheet = buildCueSheet(medley1, planMix(medley1, songs), 'Sangeet');
  it('lists every block with its start, length and hand-over', () => {
    expect(sheet.rows).toHaveLength(8);
    expect(sheet.total).toBe('4:25');
    expect(sheet.target).toBe('4:25');
    expect(sheet.rows[0]).toMatchObject({ n: 1, start: '0:00', song: 'KKHH instrumental', length: '0:40', from: '1:12', transition: 'Crossfade 1 s' });
    expect(sheet.rows[3]).toMatchObject({ start: '1:40', length: '0:25', transition: 'Fade down 2 s' });
    expect(sheet.rows[4]).toMatchObject({ start: '2:05', transition: 'Cut', note: 'Bridge: hold a pose' });
    expect(sheet.rows[7]).toMatchObject({ start: '3:35', length: '0:50', transition: 'End: fade out 3 s' });
  });
  it('starts match the planned mix positions (so they line up with the rendered file)', () => {
    const starts = sheet.rows.map((r) => r.start);
    expect(starts).toEqual(['0:00', '0:40', '1:10', '1:40', '2:05', '2:20', '2:55', '3:35']);
  });
  it('shows fractional seconds only when needed', () => {
    const m = structuredClone(medley1);
    m.clips[0].length = 40.5;
    const s = buildCueSheet(m, planMix(m, songs), 'Sangeet');
    expect(s.rows[0].length).toBe('0:40.5');
    expect(s.rows[1].start).toBe('0:40.5');
  });
  it('has a plain-text form for sharing', () => {
    const text = cueSheetText(sheet);
    expect(text.split('\n')[0]).toBe('Medley 1');
    expect(text).toContain('1. 0:00  KKHH instrumental (0:40) → Crossfade 1 s');
    expect(text).toContain('    Bridge: hold a pose');
  });
});

describe('offline precache list', () => {
  it('includes the page, built assets, worker and icons; skips maps and the service worker', () => {
    const list = precacheList(['index.html', 'assets/index-a1.js', 'assets/index-a1.js.map', 'assets/mp3.worker-b2.js', 'sw.js', 'icons/icon-192.png', 'manifest.webmanifest', '_headers', 'robots.txt']);
    expect(list).toEqual(['./', './assets/index-a1.js', './assets/mp3.worker-b2.js', './icons/icon-192.png', './manifest.webmanifest']);
  });
});
