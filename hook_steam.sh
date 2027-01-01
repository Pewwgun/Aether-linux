#!/usr/bin/env bash
# hook_steam.sh — Patch Steam to load Aether's LD_PRELOAD hook.
# For users who already ran install_deck.sh and just need the hook wired up.
# Usage: bash hook_steam.sh          (install hook)
#        bash hook_steam.sh --remove  (remove hook)
set -euo pipefail

PRELOAD_LIB="${HOME}/.local/share/aether/lib/libaether_preload.so"
STEAM_SH="${HOME}/.steam/steam.sh"
MARKER="# [Aether]"

info()  { printf '\033[1;36m[Aether]\033[0m %s\n' "$1"; }
ok()    { printf '\033[1;32m[Aether]\033[0m %s\n' "$1"; }
error() { printf '\033[1;31m[Aether]\033[0m %s\n' "$1"; }

if [ "${1:-}" = "--remove" ]; then
    if [ -f "${STEAM_SH}.aether.bak" ]; then
        mv "${STEAM_SH}.aether.bak" "$STEAM_SH"
        ok "Hook removed. Restart Steam."
    else
        info "No hook found to remove."
    fi
    exit 0
fi

if [ ! -f "$PRELOAD_LIB" ]; then
    error "libaether_preload.so not found at ${PRELOAD_LIB}"
    error "Run install_deck.sh first."
    exit 1
fi

if [ ! -f "$STEAM_SH" ]; then
    error "steam.sh not found at ${STEAM_SH}"
    exit 1
fi

if grep -q "$MARKER" "$STEAM_SH" 2>/dev/null; then
    ok "Hook is already installed. Restart Steam if you haven't."
    exit 0
fi

cp "$STEAM_SH" "${STEAM_SH}.aether.bak"
sed -i "1 a\\${MARKER} Hook the native Steam client via LD_PRELOAD.\nexport LD_PRELOAD=\"\${HOME}/.local/share/aether/lib/libaether_preload.so\${LD_PRELOAD:+:\$LD_PRELOAD}\"" "$STEAM_SH"
ok "Hook installed. Restart Steam for it to take effect."
