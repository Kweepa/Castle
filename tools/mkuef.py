#!/usr/bin/env python3
"""Acorn tape images (.uef): write the files of a tape, as the cassette system at 1200 baud wants them, and read them back."""

from __future__ import annotations

import gzip
import struct
from pathlib import Path

from mkssd import SsdFile

LEADER, BETWEEN = 5.1, 0.6  # seconds of tone before a file, and between its blocks


def crc(data: bytes) -> bytes:
    c = 0
    for b in data:
        c ^= b << 8
        for _ in range(8):
            c = (c << 1 ^ 0x1021 if c & 0x8000 else c << 1) & 0xFFFF
    return struct.pack(">H", c)


def chunk(kind: int, data: bytes) -> bytes:
    return struct.pack("<HI", kind, len(data)) + data


def tone(seconds: float) -> bytes:
    n, out = round(seconds * 2400), b""
    while n:
        out += chunk(0x0110, struct.pack("<H", min(n, 60000)))
        n -= min(n, 60000)
    return out


def blocks(f: SsdFile) -> list[bytes]:
    parts = [f.data[i:i + 256] for i in range(0, len(f.data), 256)] or [b""]
    out = []
    for n, d in enumerate(parts):
        last = 0x80 if n == len(parts) - 1 else 0
        head = f.name.encode("ascii") + b"\0" + struct.pack("<IIHHBI", f.load | 0xFFFF0000, f.exec_ | 0xFFFF0000, n, len(d), last, 0)
        out.append(b"*" + head + crc(head) + (d + crc(d) if d else b""))
    return out


def write_uef(path: Path | str, files: list[SsdFile]) -> float:
    """Returns how many seconds of tape it is."""
    out, secs = b"UEF File!\0" + bytes([5, 0]), 0.0
    for f in files:
        if not 1 <= len(f.name) <= 10:
            raise ValueError(f"{f.name}: a tape file's name has 1 to 10 letters")
        for n, b in enumerate(blocks(f)):
            wait = BETWEEN if n else LEADER
            out += tone(wait) + chunk(0x0100, b)
            secs += wait + len(b) * 10 / 1200
        out += tone(1)
        out += chunk(0x0112, struct.pack("<H", 1200))  # half a second of nothing
        secs += 1.5
    Path(path).write_bytes(gzip.compress(out, 9, mtime=0))
    return secs


def read_uef(path: Path | str) -> list[SsdFile]:
    raw = Path(path).read_bytes()
    raw = gzip.decompress(raw) if raw[:2] == b"\x1f\x8b" else raw
    assert raw[:10] == b"UEF File!\0"
    i, files = 12, []
    while i < len(raw):
        kind, n = struct.unpack_from("<HI", raw, i)
        d, i = raw[i + 6:i + 6 + n], i + 6 + n
        if kind != 0x0100:
            continue
        end = d.index(b"\0")
        load, exec_, num, size, _, _ = struct.unpack_from("<IIHHBI", d, end + 1)
        head = end + 18
        assert d[:1] == b"*" and crc(d[1:head]) == d[head:head + 2]
        data = d[head + 2:head + 2 + size]
        assert crc(data) == d[head + 2 + size:]
        if num == 0:
            files.append(SsdFile(d[1:end].decode("ascii"), b"", load & 0xFFFF, exec_ & 0xFFFF))
        files[-1].data += data
    return files
