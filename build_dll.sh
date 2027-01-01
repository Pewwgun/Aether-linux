#!/usr/bin/env bash
# ============================================================
#  build_dll.sh — Linux/Steam Deck build for AetherDLL components.
#
#  On Steam Deck, games run through Proton/Wine, so the existing Windows
#  DLLs are deployed into Proton prefixes via WINEDLLOVERRIDES. This script
#  cross-compiles the Windows DLLs using MinGW when available, or documents
#  the Proton prefix deployment for pre-built Windows DLLs.
#
#  For the native Linux Steam client, a separate LD_PRELOAD-based shared
#  library (libaether_preload.so) is built to hook Steam client calls.
#
#  Usage:
#    ./build_dll.sh              -> build native Linux .so components
#    ./build_dll.sh --all        -> also cross-compile Windows DLLs (needs mingw-w64)
# ============================================================
set -euo pipefail

ROOT="$(cd "$(dirname "$0")" && pwd)"
DLL_DIR="$ROOT/AetherDLL"
BUILD_DIR="$DLL_DIR/out/linux"
NATIVE_DIR="$BUILD_DIR/native"

BUILD_ALL=0
for arg in "$@"; do
    case "$arg" in
        --all) BUILD_ALL=1 ;;
    esac
done

step() { printf '\n\033[1;36m=== %s ===\033[0m\n' "$1"; }

# ── Native Linux LD_PRELOAD library ────────────────────────
step "Building libaether_preload.so"

mkdir -p "$NATIVE_DIR"

PRELOAD_SRC="$DLL_DIR/AetherPreload"
if [ -d "$PRELOAD_SRC" ]; then
    cmake -S "$PRELOAD_SRC" -B "$NATIVE_DIR/build" \
        -DCMAKE_BUILD_TYPE=Release \
        -DCMAKE_POSITION_INDEPENDENT_CODE=ON
    cmake --build "$NATIVE_DIR/build" --config Release
    cp "$NATIVE_DIR/build/libaether_preload.so" "$NATIVE_DIR/" 2>/dev/null || true
else
    echo "AetherPreload/ not yet implemented — skipping native .so build."
    echo "The Windows DLLs can still be deployed via Proton prefixes on Steam Deck."
fi

# ── Cross-compile Windows DLLs (optional) ──────────────────
if [ "$BUILD_ALL" = "1" ]; then
    if command -v x86_64-w64-mingw32-g++ >/dev/null 2>&1; then
        step "Cross-compiling Windows DLLs (mingw-w64)"
        CROSS_DIR="$BUILD_DIR/cross-win64"
        mkdir -p "$CROSS_DIR"
        cmake -S "$DLL_DIR" -B "$CROSS_DIR" \
            -DCMAKE_TOOLCHAIN_FILE="$DLL_DIR/cmake/mingw-w64-x86_64.cmake" \
            -DCMAKE_BUILD_TYPE=Release \
            -DAETHER_BUILD_TESTS=OFF
        cmake --build "$CROSS_DIR" --config Release
    else
        echo "mingw-w64 not found — skipping Windows DLL cross-compilation."
        echo "Install with: sudo pacman -S mingw-w64-gcc (SteamOS) or apt install mingw-w64 (Debian)"
    fi
fi

step "Done"
echo "Native Linux outputs: $NATIVE_DIR/"
[ "$BUILD_ALL" = "1" ] && echo "Windows cross-compiled outputs: $BUILD_DIR/cross-win64/" || true
