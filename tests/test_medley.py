"""Checks for cue parsing and timing maths. No audio needed: python -m pytest -q"""

from pathlib import Path

import pytest

import medley as M

ROOT = Path(__file__).resolve().parent.parent


def songs():
    return M.load_songs(ROOT / "cues" / "songs.yaml", ROOT / "audio")


def write(tmp_path, text):
    path = tmp_path / "m.yaml"
    path.write_text(text)
    return path


def test_parse_time():
    assert M.parse_time("1:12") == 72
    assert M.parse_time("0:01:12.5") == 72.5
    assert M.parse_time(40) == 40
    with pytest.raises(M.CueError):
        M.parse_time("1m12")


@pytest.mark.parametrize("n,target", [(1, 265), (2, 255), (3, 240)])
def test_real_cue_lists_load_and_match_notion_length(n, target):
    m = M.load_medley(ROOT / "cues" / f"medley-{n}.yaml", songs())
    assert m.target == target
    assert m.clips[-1].until == target


def test_crossfade_extends_outgoing_clip_so_total_is_unchanged():
    m = M.load_medley(ROOT / "cues" / "medley-1.yaml", songs())
    overlaps = sum(c.seconds for c in m.clips if c.transition == "crossfade")
    assert sum(c.render_length for c in m.clips) - overlaps == m.target


def test_gap_between_clips_is_rejected(tmp_path):
    cue = write(tmp_path, """
clips:
  - {song: suno-na, at: "0:00", until: "0:30"}
  - {song: koi-mil-gaya, at: "0:35", until: "1:00"}
""")
    with pytest.raises(M.CueError, match="starts at"):
        M.load_medley(cue, songs())


def test_unknown_song_and_transition_are_rejected(tmp_path):
    with pytest.raises(M.CueError, match="not in songs.yaml"):
        M.load_medley(write(tmp_path, 'clips:\n  - {song: nope, at: "0:00", until: "0:30"}\n'), songs())
    with pytest.raises(M.CueError, match="must be one of"):
        M.load_medley(write(tmp_path, 'clips:\n  - {song: suno-na, at: "0:00", until: "0:30", into: {type: swoosh}}\n'
                                      '  - {song: koi-mil-gaya, at: "0:30", until: "1:00"}\n'), songs())


def test_row_can_override_song_in_point(tmp_path):
    cue = write(tmp_path, 'clips:\n  - {song: suno-na, at: "0:00", until: "0:30", in: "1:05"}\n')
    assert M.load_medley(cue, songs()).clips[0].source_in == 65
