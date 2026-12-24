#!/usr/bin/env bash
# Builds SYNTH-01 with Blender 5.3. Set BLENDER_EXE to the executable, or have `blender` on PATH.
# From WSL, a Windows blender.exe works too.
#   blender/scripts/run.sh all                 rebuild everything: spec, models, .blend, renders, checks
#   blender/scripts/run.sh build.py glb ao     run one script with arguments
set -euo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
repo="$(cd "$here/../.." && pwd)"
exe="${BLENDER_EXE:-$(command -v blender || command -v blender.exe || true)}"
if [ -z "$exe" ]; then
  echo "Blender not found. Set BLENDER_EXE=/path/to/blender or add it to PATH." >&2
  exit 1
fi
blender() {
  local script="$here/$1"; shift
  if [[ "$exe" == *.exe ]] && command -v wslpath >/dev/null; then script="$(wslpath -w "$script")"; fi
  (cd "$(dirname "$exe")" && "$exe" -b --factory-startup --python-exit-code 1 -P "$script" -- "$@")
}
if [ "${1:-}" = all ]; then
  node "$repo/scripts/export-spec.ts"
  blender build.py ao glb blend render=hero:2400:384 render={front,rear,side,detail,keyboard,exploded}:1920:256
  node "$repo/scripts/optimize-glb.ts"
  python3 "$here/validate.py" --raw
  python3 "$here/validate.py"
else
  blender "$@"
fi
