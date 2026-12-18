#!/usr/bin/env python3
"""Generate FLAVIO TV legacy launcher PNGs and remove default adaptive icons.

Capacitor's generated adaptive-icon XML can take precedence over density PNGs.
Remove those XML files so Android uses the branded PNG launcher assets below.
"""
from pathlib import Path
import cairosvg

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "icons" / "flavio-tv.svg"
ANDROID_RES = ROOT / "android" / "app" / "src" / "main" / "res"

if not SOURCE.is_file():
    raise SystemExit(f"Logo não encontrado: {SOURCE}")
if not ANDROID_RES.is_dir():
    raise SystemExit(f"Recursos Android não encontrados: {ANDROID_RES}")

SIZES = {
    "mipmap-mdpi": 48,
    "mipmap-hdpi": 72,
    "mipmap-xhdpi": 96,
    "mipmap-xxhdpi": 144,
    "mipmap-xxxhdpi": 192,
}

for folder, size in SIZES.items():
    target_dir = ANDROID_RES / folder
    target_dir.mkdir(parents=True, exist_ok=True)
    for filename in ("ic_launcher.png", "ic_launcher_round.png"):
        target = target_dir / filename
        cairosvg.svg2png(
            url=str(SOURCE),
            write_to=str(target),
            output_width=size,
            output_height=size,
        )

# Android 8+ prefers adaptive icons in mipmap-anydpi-v26. Capacitor creates
# generic adaptive XML there; remove it so the branded mipmap PNGs are used.
for folder in ("mipmap-anydpi-v26", "mipmap-anydpi"):
    adaptive_dir = ANDROID_RES / folder
    for filename in ("ic_launcher.xml", "ic_launcher_round.xml"):
        target = adaptive_dir / filename
        if target.exists():
            target.unlink()

print("Ícones FLÁVIO TV gerados; ícones adaptativos genéricos removidos.")
