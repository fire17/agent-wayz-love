"""Bind the Love drive ABI once, failing loudly if the renderer changes."""
from functools import lru_cache
from pathlib import Path
import base64

HERE = Path(__file__).resolve().parent.parent / "love"

def studio(origin):
    return (HERE / "wayz.html").read_bytes().replace(b"__WAYZ_ORIGIN__", origin.encode())

@lru_cache(maxsize=1)
def drive():
    """Ship one synchronous WebAssembly module before the first story is rendered."""
    binary = (HERE / "drive.wasm").read_bytes()
    adapter = (HERE / "love.js").read_bytes()
    if not binary.startswith(b"\x00asm") or adapter.count(b"__MODULE__") != 1:
        raise ValueError("Invalid Love drive bundle")
    return (b"'use strict';\n" + adapter.replace(b"__MODULE__", base64.b64encode(binary))
            + b";\n" + (HERE / "probe.js").read_bytes() + b"\n")


def story(page):
    return drive() + (page / "story.js").read_bytes()
