#!/usr/bin/env python3
"""Regenerate functions/api/ai/style-library.js from content/style-library.json."""
import json, re
from pathlib import Path
root = Path(__file__).resolve().parent.parent
lib = json.loads((root / "content/style-library.json").read_text())
target = root / "functions/api/ai/style-library.js"
src = target.read_text()
start = src.index("export const STYLE_LIBRARY = ") + len("export const STYLE_LIBRARY = ")
end = src.index(";\nexport const STYLE_KEYS")
target.write_text(src[:start] + json.dumps(lib, ensure_ascii=False, indent=1) + src[end:])
print("updated", target)
