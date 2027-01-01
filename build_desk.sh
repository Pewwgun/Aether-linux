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

printf '\n\033[1;32m✓ Build complete: %s\033[0m\n' "$APPIMAGE"
