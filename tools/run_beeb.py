#!/usr/bin/env python3
"""Boot build/castle.ssd in BeebEm as a Model B, or load a tape, which takes 4 minutes as it did then.

    python tools/run_beeb.py [disc.ssd or tape.uef]

Uses a private copy of BeebEm's data folder, as da8m does, so your own BeebEm settings aren't touched.
Set BEEBEM if BeebEm isn't at C:\\app\\BeebEm\\BeebEm.exe.
"""

from __future__ import annotations

import os
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
BEEBEM = Path(os.environ.get("BEEBEM", r"C:\app\BeebEm\BeebEm.exe"))
DATA = Path(tempfile.gettempdir()) / "castle_beebem_data"
PREFS = {"MachineType": "ModelB", "TubeType": "None", "FreezeWhenInactive": "0", "Timing": "FixedSpeed", "Speed": "100",
         "KeyMapping": "Default"}  # keys by position, whatever your own profile uses


def data_dir(prefs: dict[str, str]) -> Path:
    src = BEEBEM.parent / "UserData"
    shutil.copytree(src, DATA, dirs_exist_ok=True, ignore=shutil.ignore_patterns("DiscIms"))
    (DATA / "DiscIms").mkdir(exist_ok=True)
    path = DATA / "Preferences.cfg"
    lines = path.read_text(encoding="latin-1").splitlines() if path.is_file() else []
    keep = [ln for ln in lines if not (m := re.match(r"([^=]+)=", ln)) or m[1] not in prefs]
    path.write_text("\n".join(keep + [f"{k}={v}" for k, v in prefs.items()]) + "\n", encoding="latin-1")
    return DATA


def launch(ssd: Path, extra: dict[str, str] | None = None) -> subprocess.Popen:
    data = str(data_dir({**PREFS, **(extra or {})}))
    # BeebEm 4.23 skips the token after "-CustomData <dir>", so the folder is given twice
    # For a tape, type *TAPE and CHAIN"": \s and \S are SHIFT down and up
    typed = ["-KbdCmd", r"OSCLI\s2\STAPE\s2\S\nCH.\s22\S\n"] if ssd.suffix.lower() == ".uef" else []
    return subprocess.Popen([str(BEEBEM), "-CustomData", data, data, *typed, str(ssd)], cwd=str(BEEBEM.parent))


def main() -> int:
    ssd = Path(sys.argv[1] if len(sys.argv) > 1 else ROOT / "build" / "castle.ssd").resolve()
    for f in (BEEBEM, ssd):
        if not f.is_file():
            print(f"{f} not found", file=sys.stderr)
            return 1
    launch(ssd)
    return 0


if __name__ == "__main__":
    sys.exit(main())
