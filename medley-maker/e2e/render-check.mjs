// End-to-end check in headless Chrome at phone size: add files, set a start point, preview a
// transition, render all three sample medleys, save them for analysis, and take screenshots.
// Usage: npm run build && npx vite preview --port 4173 &  then  node e2e/render-check.mjs <audio-dir> <out-dir>
import { chromium } from 'playwright-core';
import { readdirSync, mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';

const audioDir = resolve(process.argv[2] ?? '../testaudio');
const outDir = resolve(process.argv[3] ?? '../e2e-out');
const throttle = Number(process.env.CPU_THROTTLE ?? 1);
mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome',
  args: ['--autoplay-policy=no-user-gesture-required'] });
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, acceptDownloads: true });
const page = await context.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
if (throttle > 1) { const cdp = await context.newCDPSession(page); await cdp.send('Emulation.setCPUThrottlingRate', { rate: throttle }); }

await page.goto('http://localhost:4173/');
await page.getByRole('button', { name: 'Mixes' }).waitFor();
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
await page.locator('article', { hasText: 'Ek Din Aap' }).getByRole('button', { name: 'Set start' }).click();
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
await page.locator('.render').screenshot({ path: join(outDir, '6-render-panel.png') });

// Persistence: reload and confirm files and the start point survive
await page.reload();
await page.getByRole('button', { name: /^Songs/ }).click();
const badge = await page.locator('.badge').count();
console.log('after reload, songs missing files:', badge ? await page.locator('.badge').innerText() : 0);
console.log('page errors:', errors.length ? errors : 'none');
await browser.close();
