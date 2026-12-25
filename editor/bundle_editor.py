#!/usr/bin/env python3
"""Bundle the editor into a single self-contained HTML file (no server): page.html + styles.css + js/ -> index.html"""

from __future__ import annotations

import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent
OUT = ROOT / "index.html"
IMPORT = re.compile(r'^import \* as (\w+) from "\./([\w.]+)";\n', re.M)
EXPORT = re.compile(r"^export (?=(?:async )?(?:const|function) (\w+))", re.M)


def module(alias: str, path: Path) -> str:
    """One module as an object, since pages opened from disk can't import files."""
    src = IMPORT.sub("", path.read_text(encoding="utf-8"))  # same names, bundled earlier in main.js's order
    if several := re.search(r"^export const \w+ = [^;({\[]*, \w+ = .*", src, re.M):
        raise SystemExit(f"{path.name}: export one name per line, not: {several[0]}")
    names = ", ".join(EXPORT.findall(src))
    return f"// ---- {path.name} ----\nconst {alias} = (() => {{\n{EXPORT.sub('', src)}\nreturn {{ {names} }};\n}})();\n"


def main() -> None:
    main_js = (ROOT / "js" / "main.js").read_text(encoding="utf-8")
    js = "".join(module(alias, ROOT / "js" / name) for alias, name in IMPORT.findall(main_js))
    js += "// ---- main.js ----\n" + IMPORT.sub("", main_js)
    html = (ROOT / "page.html").read_text(encoding="utf-8")
    for tag, text in (
        ('<link rel="stylesheet" href="styles.css">', f"<style>\n{(ROOT / 'styles.css').read_text(encoding='utf-8')}</style>"),
        ('<script type="module" src="js/main.js"></script>', f'<script type="module">\n{js}</script>'),
    ):
        if html.count(tag) != 1:
            raise SystemExit(f"page.html should contain exactly one {tag}")
        html = html.replace(tag, text)
    OUT.write_text(html, encoding="utf-8", newline="\n")
    print(f"Wrote {OUT} ({OUT.stat().st_size} bytes)")


if __name__ == "__main__":
    main()
