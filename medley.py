#!/usr/bin/env python3
"""Medley Maker: turn a cue list into one trial medley MP3.

Commands
  render       Render one or more medleys:      python medley.py render cues/medley-1.yaml
  plan         Print the timeline, no audio:    python medley.py plan cues/medley-*.yaml
  instrumental Make a vocals-free copy (Demucs): python medley.py instrumental audio/song.m4a

Requires ffmpeg and ffprobe on PATH, and PyYAML. Demucs only for `instrumental`.
"""

from __future__ import annotations

import argparse
import json
import re
import shutil
import subprocess
import sys
import tempfile
from dataclasses import dataclass
from pathlib import Path

import yaml

# Loudness target for every clip (EBU R128). -16 LUFS is a common
# streaming level; -1.5 dBTP leaves headroom so the MP3 doesn't clip.
LOUDNESS = {"I": -16.0, "TP": -1.5, "LRA": 11.0}
SAMPLE_RATE = 44100
EDGE_FADE = 0.01      # 10 ms fade on every hard edge, so cuts don't click
LENGTH_TOLERANCE = 10.0  # seconds; the "done when" rule from the brief
TRANSITIONS = {"cut", "crossfade", "fadedown"}


class CueError(Exception):
    """A problem in a cue list or the audio it points to."""


# ---------- time helpers ----------

def parse_time(value) -> float:
    """'1:12' -> 72.0, '0:01:12.5' -> 72.5, 72 -> 72.0."""
    if isinstance(value, (int, float)):
        return float(value)
    text = str(value).strip()
    if not re.fullmatch(r"\d+(:\d{1,2}){0,2}(\.\d+)?", text):
        raise CueError(f"Bad time '{value}'. Use m:ss, h:mm:ss or seconds.")
    seconds = 0.0
    for part in text.split(":"):
        seconds = seconds * 60 + float(part)
    return seconds


def fmt_time(seconds: float) -> str:
    seconds = max(0.0, seconds)
    minutes, secs = divmod(seconds, 60)
    return f"{int(minutes)}:{secs:04.1f}"


# ---------- the plan ----------

@dataclass
class Clip:
    song: str          # key in songs.yaml
    title: str
    file: Path
    at: float          # where it starts in the medley
    until: float       # where the next clip takes over
    source_in: float   # where it starts in the original track
    transition: str    # into the next clip: cut | crossfade | fadedown
    seconds: float     # length of that transition
    fade_in: float = 0.0  # set for the clip that follows a fadedown

    @property
    def slot(self) -> float:
        return self.until - self.at

    @property
    def render_length(self) -> float:
        # A crossfade overlaps the next clip, so the outgoing clip runs
        # longer by the overlap; that keeps every later clip on its Notion time.
        return self.slot + (self.seconds if self.transition == "crossfade" else 0.0)


@dataclass
class Medley:
    name: str
    title: str
    target: float
    clips: list[Clip]
    end_fade: float


AUDIO_EXTS = (".mp3", ".m4a", ".wav", ".flac", ".aac")


def resolve_file(audio_dir: Path, name: str) -> Path:
    """Find the file; if the extension differs (song.m4a vs song.mp3), still find it."""
    path = audio_dir / name
    if path.exists():
        return path
    for ext in AUDIO_EXTS:
        alt = path.with_suffix(ext)
        if alt.exists():
            return alt
    return path  # missing; check_audio reports it


def load_songs(path: Path, audio_dir: Path) -> dict:
    data = yaml.safe_load(path.read_text()) or {}
    songs = {}
    for key, info in (data.get("songs") or {}).items():
        if "file" not in info:
            raise CueError(f"songs.yaml: '{key}' has no file.")
        songs[key] = {
            "title": info.get("title", key),
            "file": resolve_file(audio_dir, info["file"]),
            "in": parse_time(info.get("in", 0)),
        }
    return songs


def load_medley(cue_path: Path, songs: dict) -> Medley:
    data = yaml.safe_load(cue_path.read_text()) or {}
    rows = data.get("clips") or []
    if not rows:
        raise CueError(f"{cue_path.name}: no clips.")

    clips: list[Clip] = []
    for i, row in enumerate(rows, start=1):
        key = row.get("song")
        if key not in songs:
            raise CueError(f"{cue_path.name} row {i}: song '{key}' is not in songs.yaml.")
        song = songs[key]
        into = row.get("into") or {"type": "cut"}
        kind = into.get("type", "cut")
        if kind not in TRANSITIONS:
            raise CueError(f"{cue_path.name} row {i}: transition '{kind}' must be one of {sorted(TRANSITIONS)}.")
        seconds = float(into.get("seconds", 0 if kind == "cut" else 2))
        clips.append(Clip(
            song=key, title=song["title"], file=song["file"],
            at=parse_time(row["at"]), until=parse_time(row["until"]),
            source_in=parse_time(row["in"]) if "in" in row else song["in"],
            transition=kind, seconds=seconds,
        ))

    # Checks: clips must butt up against each other, in order, with room for their fades.
    if clips[0].at != 0:
        raise CueError(f"{cue_path.name}: the first clip must start at 0:00.")
    for i, clip in enumerate(clips, start=1):
        if clip.slot <= 0:
            raise CueError(f"{cue_path.name} row {i}: 'until' must be after 'at'.")
        if i < len(clips) and clips[i].at != clip.until:
            raise CueError(f"{cue_path.name} row {i}: ends at {fmt_time(clip.until)} "
                           f"but row {i + 1} starts at {fmt_time(clips[i].at)}.")
        if clip.transition != "cut" and clip.seconds >= clip.slot:
            raise CueError(f"{cue_path.name} row {i}: a {clip.seconds}s {clip.transition} "
                           f"doesn't fit in a {clip.slot}s clip.")
    clips[-1].transition = "end"
    for prev, nxt in zip(clips, clips[1:]):
        if prev.transition == "fadedown":
            nxt.fade_in = min(1.0, prev.seconds / 2)

    return Medley(
        name=cue_path.stem,
        title=data.get("title", cue_path.stem),
        target=parse_time(data.get("target", clips[-1].until)),
        clips=clips,
        end_fade=float(data.get("end_fade", 3)),
    )


# ---------- ffmpeg ----------

def run(cmd: list[str]) -> subprocess.CompletedProcess:
    result = subprocess.run(cmd, capture_output=True, text=True)
    if result.returncode != 0:
        tail = "\n".join(result.stderr.strip().splitlines()[-15:])
        raise CueError(f"ffmpeg failed:\n{tail}")
    return result


def duration(path: Path) -> float:
    out = run(["ffprobe", "-v", "error", "-show_entries", "format=duration",
               "-of", "default=nw=1:nk=1", str(path)]).stdout.strip()
    return float(out)


def check_audio(medley: Medley) -> None:
    missing = sorted({str(c.file) for c in medley.clips if not c.file.exists()})
    if missing:
        raise CueError("Audio files not found:\n  " + "\n  ".join(missing)
                       + "\nPut them in the audio folder or fix the names in cues/songs.yaml.")
    lengths: dict[Path, float] = {}
    for c in medley.clips:
        lengths.setdefault(c.file, duration(c.file))
        if c.source_in + c.render_length > lengths[c.file]:
            raise CueError(f"'{c.title}': starting at {fmt_time(c.source_in)} for "
                           f"{c.render_length:.1f}s runs past the end of the track "
                           f"({fmt_time(lengths[c.file])}). Use an earlier 'in' point.")


def measure_loudness(clip: Clip) -> dict:
    """First pass of two-pass loudnorm: measure this clip's loudness."""
    target = ":".join(f"{k}={v}" for k, v in LOUDNESS.items())
    result = run(["ffmpeg", "-hide_banner", "-nostats",
                  "-ss", f"{clip.source_in:.3f}", "-t", f"{clip.render_length:.3f}",
                  "-i", str(clip.file),
                  "-af", f"loudnorm={target}:print_format=json", "-f", "null", "-"])
    match = re.search(r"\{[^{}]*\"input_i\"[^{}]*\}", result.stderr, re.S)
    if not match:
        raise CueError(f"Couldn't measure loudness of '{clip.title}'.")
    return json.loads(match.group(0))


def clip_filter(index: int, clip: Clip, stats: dict, is_last: bool, end_fade: float) -> str:
    """Filter chain for one clip: normalise, then fades."""
    length = clip.render_length
    target = ":".join(f"{k}={v}" for k, v in LOUDNESS.items())
    norm = (f"loudnorm={target}:measured_I={stats['input_i']}:measured_TP={stats['input_tp']}"
            f":measured_LRA={stats['input_lra']}:measured_thresh={stats['input_thresh']}"
            f":offset={stats['target_offset']}:linear=true")
    steps = [f"aresample={SAMPLE_RATE}", "aformat=sample_fmts=fltp:channel_layouts=stereo", norm,
             f"aresample={SAMPLE_RATE}", f"atrim=0:{length:.3f}", "asetpts=PTS-STARTPTS"]
    fade_in = clip.fade_in or EDGE_FADE
    steps.append(f"afade=t=in:st=0:d={fade_in:.3f}")
    if is_last:
        fade_out = end_fade
    elif clip.transition == "fadedown":
        fade_out = clip.seconds
    elif clip.transition == "cut":
        fade_out = EDGE_FADE
    else:
        fade_out = 0.0   # acrossfade shapes the end itself
    if fade_out:
        steps.append(f"afade=t=out:st={length - fade_out:.3f}:d={fade_out:.3f}")
    return f"[{index}:a]" + ",".join(steps) + f"[c{index}]"


def build_graph(medley: Medley, stats: list[dict]) -> str:
    n = len(medley.clips)
    parts = [clip_filter(i, c, stats[i], i == n - 1, medley.end_fade)
             for i, c in enumerate(medley.clips)]
    current = "c0"
    for i in range(1, n):
        prev = medley.clips[i - 1]
        out = f"m{i}"
        if prev.transition == "crossfade":
            parts.append(f"[{current}][c{i}]acrossfade=d={prev.seconds:.3f}:c1=qsin:c2=qsin[{out}]")
        else:
            parts.append(f"[{current}][c{i}]concat=n=2:v=0:a=1[{out}]")
        current = out
    parts.append(f"[{current}]anull[out]")
    return ";\n".join(parts)


def render(medley: Medley, out_dir: Path) -> Path:
    check_audio(medley)
    print(f"  measuring loudness of {len(medley.clips)} clips...")
    stats = [measure_loudness(c) for c in medley.clips]
    out_dir.mkdir(parents=True, exist_ok=True)
    out_path = out_dir / f"{medley.name}.mp3"
    cmd = ["ffmpeg", "-hide_banner", "-nostats", "-y"]
    for c in medley.clips:
        cmd += ["-ss", f"{c.source_in:.3f}", "-t", f"{c.render_length:.3f}", "-i", str(c.file)]
    with tempfile.NamedTemporaryFile("w", suffix=".txt", delete=False) as graph_file:
        graph_file.write(build_graph(medley, stats))
    try:
        cmd += ["-filter_complex_script", graph_file.name, "-map", "[out]",
                "-ar", str(SAMPLE_RATE), "-c:a", "libmp3lame", "-q:a", "2", str(out_path)]
        print("  rendering...")
        run(cmd)
    finally:
        Path(graph_file.name).unlink(missing_ok=True)
    return out_path


# ---------- output ----------

def print_timeline(medley: Medley) -> None:
    print(f"\n{medley.title}  (target {fmt_time(medley.target)})")
    print(f"  {'#':>2}  {'starts':>7}  {'length':>6}  {'from track':>10}  {'into next':<16}  song")
    for i, c in enumerate(medley.clips, start=1):
        if c.transition == "end":
            into = f"end, fade {medley.end_fade:g}s"
        elif c.transition == "cut":
            into = "hard cut"
        else:
            into = f"{c.transition} {c.seconds:g}s"
        print(f"  {i:>2}  {fmt_time(c.at):>7}  {c.slot:>5.1f}s  {fmt_time(c.source_in):>10}  "
              f"{into:<16}  {c.title}")
    print(f"  total {fmt_time(medley.clips[-1].until)}")


def report_length(medley: Medley, out_path: Path) -> bool:
    actual = duration(out_path)
    off = actual - medley.target
    ok = abs(off) <= LENGTH_TOLERANCE
    verdict = "OK" if ok else "CHECK"
    print(f"  wrote {out_path}  length {fmt_time(actual)} "
          f"({off:+.1f}s vs target)  {verdict}")
    return ok


def instrumental(src: Path, out_dir: Path) -> Path:
    """Split vocals from accompaniment with Demucs and keep the no-vocals stem."""
    exe = shutil.which("demucs")
    if not exe:
        raise CueError("Demucs isn't installed. Run: uv tool install demucs==4.1.0  "
                       "(or: pip install demucs==4.1.0)")
    if not src.exists():
        raise CueError(f"File not found: {src}")
    with tempfile.TemporaryDirectory() as work:
        print(f"  separating vocals from {src.name} (CPU: about 1.5x the track length)...")
        result = subprocess.run([exe, "--two-stems=vocals", "-o", work, str(src)])
        if result.returncode != 0:
            raise CueError("Demucs failed; see its output above.")
        found = list(Path(work).rglob("no_vocals.*"))
        if not found:
            raise CueError("Demucs finished but no no_vocals file was found.")
        out_dir.mkdir(parents=True, exist_ok=True)
        out_path = out_dir / f"{src.stem} (instrumental){found[0].suffix}"
        shutil.copy(found[0], out_path)
    print(f"  wrote {out_path}")
    print("  To use it, point a song's 'file' at this name in cues/songs.yaml.")
    return out_path


# ---------- CLI ----------

def main(argv: list[str] | None = None) -> int:
    root = Path(__file__).resolve().parent
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = parser.add_subparsers(dest="command", required=True)
    for name, help_text in (("render", "render medley MP3s"), ("plan", "print timelines only")):
        p = sub.add_parser(name, help=help_text)
        p.add_argument("cues", nargs="+", type=Path, help="cue list YAML files")
        p.add_argument("--songs", type=Path, default=root / "cues" / "songs.yaml")
        p.add_argument("--audio-dir", type=Path, default=root / "audio")
        p.add_argument("--out", type=Path, default=root / "output")
    p = sub.add_parser("instrumental", help="make a no-vocals copy with Demucs")
    p.add_argument("file", type=Path)
    p.add_argument("--out", type=Path, default=root / "audio")
    args = parser.parse_args(argv)

    try:
        if args.command == "instrumental":
            instrumental(args.file, args.out)
            return 0
        songs = load_songs(args.songs, args.audio_dir)
        medleys = [load_medley(path, songs) for path in args.cues]
        all_ok = True
        for m in medleys:
            print_timeline(m)
            if args.command == "render":
                all_ok &= report_length(m, render(m, args.out))
        return 0 if all_ok else 2
    except CueError as err:
        print(f"\nError: {err}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
