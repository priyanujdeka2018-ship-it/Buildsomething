import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { planMix } from '../src/lib/plan';
import { mixFromCsv } from '../src/lib/csv';
import { SANGEET_MIXES, songsFromCsv } from '../src/lib/seed';
import { applySpeed, clampSpeed, practiceSeconds, speedLabel } from '../src/lib/speed';
import { buildCueSheet, cueSheetText } from '../src/lib/cuesheet';
import { precacheList } from '../src/lib/precache';

const read = (p: string) => readFileSync(new URL(`../samples/sangeet/${p}`, import.meta.url), 'utf8');
const songs = songsFromCsv(read('songs.csv'));
const medley1 = mixFromCsv(read('medley-1.csv'), 'Medley 1', songs).mix; // default 3 s end fade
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

describe('sangeet plan (seed project)', () => {
  // Lengths from the plan document, in plan order.
  const expected: Record<string, string> = {
    'split-a.csv': '1:30', 'split-b.csv': '4:00', 'medley-1.csv': '4:25', 'medley-2.csv': '4:15', 'medley-3.csv': '4:00',
    'variation-e.csv': '4:15', 'variation-f.csv': '4:15', 'variation-g.csv': '4:20', 'variation-h.csv': '4:30',
  };
  const mixes = SANGEET_MIXES.map(({ file, title, csv }) => ({ file, ...mixFromCsv(csv, title, songs) }));

  it('checks every shipped mix', () => expect(mixes.map((m) => m.file)).toEqual(Object.keys(expected)));

  it('has the 8 core songs, the backup and the 5 option tracks', () => {
    expect(songs).toHaveLength(14);
    for (const id of ['main-agar-kahoon', 'saanso-ko-saanso', 'are-re-are', 'gori-gori', 'pretty-woman', 'maahi-ve']) {
      expect(songs.some((s) => s.id === id)).toBe(true);
    }
    expect(songs.find((s) => s.id === 'kkhh-instrumental')!.inPoint).toBe(72);
  });

  it.each(Object.entries(expected))('%s runs %s with every song known and no problems', (file, length) => {
    const m = mixes.find((x) => x.file === file)!;
    expect(m.newSongs).toEqual([]);
    const plan = planMix(m.mix, songs);
    expect(plan.issues).toEqual([]);
    expect(buildCueSheet(m.mix, plan, 'Sangeet').total).toBe(length);
  });

  it('follows the DJ notes', () => {
    const slow = new Set(['kkhh-title', 'ek-din-aap', 'suno-na', 'saanso-ko-saanso']);
    const upbeat = new Set(['ladki-badi-anjani', 'koi-mil-gaya', 'aankhein-khuli', 'are-re-are', 'gori-gori', 'pretty-woman', 'maahi-ve']);
    for (const { file, mix } of mixes) {
      mix.clips.slice(0, -1).forEach((c, i) => {
        const next = mix.clips[i + 1].songId!;
        const where = `${file} block ${i + 1}`;
        // KKHH instrumental -> vocals: seamless join
        if (c.songId === 'kkhh-instrumental' && next === 'kkhh-title') expect([where, c.transition, c.seconds]).toEqual([where, 'crossfade', 1]);
        // into the violin bridge from a romantic song: fade down
        if (next === 'mohabbatein-theme' && slow.has(c.songId!)) expect([where, c.transition]).toEqual([where, 'fadedown']);
        // out of the violin bridge, and between upbeat songs: hard cuts
        if (upbeat.has(next) && (c.songId === 'mohabbatein-theme' || upbeat.has(c.songId!))) expect([where, c.transition]).toEqual([where, 'cut']);
        // between slow and mid-tempo songs: soft 1.5–2 s crossfades
        if (slow.has(c.songId!) && slow.has(next)) expect([where, c.transition, c.seconds >= 1.5 && c.seconds <= 2]).toEqual([where, 'crossfade', true]);
      });
    }
  });
});
