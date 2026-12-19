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
