#!/usr/bin/env python3
"""Build castle.ssd, a bootable disc for a Model B, from src/ and the editor's files in assets/.

    python tools/build.py [--rooms FILE] [--out FOLDER]

Needs Node (the exporter shares the editor's code) and ACME: set ACME if it isn't at C:\\app\\acme\\acme.exe.
"""

from __future__ import annotations

import argparse
import os
import re
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from mkssd import SsdFile, write_ssd  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
ACME = os.environ.get("ACME", r"C:\app\acme\acme.exe")
LOAD = 0x1900
SCREEN = 0x5000


def run(*cmd: object) -> None:
    p = subprocess.run([str(c) for c in cmd], cwd=ROOT)
    if p.returncode:
        sys.exit(p.returncode)


def symbols(path: Path) -> dict[str, int]:
    return {m[1]: int(m[2], 16) for m in re.finditer(r"^\s*(\w+)\s*=\s*\$([0-9a-f]+)", path.read_text(), re.M)}


def build(out: Path, rooms: Path, graphics: Path = ROOT / "assets" / "graphics.json",
          check: bool = True) -> dict[str, int]:
    """Assemble into out/castle.bin and return the symbols. check refuses rooms with problems."""
    out.mkdir(parents=True, exist_ok=True)
    run("node", ROOT / "tools" / "export.mjs", graphics, rooms, out / "data.asm",
        *([] if check else ["--unchecked"]))
    run(ACME, "-f", "plain", "-I", out, "-o", out / "castle.bin", "--symbollist", out / "castle.sym", ROOT / "src" / "castle.asm")
    return symbols(out / "castle.sym")


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--rooms", type=Path, default=ROOT / "assets" / "rooms.json")
    ap.add_argument("--out", type=Path, default=ROOT / "build")
    a = ap.parse_args()
    sym = build(a.out.resolve(), a.rooms.resolve())
    code = (a.out / "castle.bin").read_bytes()
    ssd = a.out / "castle.ssd"
    write_ssd(ssd, [SsdFile("!BOOT", b"*RUN CASTLE\r"), SsdFile("CASTLE", code, LOAD, sym["init"])], title="CASTLE", boot_opt=3)
    low = sum(sym[f"low{n}_end"] - sym[f"LOW{n}"] for n in ("", 2, 3, 4))
    print(f"code {sym['code_end'] - LOAD + low}, graphics {sym['data_rooms'] - sym['code_end']}, "
          f"rooms {sym['data_end'] - sym['data_rooms']} bytes; {SCREEN - sym['low_code']} free below the screen, {LOAD - sym['low_end']}, {0xd00 - sym['low2_end']}, {0x3e0 - sym['low4_end']} and {0xd9f - sym["low3_end"]} in the low code")
    print(f"Wrote {ssd}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
