#!/usr/bin/env python3
"""Make a vocals-free copy of a song with Demucs, for use in Medley Maker.

Laptop only: Demucs needs PyTorch, which is too heavy for a phone or browser.

  uv tool install demucs==4.1.0        (or: pip install demucs==4.1.0)
  python tools/instrumental.py "KKHH title.m4a"

Writes "KKHH title (instrumental).wav" next to the original. Add that file in the app's
Songs tab. CPU takes about 1.5x the track's length.
"""
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path


def main() -> int:
    if len(sys.argv) != 2:
        print(__doc__)
        return 1
    src = Path(sys.argv[1]).expanduser().resolve()
    if not src.exists():
        print(f"File not found: {src}")
        return 1
    exe = shutil.which("demucs")
    if not exe:
        print("Demucs isn't installed. Run: uv tool install demucs==4.1.0  (or: pip install demucs==4.1.0)")
        return 1
    with tempfile.TemporaryDirectory() as work:
        print(f"Separating vocals from {src.name} ...")
        if subprocess.run([exe, "--two-stems=vocals", "-o", work, str(src)]).returncode != 0:
            print("Demucs failed; see its output above.")
            return 1
        found = list(Path(work).rglob("no_vocals.*"))
        if not found:
            print("Demucs finished but produced no no_vocals file.")
            return 1
        out = src.with_name(f"{src.stem} (instrumental){found[0].suffix}")
        shutil.copy(found[0], out)
    print(f"Wrote {out}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
