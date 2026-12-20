# Medley Maker

A phone-friendly web app for building song medleys: add your audio files, drag each song's start point
on its waveform, arrange blocks with cuts, crossfades and fade-downs, hear any transition, and get one
evenly levelled MP3 or WAV to download or share. Everything runs in the browser on the device; audio is
never uploaded.

The first project is the sangeet trial (Notion: Wedding HQ › Deliverables › "Sangeet medley options 1–3"):
three medleys preloaded, waiting for their song files.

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
npm run build        # static site in dist/
```

End-to-end check in headless Chrome at phone size (renders the three sample medleys from a folder of
audio named like `samples/sangeet/songs.csv`):

```bash
npm run build && npx vite preview --port 4173 &
CHROME=/path/to/chrome node e2e/render-check.mjs <audio-folder> <output-folder>
```

## Layout

| Path | What |
|---|---|
| `src/lib/plan.ts` | Turns a mix into exact timings and fades; flags problems |
| `src/lib/loudness.ts` | EBU R128 / BS.1770 loudness meter (matches ffmpeg within 0.05 LU) |
| `src/lib/mixer.ts` | Pure mixing into the output; tested in Node |
| `src/lib/engine.ts` | Browser decoding, one song at a time, then mixing |
| `src/lib/encode.ts`, `mp3.worker.ts` | WAV writer; MP3 encoder in a background worker |
| `src/lib/db.ts`, `store.svelte.ts` | On-device storage (IndexedDB) and app state |
| `src/components/` | Screens: songs, song editor, mix editor, render panel |
| `samples/sangeet/` | The three sangeet medleys and song list (seed project) |
| `tools/instrumental.py` | Laptop-only: vocals-free copy of a song with Demucs |

Decisions and tradeoffs: `docs/decisions.md`.
