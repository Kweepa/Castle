#!/usr/bin/env python3
"""Build castle.ssd, a bootable disc for a Model B, and castle.uef, a tape, from src/ and the files in assets/.

    python tools/build.py [--rooms FILE] [--out FOLDER]

Needs Node (the exporter shares the editor's code) and ACME: set ACME if it isn't at C:\\app\\acme\\acme.exe.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from mkssd import SsdFile, write_ssd  # noqa: E402
from mkuef import write_uef  # noqa: E402
from title import write_source  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
ACME = os.environ.get("ACME", r"C:\app\acme\acme.exe")
LOAD = 0x1900
SCREEN = 0x5000
BASIC = 0x0E00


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


def build_title(out: Path, start: int, png: Path = ROOT / "assets" / "title.png") -> dict[str, int]:
    """Assemble the title picture, instructions and loader into out/title.bin and return the symbols. start is where the game does."""
    out.mkdir(parents=True, exist_ok=True)
    write_source(png, out / "guide.bin", out / "title.dat")
    run(ACME, "-f", "plain", f"-DGAME={start}", "-I", out, "-o", out / "title.bin", "--symbollist", out / "title.sym", ROOT / "src" / "title.asm")
    return symbols(out / "title.sym")


def basic(*lines: bytes) -> bytes:
    """A BASIC program of lines with no keywords in them."""
    return b"".join(b"\r" + (n * 10).to_bytes(2, "big") + bytes([len(t) + 4]) + t for n, t in enumerate(lines, 1)) + b"\r\xff"


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--rooms", type=Path, default=ROOT / "assets" / "rooms.json")
    ap.add_argument("--out", type=Path, default=ROOT / "build")
    a = ap.parse_args()
    sym = build(a.out.resolve(), a.rooms.resolve())
    code = (a.out / "castle.bin").read_bytes()
    pic = build_title(a.out.resolve(), sym["init"])
    if LOAD + len(code) > pic["PICTURE"]:
        sys.exit("The game would load over the title picture")
    files = [SsdFile("TITLE", (a.out / "title.bin").read_bytes(), LOAD, pic["start"]), SsdFile("GAME", code, LOAD, sym["init"])]
    ssd, uef = a.out / "castle.ssd", a.out / "castle.uef"
    write_ssd(ssd, [SsdFile("!BOOT", b"*RUN TITLE\r"), *files], title="BOLT", boot_opt=3)
    # From tape, CHAIN"" runs the first file, which runs the next
    secs = write_uef(uef, [SsdFile("BOLT", basic(b"*RUN TITLE"), BASIC, 0x8023), *files])
    low = sum(sym[f"low{n}_end"] - sym[f"LOW{n}"] for n in ("", 2, 3, 4, 5, 6, 7))
    print(f"code {sym['code_end'] - LOAD + low}, graphics {sym['data_rooms'] - sym['code_end']}, "
          f"rooms {sym['data_end'] - sym['data_rooms']} bytes; {SCREEN - sym['low_code']} free below the screen, {LOAD - sym['low_end']}, {0xd00 - sym['low2_end']}, {0x3e0 - sym['low4_end']}, {0xd9f - sym["low3_end"]}, {sym['STACK'] - sym['low5_end']}, {0xf00 - sym['low6_end']} and {0x1200 - sym['low7_end']} in the low code")
    # The editor shows how much of this is left
    (a.out / "memory.json").write_text(json.dumps({"art": sym["ART"] + SCREEN - sym["low_code"]}) + "\n")
    print(f"title {len(files[0].data)} bytes; {pic['PICTURE'] - LOAD - len(code)} between the game and the picture as it loads")
    print(f"Wrote {ssd}")
    print(f"Wrote {uef}, {secs / 60:.1f} minutes of tape")
    return 0


if __name__ == "__main__":
    sys.exit(main())
