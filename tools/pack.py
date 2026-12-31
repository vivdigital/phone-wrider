#!/usr/bin/env python3
"""Build a Chrome Web Store / unpacked zip of the extension."""
import os
import zipfile

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
OUT = os.path.join(ROOT, "phone-wrider.zip")
INCLUDE = [
    "manifest.json",
    "background.js",
    "content.js",
    "override.js",
    "devices.js",
    "gif.js",
    "gif_worker.js",
    "simulator.html",
    "simulator.js",
    "review-prompt.js",
    "report.js",
    "simulator.css",
    "README.md",
    "LICENSE",
    "CHANGELOG.md",
    "icons/icon16.png",
    "icons/icon32.png",
    "icons/icon48.png",
    "icons/icon128.png",
]


def main():
    if os.path.exists(OUT):
        os.remove(OUT)
    with zipfile.ZipFile(OUT, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        for rel in INCLUDE:
            path = os.path.join(ROOT, rel)
            if not os.path.isfile(path):
                raise SystemExit(f"missing {rel}")
            zf.write(path, rel)
    print("wrote", OUT)


if __name__ == "__main__":
    main()
