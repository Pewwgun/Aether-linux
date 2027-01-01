#!/usr/bin/env bash
# ============================================================
#  install_deck.sh — Steam Deck Gaming Mode installer for Aether.
#
#  Installs AetherDesk and the Aether hook libraries on a Steam Deck
#  without requiring root/sudo (SteamOS has an immutable root filesystem).
#
#  What it does:
#    1. Copies AetherDesk binary + assets to ~/.local/share/aether/
#    2. Installs the LD_PRELOAD library for the native Steam client
#    3. Sets up Proton prefix DLL overrides for game-level hooks
#    4. Adds AetherDesk as a Non-Steam Game shortcut in Steam
#    5. Creates a desktop entry (for Desktop Mode)
#
#  Usage:
#    ./install_deck.sh                -> install from this directory
#    ./install_deck.sh --uninstall    -> remove Aether completely
#
#  All files go under ~/.local/share/aether/ and ~/.local/share/applications/
#  (user-writable on SteamOS). No root required.
# ============================================================
set -euo pipefail

AETHER_DIR="${HOME}/.local/share/aether"
AETHER_BIN_DIR="${AETHER_DIR}/bin"
AETHER_LIB_DIR="${AETHER_DIR}/lib"
AETHER_CONFIG_DIR="${AETHER_DIR}/config"
AETHER_DATA_DIR="${AETHER_DIR}/data"
DESKTOP_DIR="${HOME}/.local/share/applications"
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"

# Steam shortcut helpers
STEAM_DIR="${HOME}/.local/share/Steam"
STEAM_USERDATA="${STEAM_DIR}/userdata"

info()  { printf '\033[1;36m[Aether]\033[0m %s\n' "$1"; }
ok()    { printf '\033[1;32m[Aether]\033[0m %s\n' "$1"; }
warn()  { printf '\033[1;33m[Aether]\033[0m %s\n' "$1"; }
error() { printf '\033[1;31m[Aether]\033[0m %s\n' "$1"; }

# ── Uninstall ──────────────────────────────────────────────
if [ "${1:-}" = "--uninstall" ]; then
    info "Removing Aether installation..."
    rm -rf "$AETHER_DIR"
    rm -f "${DESKTOP_DIR}/aetherdesk.desktop"
    # Remove LD_PRELOAD from Steam launch options (user must do manually for now).
    ok "Aether removed from ${AETHER_DIR}"
    warn "If you added AetherDesk as a Non-Steam Game, remove it manually from your Steam library."
    warn "If you set LD_PRELOAD in Steam launch options, remove it from each game's properties."
    exit 0
fi

# ── Locate build outputs ──────────────────────────────────
# Try portable tarball layout first, then raw build output.
DESK_BIN=""
for candidate in \
    "$SCRIPT_DIR/AetherDesk" \
    "$SCRIPT_DIR/AetherDesk/build/linux/AetherDesk-"*"/AetherDesk" \
    "$SCRIPT_DIR/AetherDesk/src-tauri/target/release/AetherDesk" \
; do
    if [ -f "$candidate" ] && [ -x "$candidate" ]; then
        DESK_BIN="$candidate"
        break
    fi
done

if [ -z "$DESK_BIN" ]; then
    error "AetherDesk binary not found. Build first with ./build_desk.sh"
    exit 1
fi

PRELOAD_SO=""
for candidate in \
    "$SCRIPT_DIR/libaether_preload.so" \
    "$SCRIPT_DIR/AetherDLL/out/linux/native/libaether_preload.so" \
; do
    if [ -f "$candidate" ]; then
        PRELOAD_SO="$candidate"
        break
    fi
done

# ── Install directories ───────────────────────────────────
info "Installing Aether to ${AETHER_DIR}..."
mkdir -p "$AETHER_BIN_DIR" "$AETHER_LIB_DIR" "$AETHER_CONFIG_DIR" "$AETHER_DATA_DIR" "$DESKTOP_DIR"

# ── Copy AetherDesk binary ────────────────────────────────
info "Installing AetherDesk binary..."
cp "$DESK_BIN" "$AETHER_BIN_DIR/AetherDesk"
chmod +x "$AETHER_BIN_DIR/AetherDesk"

# Copy default config assets if available.
DEFAULTS_DIR="$SCRIPT_DIR/AetherDesk/src-tauri/assets/defaults"
if [ -d "$DEFAULTS_DIR" ]; then
    cp -rn "$DEFAULTS_DIR"/* "$AETHER_CONFIG_DIR/" 2>/dev/null || true
fi

# ── Copy LD_PRELOAD library ───────────────────────────────
if [ -n "$PRELOAD_SO" ]; then
    info "Installing LD_PRELOAD library..."
    cp "$PRELOAD_SO" "$AETHER_LIB_DIR/libaether_preload.so"
else
    warn "libaether_preload.so not found — native Steam hooks will not be available."
    warn "Games running through Proton can still use the Windows DLLs."
fi

# ── Copy Windows DLLs for Proton prefix deployment ────────
DLL_BINS=""
for dll in AetherCore.dll AetherPayload.dll xinput1_4.dll; do
    for candidate in \
        "$SCRIPT_DIR/$dll" \
        "$SCRIPT_DIR/AetherDLL/out/"*"/bin/$dll" \
    ; do
        if [ -f "$candidate" ]; then
            info "Installing ${dll} (for Proton prefixes)..."
            cp "$candidate" "$AETHER_LIB_DIR/$dll"
            DLL_BINS="$DLL_BINS $dll"
            break
        fi
    done
done

# ── Create launcher script ────────────────────────────────
cat > "$AETHER_BIN_DIR/launch-aetherdesk.sh" << 'LAUNCHER'
#!/usr/bin/env bash
# Steam Deck Gaming Mode launcher for AetherDesk.
# This script is added as a Non-Steam Game in Steam.
DIR="$(cd "$(dirname "$0")" && pwd)"

# Force X11 backend for Gamescope compatibility in Gaming Mode.
export GDK_BACKEND=x11

# Disable WebKit compositing to avoid rendering issues under Gamescope.
export WEBKIT_DISABLE_COMPOSITING_MODE=1

# Scale for Steam Deck 1280x800 display.
export GDK_SCALE=1

exec "$DIR/AetherDesk" "$@"
LAUNCHER
chmod +x "$AETHER_BIN_DIR/launch-aetherdesk.sh"

# ── Create Proton helper script ───────────────────────────
cat > "$AETHER_BIN_DIR/aether-proton-setup.sh" << 'PROTON_HELPER'
#!/usr/bin/env bash
# Set up Aether DLL overrides for a specific game's Proton prefix.
#
# Usage: aether-proton-setup.sh <app_id>
#   Copies Aether DLLs into the game's Proton prefix and configures
#   WINEDLLOVERRIDES so they load when the game starts.
#
# To undo: aether-proton-setup.sh --remove <app_id>

AETHER_LIB="${HOME}/.local/share/aether/lib"
STEAM_DIR="${HOME}/.local/share/Steam"

if [ -z "${1:-}" ]; then
    echo "Usage: $0 [--remove] <app_id>"
    exit 1
fi

REMOVE=0
if [ "$1" = "--remove" ]; then
    REMOVE=1
    shift
fi
APP_ID="$1"

PREFIX="${STEAM_DIR}/steamapps/compatdata/${APP_ID}/pfx"
if [ ! -d "$PREFIX" ]; then
    echo "Proton prefix not found for AppID ${APP_ID}."
    echo "Launch the game once through Steam first to create the prefix."
    exit 1
fi

SYSTEM32="${PREFIX}/drive_c/windows/system32"

if [ "$REMOVE" = "1" ]; then
    echo "Removing Aether DLLs from prefix for AppID ${APP_ID}..."
    rm -f "${SYSTEM32}/AetherCore.dll" "${SYSTEM32}/AetherPayload.dll"
    # Restore original xinput1_4.dll from backup if present.
    if [ -f "${SYSTEM32}/xinput1_4.dll.aether.bak" ]; then
        mv "${SYSTEM32}/xinput1_4.dll.aether.bak" "${SYSTEM32}/xinput1_4.dll"
    fi
    echo "Done. Remove any WINEDLLOVERRIDES from the game's Steam launch options."
else
    echo "Installing Aether DLLs into prefix for AppID ${APP_ID}..."
    for dll in AetherCore.dll AetherPayload.dll; do
        if [ -f "${AETHER_LIB}/${dll}" ]; then
            cp "${AETHER_LIB}/${dll}" "${SYSTEM32}/${dll}"
            echo "  Installed ${dll}"
        fi
    done
    if [ -f "${AETHER_LIB}/xinput1_4.dll" ]; then
        # Back up the original xinput1_4.dll.
        if [ -f "${SYSTEM32}/xinput1_4.dll" ] && [ ! -f "${SYSTEM32}/xinput1_4.dll.aether.bak" ]; then
            cp "${SYSTEM32}/xinput1_4.dll" "${SYSTEM32}/xinput1_4.dll.aether.bak"
        fi
        cp "${AETHER_LIB}/xinput1_4.dll" "${SYSTEM32}/xinput1_4.dll"
        echo "  Installed xinput1_4.dll (original backed up)"
    fi
    echo ""
    echo "Add this to the game's Steam Launch Options:"
    echo "  WINEDLLOVERRIDES=\"xinput1_4=n,b\" %command%"
fi
PROTON_HELPER
chmod +x "$AETHER_BIN_DIR/aether-proton-setup.sh"

# ── Desktop entry (for Desktop Mode) ─────────────────────
cat > "${DESKTOP_DIR}/aetherdesk.desktop" << EOF
[Desktop Entry]
Name=AetherDesk
Comment=Steam Library Manager
Exec=${AETHER_BIN_DIR}/launch-aetherdesk.sh
Icon=${AETHER_DIR}/icon.png
Type=Application
Categories=Game;Utility;
Terminal=false
StartupWMClass=AetherDesk
EOF

# ── Summary ───────────────────────────────────────────────
ok "Aether installed successfully!"
echo ""
info "Installation:"
echo "  Binary:     ${AETHER_BIN_DIR}/AetherDesk"
echo "  Launcher:   ${AETHER_BIN_DIR}/launch-aetherdesk.sh"
echo "  Config:     ${AETHER_CONFIG_DIR}/"
echo "  Libraries:  ${AETHER_LIB_DIR}/"
echo ""
info "To use in Gaming Mode:"
echo "  1. Open Steam in Desktop Mode"
echo "  2. Games > Add a Non-Steam Game > Browse"
echo "  3. Select: ${AETHER_BIN_DIR}/launch-aetherdesk.sh"
echo "  4. Switch back to Gaming Mode — AetherDesk appears in your library"
echo ""
if [ -n "$PRELOAD_SO" ]; then
    info "To hook the native Steam client:"
    echo "  Add to Steam's launch options (Steam itself, not a game):"
    echo "    LD_PRELOAD=${AETHER_LIB_DIR}/libaether_preload.so %command%"
    echo ""
fi
if [ -n "$DLL_BINS" ]; then
    info "To hook a Proton game:"
    echo "  Run: ${AETHER_BIN_DIR}/aether-proton-setup.sh <app_id>"
    echo "  Then add to the game's Steam launch options:"
    echo "    WINEDLLOVERRIDES=\"xinput1_4=n,b\" %command%"
fi
