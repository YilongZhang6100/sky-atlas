#!/bin/sh
# Run with OpenImageIO's oiiotool on PATH. The app itself needs no network.
set -eu
cd "$(dirname "$0")"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
curl -fsSL https://assets.science.nasa.gov/content/dam/science/cds/svs/a000000/a004800/a004851/milkyway_2020_4k.exr -o "$work/map.exr"
echo "2eb802d6e68d170b410f766c7fec07f7518619f6b6708fdc81e9302d93e74fdb  $work/map.exr" | sha256sum -c -
# Preserve faint levels when packing linear starlight into eight bits.
oiiotool "$work/map.exr" --powc 0.60 -d uint8 --compression webp:89 -o "$work/map.webp"
# A data URL allows pixel reads even in a local file or a sandboxed embed.
{
  echo "// NASA's Scientific Visualization Studio, Ernie Wright. Deep Star Maps 2020 (J2000)."
  printf "const milkyWayURL='data:image/webp;base64,"
  base64 "$work/map.webp" | tr -d '\n'
  echo "';"
} > "$work/map.js"
mv "$work/map.js" milky-way-data.js
