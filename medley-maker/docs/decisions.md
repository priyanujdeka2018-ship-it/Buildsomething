# Decisions

## 2026-12-19: v1 build

**ffmpeg via one Python script, one filter graph per medley.**
Why: ffmpeg already does trim, acrossfade, afade, loudnorm and MP3 export in one pass.
Tradeoff: filter graphs are harder to read than a pydub script (the alternative), but pydub
holds everything in memory and re-encodes at every step.

**Song pool (`songs.yaml`) separate from medley cue lists.**
Why: the brief describes one row per clip with a file path and times, but Notion's times are
medley positions, not track in-points. Storing each song's in-point once keeps all three
medleys consistent and means changing one value, not three.
Tradeoff: two files to edit instead of one; a row can still override with `in:`.

**Crossfades extend the outgoing clip by the overlap.**
Why: every song then starts at its Notion time and the total matches the target exactly.
Tradeoff: the outgoing song plays a few seconds past its slot under the fade.

**Two-pass loudnorm per clip (measure, then linear gain) to −16 LUFS, −1.5 dBTP.**
Why: linear mode changes volume without the pumping of single-pass dynamic mode.
Tradeoff: one extra quick decode per clip (about 40 s for all three medleys on a laptop CPU).

**Defaults where Notion is silent:** seven song in-points at 0:00 (TODO in `songs.yaml`);
transitions for Medleys 2 and 3 (hard cut into fast songs, 2 s crossfade between slow, fade
down into slow passages); "seamless" in Medley 1 (1→2) as a 1 s crossfade; length measured
up to the last listed end time ("keep 8 playing" is trimmed with a 3 s fade).

**Demucs is an optional subcommand, not a dependency.**
Why: it pulls in PyTorch (GBs) and is only needed if no clean KKHH instrumental is found.
Tradeoff: the `instrumental` command was not run in the build environment (no Demucs
install there); its error path is tested, the separation itself is not.

**Verified with stand-in audio:** eight synthetic tracks (MP3/M4A/WAV, levels −30 to −6 dB).
All three medleys rendered to exactly 4:25 / 4:15 / 4:00, every song was at its Notion time,
mid-clip levels were within 0.3 dB, and the whole file measured −16.0 LUFS.

## 2026-12-19: v2, browser app for phones (replaces the v1 command-line render)

**In-browser app (Svelte 5 + TypeScript + Vite), hosted as a static site.**
Why: no install, works on any recent iPhone or Android, and audio never leaves the device.
Alternative: a local web UI over the v1 Python/ffmpeg engine, which needs Python and ffmpeg on every device.
Tradeoff: the mixing engine had to be rewritten in TypeScript; v1 stays in git history (commit d37c423).

**Mixing done in plain TypeScript (`mixer.ts`), not the Web Audio graph.**
Why: it can be unit-tested in Node, and decoding one song at a time keeps memory to about one decoded song plus
the output (~200 MB worst case for a 4.5 min mix with 5 min songs), which phones can manage.
Tradeoff: mixing runs on the main thread; the page yields between songs, so it stays responsive but not silky.

**Own BS.1770 loudness meter (`loudness.ts`) using libebur128's filter formulation.**
Why: same per-clip levelling as v1. Checked against ffmpeg ebur128 within 0.05 LU on three signals.
Tradeoff: peak control uses sample peak, not true peak; the -1.5 dBFS ceiling leaves room for the difference.
No limiter: a clip that is quiet but peaky is turned up only to the ceiling, so it can sit a little below target.

**MP3 via @breezystack/lamejs in a Web Worker; WAV written directly.** Maintained fork of lamejs, pure JS, no server.

**Audio files stored on the device (IndexedDB, as ArrayBuffers).**
Why: no re-adding files every visit; ArrayBuffer storage works on older iPhone Safari where Blob storage didn't.
Tradeoff: iPhone Safari can clear site storage after about 7 days without use unless the app is added to the
Home Screen; the app asks the browser for persistent storage to reduce this.

**Transition previews unlock the audio player during the tap.** iPhones block sound that starts after an async
delay; the preview player starts a silent clip in the tap, then plays the mixed preview.

**Same timing rules as v1:** crossfades extend the outgoing block so every block starts on its planned time;
10 ms edge fades on cuts; 1 s fade-in after a fade-down; end fade per mix (default 3 s).

**Sangeet seed from CSV files in `samples/sangeet/`**, imported through the same CSV code users get.
Start points are still 0:00 except the KKHH instrumental (1:12): set them in the app.

**Demucs kept as `tools/instrumental.py` (laptop only).** Too heavy for a browser.

**Verified:** 15 unit tests; end-to-end in headless Chrome at iPhone size with eight stand-in tracks (mixed
formats, levels -30 to -6 dB): files matched, start point edited and persisted, transition preview, all three
medleys rendered to 4:25 / 4:15 / 4:00 (+0.04 s MP3 padding), 46/46 song-placement checks, levels within
0.3 dB, -16.3 LUFS, no page errors, files still present after reload. With CPU slowed 4x (mid-range phone):
about 20 s per medley, 3 s per preview. Not yet tested on a real iPhone or Android.

**Left for Claude Code:** practice speed, printable cue sheet, Add to Home Screen (PWA), Cloudflare Pages deploy.
