#!/usr/bin/env python3
"""Pack assets/title.png for the loader: 320 x 104 pixels, in black and up to three of the Beeb's other seven colours.

Edit the picture in any paint program. Its darkest colour becomes the shadow, as in the game, and its brightest is used
for the words.
"""

from __future__ import annotations

from pathlib import Path

from PIL import Image

W, H, ROWS = 320, 104, 15  # and 2 more rows of characters for words
BRIGHT = {1: 0.3, 2: 0.59, 3: 0.89, 4: 0.11, 5: 0.41, 6: 0.7, 7: 1.0}


def beeb_colour(p: tuple[int, int, int]) -> int:
    return sum(1 << i for i, v in enumerate(p) if v >= 128)


def picture(path: Path) -> tuple[bytes, list[int]]:
    """The screen's bytes and the colours 1 to 3: solid, shadow and light."""
    im = Image.open(path).convert("RGB")
    if im.size != (W, H):
        raise SystemExit(f"{path.name} is {im.width} x {im.height}: it needs to be {W} x {H}")
    px = [beeb_colour(p) for p in im.getdata()]
    used = sorted({c for c in px if c}, key=BRIGHT.get)
    if len(used) > 3:
        raise SystemExit(f"{path.name} has {len(used)} colours besides black: MODE 1 has 3")
    while len(used) < 3:
        used.append(7)
    shadow, solid, light = used
    code = {0: 0, light: 3, shadow: 2, solid: 1}
    out = bytearray()
    for row in range(H // 8):
        for cell in range(W // 4):
            for line in range(8):
                b = 0
                for i in range(4):
                    c = code[px[(row * 8 + line) * W + cell * 4 + i]]
                    b |= (c >> 1) << (7 - i) | (c & 1) << (3 - i)
                out.append(b)
    return bytes(out), [solid, shadow, light]


def pack(data: bytes) -> bytes:
    """1 to 127: that many bytes follow. 128 or more: 3 to 130 bytes seen before, then how far back. 0: the end."""
    out, plain, seen, i = bytearray(), bytearray(), {}, 0

    def flush() -> None:
        while plain:
            out.append(min(127, len(plain)))
            out.extend(plain[:127])
            del plain[:127]

    def note(k: int) -> None:
        if k + 3 <= len(data):
            seen.setdefault(data[k:k + 3], []).append(k)

    while i < len(data):
        best, at = 0, 0
        for j in reversed(seen.get(data[i:i + 3], [])[-400:]):
            n = 3
            while n < 130 and i + n < len(data) and data[j + n] == data[i + n]:
                n += 1
            if n > best:
                best, at = n, j
        if best >= (4 if plain else 3):
            flush()
            out += bytes([0x80 | best - 3]) + (i - at).to_bytes(2, "little")
            for k in range(i, i + best):
                note(k)
            i += best
        else:
            plain.append(data[i])
            note(i)
            i += 1
    flush()
    return bytes(out) + b"\0"


def unpack(data: bytes) -> bytes:
    out, i = bytearray(), 0
    while data[i]:
        n = data[i]
        if n < 128:
            out += data[i + 1:i + 1 + n]
            i += 1 + n
        else:
            back = int.from_bytes(data[i + 1:i + 3], "little")
            for _ in range(n - 125):
                out.append(out[-back])
            i += 3
    return bytes(out)


def write_source(png: Path, guide: Path, out: Path) -> None:
    """The picture and the page of instructions, packed, as source for src/title.asm."""
    data, (solid, shadow, light) = picture(png)
    lines = [f"SOLID = {solid}", f"SHADOW = {shadow}", f"LIGHT = {light}"]
    for name, plain in (("packed", data), ("packed_guide", guide.read_bytes().ljust(1024))):
        packed = pack(plain)
        assert unpack(packed) == plain
        lines.append(name + ":")
        lines += ["\t!byte " + ",".join(f"${b:02x}" for b in packed[i:i + 24]) for i in range(0, len(packed), 24)]
    out.write_text("\n".join(lines) + "\n")
