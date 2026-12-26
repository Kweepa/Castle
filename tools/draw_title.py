#!/usr/bin/env python3
"""Draw a first assets/title.png with any name in big letters, from the game's own figures.

    python tools/draw_title.py "CASTLE" [out.png]

Won't write over a picture that's there already, as it may have been edited by hand: delete that first.
"""

from __future__ import annotations

import json
import random
import sys
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
W, H = 320, 104
SKY, RED, BLUE, YELLOW = 0, 1, 2, 3  # as in the game: solid, shadow and light
RGB = [(0, 0, 0), (255, 0, 0), (0, 0, 255), (255, 255, 0)]
GROUND = 93

# 5 blocks by 7
FONT = {
    "A": "01110 11011 11011 11111 11011 11011 11011", "B": "11110 11011 11011 11110 11011 11011 11110",
    "C": "01111 11011 11000 11000 11000 11011 01111", "D": "11110 11011 11011 11011 11011 11011 11110",
    "E": "11111 11000 11000 11110 11000 11000 11111", "F": "11111 11000 11000 11110 11000 11000 11000",
    "G": "01111 11000 11000 11011 11011 11011 01111", "H": "11011 11011 11011 11111 11011 11011 11011",
    "I": "11111 01110 01110 01110 01110 01110 11111", "J": "01111 00110 00110 00110 00110 11110 01100",
    "K": "11011 11011 11110 11100 11110 11011 11011", "L": "11000 11000 11000 11000 11000 11011 11111",
    "M": "11011 11111 11111 11111 11011 11011 11011", "N": "11011 11011 11111 11111 11111 11011 11011",
    "O": "01110 11011 11011 11011 11011 11011 01110", "P": "11110 11011 11011 11110 11000 11000 11000",
    "Q": "01110 11011 11011 11011 11011 01110 00011", "R": "11110 11011 11011 11110 11110 11011 11011",
    "S": "01111 11000 11000 01110 00011 00011 11110", "T": "11111 11111 01110 01110 01110 01110 01110",
    "U": "11011 11011 11011 11011 11011 11011 01110", "V": "11011 11011 11011 11011 11011 01110 00100",
    "W": "11011 11011 11011 11111 11111 11111 11011", "X": "11011 11011 01110 00100 01110 11011 11011",
    "Y": "11011 11011 11011 01110 01110 01110 01110", "Z": "11111 00011 00110 01110 01100 11000 11111",
    " ": "000 000 000 000 000 000 000",
}


class Picture:
    def __init__(self) -> None:
        self.im = Image.new("P", (W, H), SKY)
        self.im.putpalette([v for c in RGB for v in c] + [0] * 756)
        self.d = ImageDraw.Draw(self.im)

    def dot(self, x: int, y: int, c: int) -> None:
        if 0 <= x < W and 0 <= y < H:
            self.im.putpixel((x, y), c)

    def box(self, x: int, y: int, w: int, h: int, c: int) -> None:
        if w > 0 and h > 0:
            self.d.rectangle([x, y, x + w - 1, y + h - 1], fill=c)

    def sprite(self, rows: list[str], x: int, y: int, flip: bool = False) -> None:
        for j, r in enumerate(rows):
            for i, c in enumerate(r[::-1] if flip else r):
                if c != "0":
                    self.dot(x + i, y + j, int(c))

    def wall(self, x: int, y: int, w: int, base: int, shade: int, merlon: int = 4) -> None:
        """Red stone, its right side in shadow, with a few courses showing and battlements on top."""
        self.box(x, y, w, base - y, RED)
        self.box(x + w - shade, y, shade, base - y, BLUE)
        for j in range(y + 6, base, 6):
            for i in range(x + 2 + (j // 6 % 2) * 5, x + w - shade - 3, 11):
                self.box(i, j, 3, 1, BLUE)
        for i in range(x, x + w, merlon * 2):
            m = min(merlon, x + w - i)
            self.box(i, y - 4, m, 4, RED)
            self.box(i + m - 1, y - 4, 1, 4, BLUE)
        self.box(x, y, w - shade, 1, BLUE)

    def roof(self, x: int, y: int, w: int, h: int) -> None:
        """A pointed roof on a tower as wide as w, its foot at y."""
        mid = x + w // 2
        for j in range(h):
            half = max(1, (w // 2 + 2) * (j + 1) // h)
            self.box(mid - half, y - h + j, half * 2, 1, BLUE)
            if half > 2:
                self.box(mid - half + 1, y - h + j, max(1, half // 2), 1, RED)
        self.box(mid, y - h - 7, 1, 7, YELLOW)
        self.box(mid + 1, y - h - 7, 5, 3, RED)

    def window(self, x: int, y: int, h: int = 5) -> None:
        self.box(x, y, 3, h, YELLOW)
        self.dot(x, y, SKY)
        self.dot(x + 2, y, SKY)
        self.box(x + 3, y, 1, h, BLUE)


def draw(name: str) -> Image.Image:
    art = {s["name"]: s["rows"] for s in json.loads((ROOT / "assets" / "graphics.json").read_text(encoding="utf8"))["sprites"]}
    p, rnd = Picture(), random.Random(1941)

    for _ in range(46):
        p.dot(rnd.randrange(W), rnd.randrange(50), rnd.choice([BLUE, BLUE, YELLOW]))
    p.d.ellipse([188, 5, 206, 23], fill=YELLOW)
    p.d.ellipse([194, 3, 211, 20], fill=SKY)

    # The rock, then the castle on it
    p.d.polygon([(166, GROUND), (178, 80), (190, 77), (204, 70), (319, 70), (319, GROUND)], fill=BLUE)
    for _ in range(60):
        x, y = rnd.randrange(182, 316), rnd.randrange(74, GROUND - 1)
        if p.im.getpixel((x, y)) == BLUE and p.im.getpixel((x - 5, y)) == BLUE:
            p.box(x, y, rnd.randrange(2, 7), 1, rnd.choice([SKY, SKY, RED]))
    p.wall(246, 30, 34, 72, 9)            # the keep
    p.wall(286, 28, 18, 72, 6, 3)         # its tall tower
    p.roof(286, 24, 18, 15)
    p.wall(228, 40, 16, 74, 5, 3)
    p.roof(228, 36, 16, 13)
    p.wall(204, 54, 116, 78, 0)           # the outer wall
    p.wall(200, 46, 15, 80, 5, 3)         # and the searchlight's tower
    p.wall(303, 48, 17, 80, 5, 3)
    p.box(256, 62, 13, 16, SKY)           # the gate
    p.d.ellipse([256, 57, 268, 68], fill=SKY)
    for i in range(257, 268, 3):
        p.box(i, 60, 1, 18, RED)
    for x, y in [(251, 38), (260, 38), (251, 49), (260, 49), (291, 35), (291, 46), (233, 46), (234, 62), (285, 62), (308, 57)]:
        p.window(x, y)

    # The searchlight, over the ground and up to his heels
    p.box(0, GROUND, W, H - GROUND, RED)
    for y in range(GROUND, H):
        for x in range(W):
            if (x * 7 + y * 13) % 23 < (y - GROUND) // 2 + 1:
                p.dot(x, y, BLUE)
    p.box(0, GROUND, W, 1, BLUE)
    lamp, near, far = (201, 43), 112, 60
    for y in range(lamp[1], GROUND + 6):
        t = (y - lamp[1]) / (GROUND + 2 - lamp[1])
        a, b = lamp[0] + (far - lamp[0]) * t, lamp[0] + (near - lamp[0]) * t
        if y > GROUND:
            a, b = a + (y - GROUND) * 4, b - (y - GROUND) * 5
        for x in range(round(a), round(b)):
            if y >= GROUND or (x + y) % 2 == 0 and (y % 2 == 0 or t > .55):
                p.dot(x, y, YELLOW)
    p.box(198, 40, 6, 5, YELLOW)
    p.box(204, 40, 2, 5, BLUE)

    for n, x, y in [("prisoner_side_a", 36, 24), ("guard_side_c", 134, 24), ("officer_side_a", 172, 24), ("dog_run_a", 112, 12)]:
        p.sprite(art[n], x, GROUND + 3 - y, True)

    # The name: blocks of stone, with battlements
    across = sum(len(FONT[c].split()[0]) + 1 for c in name) - 1
    bw = max(2, min(5, 172 // across))
    bh, left, top = max(bw, 5), 8, 12
    solid = set()
    x = left
    for c in name:
        rows = FONT[c].split()
        for j, r in enumerate(rows):
            for i, v in enumerate(r):
                if v == "1":
                    solid |= {(x + i * bw + a, top + j * bh + b) for a in range(bw) for b in range(bh)}
            if j == 0:
                for i, v in enumerate(r):
                    if v == "1" and i % 2 == 0:
                        solid |= {(x + i * bw + a, top - 3 + b) for a in range(bw) for b in range(3)}
        x += (len(rows[0]) + 1) * bw
    for near_by in range(-1, 5):  # a gap round it, so that it stands out
        for q in solid:
            for e in (-1, 0, 1):
                p.dot(q[0] + near_by, q[1] + near_by + e, SKY)
                p.dot(q[0] + near_by + e, q[1] + near_by, SKY)
    for k in (3, 2, 1):
        for q in solid:
            p.dot(q[0] + k, q[1] + k, BLUE)
    for q in solid:
        lit = (q[0], q[1] - 1) not in solid or (q[0] - 1, q[1]) not in solid
        course = (q[1] - top) % (bh * 2) == bh * 2 - 1 and (q[0] - 1, q[1]) in solid and (q[0] + 1, q[1]) in solid
        p.dot(*q, YELLOW if lit else BLUE if course and (q[0] - left) % 7 < 5 else RED)
    return p.im.convert("RGB")


if __name__ == "__main__":
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    out = Path(sys.argv[2]) if len(sys.argv) > 2 else ROOT / "assets" / "title.png"
    if out.exists():
        sys.exit(f"{out} is there already: delete it first")
    draw(sys.argv[1].upper()).save(out)
    print(f"Wrote {out}")
