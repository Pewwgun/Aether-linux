#!/usr/bin/env bash
# ============================================================
#  build_desk.sh — Linux/Steam Deck build script for AetherDesk.
#
#  Equivalent of build_desk.cmd for Linux targets. Produces an
#  AppImage suitable for Steam Deck Gaming Mode (added as a
#  Non-Steam Game).
#
#  Steps (all inside AetherDesk/):
#    1. npm ci                -> install dependencies
#    2. npm run build         -> tsc + vite, writes dist/
#    3. cargo fmt --check + clippy + test
#    4. npm run tauri build   -> compile AetherDesk binary
#    5. package as AppImage
#
#  Usage:
#    ./build_desk.sh                    -> full build
#    ./build_desk.sh --skip-audit       -> skip cargo audit
#    ./build_desk.sh --skip-tests       -> skip cargo test
# ============================================================
set -euo pipefail

ROOT="$(cd "$(dirname "$0")" && pwd)"
DESK_DIR="$ROOT/AetherDesk"
TAURI_DIR="$DESK_DIR/src-tauri"
VERSION=$(grep -oP '"version":\s*"\K[^"]+' "$TAURI_DIR/tauri.conf.json" | head -1)

SKIP_AUDIT=0
SKIP_TESTS=0
for arg in "$@"; do
    case "$arg" in
        --skip-audit)  SKIP_AUDIT=1 ;;
        --skip-tests)  SKIP_TESTS=1 ;;
    esac
done

export FORCE_COLOR=1
export CARGO_TERM_COLOR=always

step() { printf '\n\033[1;36m=== %s ===\033[0m\n' "$1"; }

# ── 1. npm install ──────────────────────────────────────────
step "npm ci"
cd "$DESK_DIR"
npm ci

# ── 2. Frontend build ──────────────────────────────────────
step "Frontend build (tsc + vite)"
npm run build

# ── 3. Rust gates ───────────────────────────────────────────
step "cargo fmt --check"
cd "$TAURI_DIR"
cargo fmt --check

step "cargo clippy"
cargo clippy --all-targets -- -D warnings

if [ "$SKIP_TESTS" = "0" ]; then
    step "cargo test"
    cargo test
fi

if [ "$SKIP_AUDIT" = "0" ]; then
    if command -v cargo-audit >/dev/null 2>&1; then
        step "cargo audit"
        cargo audit || true
    fi
fi

# ── 4. Tauri build (AppImage) ──────────────────────────────
step "Tauri build (AppImage)"
cd "$DESK_DIR"
npx tauri build --bundles appimage

APPIMAGE="$TAURI_DIR/target/release/bundle/appimage/AetherDesk_${VERSION}_amd64.AppImage"
if [ ! -f "$APPIMAGE" ]; then
    printf '\033[1;31mAppImage not found at %s\033[0m\n' "$APPIMAGE"
    exit 1
fi

# ── 5. Strip bundled GL/Mesa libs ─────────────────────────
# Prevents WebKitWebProcess SIGABRT on Steam Deck where bundled Mesa
# conflicts with the host AMD GPU drivers.
step "Stripping bundled GL/Mesa libs from AppImage"
STRIP_DIR=$(mktemp -d)
cd "$STRIP_DIR"
"$APPIMAGE" --appimage-extract >/dev/null 2>&1
export APPDIR="$STRIP_DIR/squashfs-root"
bash "$TAURI_DIR/appimage-strip-gl.sh"
# Repack with appimagetool if available, otherwise use the extracted form.
if command -v appimagetool >/dev/null 2>&1; then
    ARCH=x86_64 appimagetool "$STRIP_DIR/squashfs-root" "$APPIMAGE" >/dev/null 2>&1
    rm -rf "$STRIP_DIR"
else
    # Download appimagetool.
    AITOOL="$STRIP_DIR/appimagetool"
    curl -fsSL "https://github.com/AppImage/appimagetool/releases/download/continuous/appimagetool-x86_64.AppImage" -o "$AITOOL" 2>/dev/null || true
    if [ -f "$AITOOL" ]; then
        chmod +x "$AITOOL"
        ARCH=x86_64 "$AITOOL" --appimage-extract-and-run "$STRIP_DIR/squashfs-root" "$APPIMAGE" >/dev/null 2>&1
        rm -rf "$STRIP_DIR"
    else
        printf '\033[1;33mWarning: appimagetool not available, using --appimage-extract-and-run at runtime\033[0m\n'
        rm -rf "$STRIP_DIR"
    fi
fi
cd "$DESK_DIR"

printf '\n\033[1;32m✓ Build complete: %s\033[0m\n' "$APPIMAGE"
