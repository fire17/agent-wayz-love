"""Cutting a request into pieces small enough to colour, and reading the numbers a model points at them with."""
from __future__ import annotations

import re

BREAK = re.compile(r"(?<=[.!?;])\s+|\n+|(?<=[,:])\s+|\s+[-–—]\s+")
LONG = 14


def cut(text: str) -> list[tuple[int, int]]:
    """(start, end) of each phrase. Speech written down has few full stops, so commas and dashes count too, and what is still long is
    cut by length. No word is ever left out."""
    parts, at = [], 0
    for m in [*BREAK.finditer(text), None]:
        end = m.start() if m else len(text)
        piece = text[at:end]
        if re.search(r"\w", piece):
            a = at + len(piece) - len(piece.lstrip())
            parts.append([a, a + len(piece.strip())])
        at = m.end() if m else end
    merged: list[list[int]] = []
    for a, b in parts:
        last = merged[-1] if merged else None
        if last and (len(text[a:b].split()) < 3 or len(text[last[0]:last[1]].split()) < 3) and text[last[1] - 1] not in ".!?":
            last[1] = b
        else:
            merged.append([a, b])
    out = []
    for a, b in merged:
        words = [(m.start() + a, m.end() + a) for m in re.finditer(r"\S+", text[a:b])]
        n = max(1, -(-len(words) // LONG))
        for i in range(n):
            chunk = words[i * len(words) // n:(i + 1) * len(words) // n]
            out.append((chunk[0][0], chunk[-1][1]))
    return out


def numbers(value) -> list[int]:
    """4, [4, 7], "4-6", ["4-6", 9]"""
    out: list[int] = []
    for v in value if isinstance(value, (list, tuple)) else [value]:
        if isinstance(v, bool) or v is None:
            continue
        if isinstance(v, int):
            out.append(v)
        elif isinstance(v, str):
            for a, b in re.findall(r"(\d+)(?:\s*-\s*(\d+))?", v):
                out += range(int(a), min(int(b or a), int(a) + 2000) + 1)
    return out
