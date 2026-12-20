# Medley Maker

A phone-friendly web app for building song medleys: add your audio files, drag each song's start point
on its waveform, arrange blocks with cuts, crossfades and fade-downs, hear any transition, and get one
evenly levelled MP3 or WAV to download or share. Everything runs in the browser on the device; audio is
never uploaded.

The first project is the sangeet couple medley plan ("Master Song Pool & All Variations"): 14 songs (8 core,
the Main Agar Kahoon backup, 5 option tracks) and 9 mixes. These are Split A (entry) and Split B (performance),
Medleys 1–3, and Variations E–H, with transitions set from the plan's DJ notes. They're waiting for their song files.
To try the backup, duplicate a mix and pick Main Agar Kahoon in place of Ek Din Aap.

## Use it

1. **Songs tab, then Add audio files.** Pick all the tracks at once (MP3, M4A, WAV, FLAC). They are matched
   to songs by name and kept on the device, so they're there next time. Files from streaming apps are locked
   and can't be used; files in the phone's Files app or Downloads work.
2. **Set start.** Each song opens on its waveform. Drag the shaded box, or play and tap **Start here** at the
   part you want. ±1 s / ±0.1 s for fine tuning. One start point per song, used in every mix.
3. **Mixes tab.** Each block shows when it plays. Change lengths with − / + or by typing. Between blocks,
   choose Cut, Crossfade or Fade down, and tap **▶ Hear** to play 5 seconds either side of that join.
4. **Make the medley.** Renders, levels every song to the same loudness, and checks the length against the
   target (within 10 s). Then Download or Share (WhatsApp, Files, AirDrop on phones).

5. **Practise.** Under the finished medley, pick a **Practice speed** (80–100%). It plays slower at the same
   pitch, which helps when learning steps. This is for listening only: Download and Share always give the 100% file.
   Each mix keeps its last render until you reload, so you can switch between mixes and play any of them.
   Transition previews (▶ Hear) use the same speed.
6. **Cue sheet.** **🖨 Cue sheet** (or the mix's ⋯ menu) prints one page for the DJ and anchor: each song's start
   time in the medley, length, how it hands over to the next song, and the note. **Share cue sheet as text** sends
   the same list to WhatsApp or copies it.

**Add to Home Screen.** iPhone: open the site in Safari, tap Share, then *Add to Home Screen*. Android: Chrome
offers *Install app*, or use the project ⋯ menu. Once it has loaded online, it opens and makes medleys with no
network at all. On iPhone, adding it to the Home Screen also stops Safari clearing your stored songs after a
week without use.

Other things in the menus: new projects and mixes, duplicate a mix to try a variation, import/export a mix as
CSV (plan it in Excel), share a project file (the plan only, no audio), output format and loudness.

### CSV format

`song, length, transition, seconds, in, note`. `length` can be replaced by `at` and `until` (positions in
the mix). `transition` is cut, crossfade or fadedown, into the next block. `in` overrides the song's start
point for that block. A song name that isn't in the project becomes a new song needing a file. See
`samples/sangeet/`.

## Develop

```bash
npm install
npm run dev          # local server; open the printed address on your phone (same Wi-Fi)
npm test             # timing, loudness, mixing, CSV and matching tests (no browser needed)
npm run check        # type check
npm run build        # static site in dist/ (also writes dist/sw.js for offline use)
npm run serve        # serve dist/ with the Cloudflare Pages headers (CSP etc.) on :4173
```

End-to-end check in headless Chrome at phone size (renders the three sample medleys from a folder of
audio named like `samples/sangeet/songs.csv`):

```bash
e2e/make-test-audio.sh <audio-folder>          # stand-in tracks (needs ffmpeg), or use your own
npm run build && npm run serve &
CHROME=/path/to/chrome node e2e/render-check.mjs <audio-folder> <output-folder>
```

It also checks practice speed (playback really runs at 0.9×, pitch kept), that the cue sheet prints on one A4 page,
the install manifest and icons, and an offline reload followed by a full render. It also fails on any page error or
CSP violation. It prints PASS/FAIL per check and exits non-zero on failure.

Deploying: see `docs/deploy.md` (Cloudflare Pages, free, auto-deploys from `main`).

## Layout

| Path | What |
|---|---|
| `src/lib/plan.ts` | Turns a mix into exact timings and fades; flags problems |
| `src/lib/loudness.ts` | EBU R128 / BS.1770 loudness meter (matches ffmpeg within 0.05 LU) |
| `src/lib/mixer.ts` | Pure mixing into the output; tested in Node |
| `src/lib/engine.ts` | Browser decoding, one song at a time, then mixing |
| `src/lib/encode.ts`, `mp3.worker.ts` | WAV writer; MP3 encoder in a background worker |
| `src/lib/db.ts`, `store.svelte.ts` | On-device storage (IndexedDB) and app state |
| `src/components/` | Screens: songs, song editor, mix editor, render panel, speed picker, printed cue sheet |
| `src/lib/speed.ts`, `cuesheet.ts` | Practice speed; cue sheet rows and text |
| `src/lib/precache.ts`, `pwa.svelte.ts` | Offline file list and service worker (written by `vite.config.ts`); install/update prompts |
| `public/` | Manifest, icons (`tools/make-icons.py`), `_headers` for Cloudflare Pages, `robots.txt` |
| `e2e/` | Phone-size browser check, Pages-like local server, stand-in audio script |
| `samples/sangeet/` | The three sangeet medleys and song list (seed project) |
| `tools/instrumental.py` | Laptop-only: vocals-free copy of a song with Demucs |

Decisions and tradeoffs: `docs/decisions.md`.
