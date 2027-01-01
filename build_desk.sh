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

# ── 4. Tauri build ─────────────────────────────────────────
step "Tauri build"
cd "$DESK_DIR"
npm run tauri build

# ── 5. Package ─────────────────────────────────────────────
step "Package"

RELEASE_BIN="$TAURI_DIR/target/release/AetherDesk"
BUILD_OUT="$DESK_DIR/build/linux"
mkdir -p "$BUILD_OUT"

# Create a portable tarball with the binary and default configs.
PORTABLE="$BUILD_OUT/AetherDesk-${VERSION}-linux-x86_64"
rm -rf "$PORTABLE"
mkdir -p "$PORTABLE/AetherData/config"

cp "$RELEASE_BIN" "$PORTABLE/"
chmod +x "$PORTABLE/AetherDesk"

# Copy default config assets if they exist.
DEFAULTS_DIR="$TAURI_DIR/assets/defaults"
if [ -d "$DEFAULTS_DIR" ]; then
    cp -r "$DEFAULTS_DIR"/* "$PORTABLE/AetherData/config/" 2>/dev/null || true
fi

# Create launcher script for Steam Deck (Non-Steam Game entry).
cat > "$PORTABLE/launch.sh" << 'LAUNCHER'
#!/usr/bin/env bash
# Steam Deck Gaming Mode launcher for AetherDesk.
# Add this script as a Non-Steam Game in Steam.
DIR="$(cd "$(dirname "$0")" && pwd)"
export GDK_BACKEND=x11
export WEBKIT_DISABLE_COMPOSITING_MODE=1
exec "$DIR/AetherDesk" "$@"
LAUNCHER
chmod +x "$PORTABLE/launch.sh"

# Create tarball.
cd "$BUILD_OUT"
tar czf "AetherDesk-${VERSION}-linux-x86_64.tar.gz" "$(basename "$PORTABLE")"

printf '\n\033[1;32m✓ Build complete: %s\033[0m\n' \
    "$BUILD_OUT/AetherDesk-${VERSION}-linux-x86_64.tar.gz"
