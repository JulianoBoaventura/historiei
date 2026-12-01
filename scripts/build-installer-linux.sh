#!/usr/bin/env bash
# Gera release/HISTORIEI-Setup.exe no Linux sem Wine, usando o makensis nativo que o
# electron-builder baixa no cache. Pré-requisito: `npx electron-builder --win --dir`
# (gera release/win-unpacked). Para releases oficiais use o workflow release.yml.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
VERSION="$(node -p "require('$ROOT/package.json').version")"
NSIS_DIR="$(dirname "$(find "$HOME/.cache/electron-builder" -path '*nsis-3*' -name makensis -path '*linux*' | head -n1)")/.."
NSIS_DIR="$(cd "$NSIS_DIR" && pwd)"
test -d "$ROOT/release/win-unpacked" || { echo "release/win-unpacked não existe: rode 'npx electron-builder --win --dir' antes." >&2; exit 1; }
chmod +x "$NSIS_DIR/linux/makensis"
NSISDIR="$NSIS_DIR" "$NSIS_DIR/linux/makensis" -V2 \
  -DVERSION="$VERSION" \
  -DSRCDIR="$ROOT/release/win-unpacked" \
  -DICON="$ROOT/build/icon.ico" \
  -DOUTFILE="$ROOT/release/HISTORIEI-Setup.exe" \
  "$ROOT/build/nsis-local/historiei-local.nsi"
( cd "$ROOT/release" && sha256sum HISTORIEI-Setup.exe > HISTORIEI-Setup.exe.sha256 )
echo "OK: $ROOT/release/HISTORIEI-Setup.exe"
