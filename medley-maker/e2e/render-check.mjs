// End-to-end check in headless Chrome at phone size: add files, set a start point, preview a
// transition, render every sample mix, save them for analysis, and take screenshots.
// Then: practice speed, printed cue sheet (must be one page), install manifest, offline reload + render.
// Usage: npm run build && node e2e/serve.mjs 4173 &  then  node e2e/render-check.mjs <audio-dir> <out-dir>
// (e2e/serve.mjs applies dist/_headers like Cloudflare Pages, so the CSP is enforced; vite preview doesn't.)
// Stand-in audio: e2e/make-test-audio.sh <audio-dir>. Exits non-zero if any check fails.
import { chromium } from 'playwright-core';
import { readdirSync, mkdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const audioDir = resolve(process.argv[2] ?? '../testaudio');
const outDir = resolve(process.argv[3] ?? '../e2e-out');
const throttle = Number(process.env.CPU_THROTTLE ?? 1);
const BASE = process.env.BASE ?? 'http://localhost:4173/';
const failures = [];
const check = (ok, what) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${what}`); if (!ok) failures.push(what); };
mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome',
  args: ['--autoplay-policy=no-user-gesture-required'] });
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, acceptDownloads: true });
await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(BASE).origin });
const page = await context.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
if (throttle > 1) { const cdp = await context.newCDPSession(page); await cdp.send('Emulation.setCPUThrottlingRate', { rate: throttle }); }

const first = await page.goto(BASE);
await page.getByRole('button', { name: 'Mixes' }).waitFor();
check(/connect-src 'self' blob:/.test(first.headers()['content-security-policy'] ?? ''), 'CSP header served (no outside connections allowed)');
const manifest = await page.evaluate(async () => {
  const href = document.querySelector('link[rel=manifest]').href;
  const m = await (await fetch(href)).json();
  const icons = await Promise.all(m.icons.map(async (i) => (await fetch(new URL(i.src, href))).ok));
  return { display: m.display, icons, maskable: m.icons.some((i) => i.purpose === 'maskable'), touch: (await fetch(document.querySelector('link[rel=apple-touch-icon]').href)).ok };
});
check(manifest.display === 'standalone' && manifest.icons.every(Boolean) && manifest.maskable && manifest.touch, 'install manifest and icons load');
const swActive = await page.evaluate(() => navigator.serviceWorker.ready.then((r) => !!r.active));
check(swActive, 'service worker active (offline cache filled)');
await page.screenshot({ path: join(outDir, '1-mixes-no-files.png'), fullPage: true });

// Songs: add all files at once
await page.getByRole('button', { name: /^Songs/ }).click();
const files = readdirSync(audioDir).map((f) => join(audioDir, f));
await page.locator('input[type=file][multiple]').setInputFiles(files);
await page.getByText(/matched to songs/).waitFor({ timeout: 60000 });
console.log('toast:', await page.locator('.toast').innerText());
await page.waitForTimeout(500);
await page.screenshot({ path: join(outDir, '2-songs-added.png'), fullPage: true });

// Song editor: nudge Ek Din Aap's start point by +1 s, then back
await page.locator('article', { hasText: 'Ek Din Aap Yun Humko' }).getByRole('button', { name: 'Set start' }).click();
await page.getByText('Loading waveform').waitFor({ state: 'detached', timeout: 30000 });
await page.getByRole('button', { name: '+1 s' }).click();
await page.waitForTimeout(400);
await page.screenshot({ path: join(outDir, '3-song-editor.png') });
const startVal = await page.getByLabel('Start point (m:ss)').inputValue();
console.log('start point after +1 s:', startVal);
await page.getByRole('button', { name: '−1 s' }).click();
await page.getByRole('button', { name: 'Done' }).click();

// Mixes: preview a transition, then render each medley
await page.getByRole('button', { name: 'Mixes' }).click();
const t0 = Date.now();
await page.getByRole('button', { name: 'Preview this transition' }).first().click();
await page.getByRole('button', { name: 'Preview this transition' }).first().getByText('▶').waitFor({ timeout: 60000 });
console.log(`preview rendered in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
await page.screenshot({ path: join(outDir, '4-mix-editor.png'), fullPage: true });

const chips = page.getByRole('tab');
const n = await chips.count();
for (let i = 0; i < n; i++) {
  await chips.nth(i).click();
  const start = Date.now();
  await page.getByRole('button', { name: /^Make / }).click();
  await page.getByText(/^Done in/).waitFor({ timeout: 300000 });
  const secs = ((Date.now() - start) / 1000).toFixed(1);
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download' }).click()]);
  const path = join(outDir, `medley-${i + 1}.mp3`);
  await dl.saveAs(path);
  console.log(`medley ${i + 1}: rendered in ${secs} s -> ${dl.suggestedFilename()} | ${await page.locator('.render p.small').last().innerText()}`);
}
await page.screenshot({ path: join(outDir, '5-rendered.png'), fullPage: false });

// Practice speed: 90% on the rendered player, pitch kept, time really runs at 0.9x.
await page.getByRole('group', { name: 'Practice speed' }).getByRole('button', { name: '90%' }).click();
const speed = await page.evaluate(async () => {
  const a = document.querySelector('.render audio');
  a.currentTime = 10; await a.play();
  const t0 = a.currentTime, w0 = performance.now();
  await new Promise((r) => setTimeout(r, 3000));
  const ratio = (a.currentTime - t0) / ((performance.now() - w0) / 1000);
  a.pause();
  return { rate: a.playbackRate, pitch: a.preservesPitch, ratio };
});
console.log('practice speed:', JSON.stringify(speed));
check(speed.rate === 0.9 && speed.pitch === true && Math.abs(speed.ratio - 0.9) < 0.08, 'practice speed 90% with pitch kept');
check(await page.getByText(/Plays in \d+:\d\d/).isVisible(), 'practice run length shown');
await page.locator('.render').screenshot({ path: join(outDir, '6-render-panel.png') });

// Switch away and back: the earlier medley is still there to play (no re-render).
await page.getByRole('tab', { name: 'Medley 1' }).click();
check(await page.locator('.render audio').count() === 1, 'rendered medley kept when switching mixes');

// Cue sheet: printed as exactly one page, with every block's start time.
// window.print() would block headless Chrome's own PDF printing, so count the call instead.
await page.evaluate(() => { window.__printed = 0; window.print = () => { window.__printed++; }; });
await page.getByRole('button', { name: /Cue sheet/ }).click();
await page.waitForTimeout(200);
check(await page.evaluate(() => window.__printed) === 1, 'Cue sheet button opens printing');
await page.emulateMedia({ media: 'print' });
await page.screenshot({ path: join(outDir, '7-cue-sheet-print.png'), fullPage: true });
const cueText = await page.locator('.cue-sheet').innerText();
await page.pdf({ path: join(outDir, 'cue-sheet.pdf'), format: 'A4', printBackground: true });
await page.emulateMedia({ media: 'screen' });
const pages = (readFileSync(join(outDir, 'cue-sheet.pdf'), 'latin1').match(/\/Type\s*\/Page[^s]/g) ?? []).length;
check(pages === 1, `cue sheet prints on one page (got ${pages})`);
check(['0:00', '0:40', '1:10', '1:40', '2:05', '2:20', '2:55', '3:35'].every((t) => cueText.includes(t)) && cueText.includes('Fade down 2 s'), 'cue sheet lists Medley 1 start times and transitions');
// Shared as text: no share sheet in headless Chrome, so it falls back to the clipboard.
await page.locator('summary[aria-label="Mix menu"]').click();
await page.getByRole('button', { name: 'Share cue sheet as text' }).click();
await page.waitForTimeout(300);
const clip = await page.evaluate(() => navigator.clipboard.readText());
check(clip.startsWith('Medley 1') && clip.includes('→ Crossfade 1 s'), 'cue sheet shared as text');

// Persistence: reload and confirm files and the start point survive
await page.reload();
await page.getByRole('button', { name: /^Songs/ }).click();
const badge = await page.locator('.badge').count();
console.log('after reload, songs missing files:', badge ? await page.locator('.badge').innerText() : 0);
check(badge === 0, 'song files still on the device after reload');
check(await page.evaluate(() => localStorage.getItem('medley-maker:speed')) === '0.9', 'practice speed remembered');

// Offline: no network at all, reload, and make a medley from the files stored on the device.
await context.setOffline(true);
await page.reload();
await page.getByRole('button', { name: 'Mixes' }).click();
check(await page.getByRole('tab').count() === 9, 'app opens offline');
await page.getByRole('tab').nth(2).click();
await page.getByRole('button', { name: /^Make / }).click();
await page.getByText(/^Done in/).waitFor({ timeout: 300000 });
check(await page.locator('.render audio').count() === 1, 'medley renders offline (MP3 worker cached)');
await page.screenshot({ path: join(outDir, '8-offline.png') });
await context.setOffline(false);

console.log('page errors:', errors.length ? errors : 'none');
check(errors.length === 0, 'no page errors or CSP violations');
await browser.close();
console.log(failures.length ? `\n${failures.length} check(s) failed` : '\nall checks passed');
process.exit(failures.length ? 1 : 0);
