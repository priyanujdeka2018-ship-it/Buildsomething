# Medley Maker

Turns a cue list into one trial medley MP3, so the three sangeet medley options
(Notion: Wedding HQ › Deliverables › "Sangeet medley options 1–3 (cue lists)")
can be heard end to end before choosing one. The DJ makes the final cuts; this is
for the trial only.

## One-time setup

1. Install **ffmpeg** (includes ffprobe). Mac: `brew install ffmpeg`. Windows: `winget install ffmpeg`.
2. Install Python 3.10+ and the one library: `pip install -r requirements.txt`
3. Copy your audio files into `audio/` using the names in `cues/songs.yaml`
   (or edit the names there). MP3, M4A and WAV all work. The `audio/` folder is
   never committed, because the tracks are bought music.

## Before you judge a medley: set start points

Open `cues/songs.yaml`. Each song has `in:`, which is where its clip starts in the **original**
track. Only the KKHH instrumental is set (1:12, from Notion). The other seven are `0:00`, so
they play their intros. Set each one to the hook or chorus you'd dance to. The same start
point is used in all three medleys.

## Use

```bash
python medley.py plan   cues/medley-*.yaml     # print the timelines, no audio needed
python medley.py render cues/medley-*.yaml     # write output/medley-1.mp3 … medley-3.mp3
python medley.py render cues/medley-2.yaml     # just one
```

Each render prints the timeline (song, start in the medley, length, start in the original
track, transition) and checks the MP3's length against the Notion target (OK within 10 s).

### Cue list format (`cues/medley-N.yaml`)

```yaml
- song: suno-na                       # a key from songs.yaml
  at: "1:40"                          # position in the medley (from Notion)
  until: "2:05"
  into: {type: fadedown, seconds: 2}  # cut | crossfade | fadedown
```

- `cut`: hard cut (with a 10 ms edge fade so it doesn't click).
- `crossfade`: the two songs overlap for `seconds`. The outgoing song runs on for that long,
  so every later song still starts on its Notion time.
- `fadedown`: the song fades out over its last `seconds`, then the next one fades in briefly.
- Optional `in:` on a row overrides that song's start point for this medley only.

### Instrumental (only if no clean KKHH instrumental is available)

```bash
uv tool install demucs==4.1.0      # or: pip install demucs==4.1.0  (maintained fork, adefossez/demucs)
python medley.py instrumental audio/kkhh-title.m4a
```

This writes `audio/kkhh-title (instrumental).wav`. Point `kkhh-instrumental`'s `file:` at it,
and set its `in:` to match the vocal track's timing. CPU takes about 1.5x the track length.

## Tests

```bash
pip install pytest && python -m pytest -q
```

## Not in v1

Beat matching, tempo change, stem remixing, a GUI, and streaming playlists. Decisions are in `docs/decisions.md`.
