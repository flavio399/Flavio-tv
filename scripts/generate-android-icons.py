#!/usr/bin/env python3
"""Generate Android launcher icons from the official FLAVIO TV SVG logo."""
from pathlib import Path
import cairosvg

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "icons" / "flavio-tv.svg"
ANDROID_RES = ROOT / "android" / "app" / "src" / "main" / "res"

if not SOURCE.is_file():
    raise SystemExit(f"Logo não encontrado: {SOURCE}")
if not ANDROID_RES.is_dir():
    raise SystemExit(f"Recursos Android não encontrados: {ANDROID_RES}")

# Android launcher icon densities: mdpi, hdpi, xhdpi, xxhdpi, xxxhdpi.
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
    png = target_dir / "ic_launcher.png"
    cairosvg.svg2png(url=str(SOURCE), write_to=str(png),
                     output_width=size, output_height=size)
    (target_dir / "ic_launcher_round.png").write_bytes(png.read_bytes())

print("Ícones FLÁVIO TV gerados para todas as densidades Android.")
