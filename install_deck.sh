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

# ── Steam wrapper management ─────────────────────────────
# Steam on Linux launches via steam.sh. We create a small wrapper that sets
# LD_PRELOAD before exec-ing the real client, and point the desktop/menu
# shortcut at the wrapper. This hooks the native Steam client automatically.
STEAM_WRAPPER="${AETHER_DIR}/steam-aether.sh"
REAL_STEAM="${STEAM_DIR}/steam.sh"

install_steam_wrapper() {
    if [ ! -f "$REAL_STEAM" ]; then
        warn "steam.sh not found at ${REAL_STEAM} — skipping automatic Steam hook."
        warn "Set LD_PRELOAD manually in Steam's launch options."
        return
    fi

    info "Creating Steam wrapper for LD_PRELOAD hook..."
    cat > "$STEAM_WRAPPER" << WRAPPER
#!/usr/bin/env bash
# Aether Steam wrapper — loads libaether_preload.so into the Steam client.
# Remove with: install_deck.sh --uninstall
export LD_PRELOAD="\${HOME}/.local/share/aether/lib/libaether_preload.so\${LD_PRELOAD:+:\$LD_PRELOAD}"
exec "${REAL_STEAM}" "\$@"
WRAPPER
    chmod +x "$STEAM_WRAPPER"

    # Point the desktop shortcut at the wrapper.
    STEAM_DESKTOP="${HOME}/.local/share/applications/steam.desktop"
    STEAM_DESKTOP_SRC="/usr/share/applications/steam.desktop"
    if [ -f "$STEAM_DESKTOP_SRC" ] && [ ! -f "${STEAM_DESKTOP}.aether.bak" ]; then
        # Copy system desktop file to user dir so we can override it.
        cp "$STEAM_DESKTOP_SRC" "$STEAM_DESKTOP" 2>/dev/null || true
    fi
    if [ -f "$STEAM_DESKTOP" ]; then
        # Back up original.
        if [ ! -f "${STEAM_DESKTOP}.aether.bak" ]; then
            cp "$STEAM_DESKTOP" "${STEAM_DESKTOP}.aether.bak"
        fi
        # Replace Exec= line to use our wrapper.
        sed -i "s|^Exec=.*steam.*|Exec=${STEAM_WRAPPER} %U|" "$STEAM_DESKTOP"
        ok "Steam desktop shortcut updated to load Aether hooks."
    fi

    # On Steam Deck Gaming Mode, Steam is launched by the session manager,
    # not a .desktop file. We hook it via ~/.steam/steam.sh override:
    # create a user-level steam.sh that wraps the real one.
    USER_STEAM_SH="${HOME}/.steam/steam.sh"
    if [ -f "$USER_STEAM_SH" ] && ! grep -q "aether" "$USER_STEAM_SH" 2>/dev/null; then
        # Patch the existing steam.sh to add LD_PRELOAD at the top.
        if [ ! -f "${USER_STEAM_SH}.aether.bak" ]; then
            cp "$USER_STEAM_SH" "${USER_STEAM_SH}.aether.bak"
        fi
        # Insert LD_PRELOAD export after the shebang line.
        sed -i '1 a\# [Aether] Hook the native Steam client via LD_PRELOAD.\nexport LD_PRELOAD="${HOME}/.local/share/aether/lib/libaether_preload.so${LD_PRELOAD:+:$LD_PRELOAD}"' "$USER_STEAM_SH"
        ok "Patched ~/.steam/steam.sh for Gaming Mode hook."
    fi
}

remove_steam_wrapper() {
    # Restore the original desktop shortcut.
    STEAM_DESKTOP="${HOME}/.local/share/applications/steam.desktop"
    if [ -f "${STEAM_DESKTOP}.aether.bak" ]; then
        mv "${STEAM_DESKTOP}.aether.bak" "$STEAM_DESKTOP"
        info "Restored original Steam desktop shortcut."
    fi

    # Restore the original steam.sh.
    USER_STEAM_SH="${HOME}/.steam/steam.sh"
    if [ -f "${USER_STEAM_SH}.aether.bak" ]; then
        mv "${USER_STEAM_SH}.aether.bak" "$USER_STEAM_SH"
        info "Restored original ~/.steam/steam.sh."
    fi

    rm -f "$STEAM_WRAPPER"
}

# ── Uninstall ──────────────────────────────────────────────
if [ "${1:-}" = "--uninstall" ]; then
    info "Removing Aether installation..."
    remove_steam_wrapper
    rm -rf "$AETHER_DIR"
    rm -f "${DESKTOP_DIR}/aetherdesk.desktop"
    ok "Aether removed from ${AETHER_DIR}"
    ok "Steam hooks removed — restart Steam for changes to take effect."
    warn "If you added AetherDesk as a Non-Steam Game, remove it manually from your Steam library."
    exit 0
fi

# ── Locate build outputs ──────────────────────────────────
# Prefer AppImage (bundles WebKitGTK), fall back to raw binary.
DESK_BIN=""
DESK_IS_APPIMAGE=0
for candidate in \
    "$SCRIPT_DIR/AetherDesk"*.AppImage \
    "$SCRIPT_DIR/AetherDesk/src-tauri/target/release/bundle/appimage/AetherDesk"*.AppImage \
; do
    if [ -f "$candidate" ] && [ -x "$candidate" ]; then
        DESK_BIN="$candidate"
        DESK_IS_APPIMAGE=1
        break
    fi
done
if [ -z "$DESK_BIN" ]; then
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
fi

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
if [ "$DESK_IS_APPIMAGE" = "1" ]; then
    info "Installing AetherDesk AppImage (bundles all dependencies)..."
    cp "$DESK_BIN" "$AETHER_BIN_DIR/AetherDesk.AppImage"
    chmod +x "$AETHER_BIN_DIR/AetherDesk.AppImage"
else
    info "Installing AetherDesk binary..."
    cp "$DESK_BIN" "$AETHER_BIN_DIR/AetherDesk"
    chmod +x "$AETHER_BIN_DIR/AetherDesk"
fi

# Copy default config assets if available.
DEFAULTS_DIR="$SCRIPT_DIR/AetherDesk/src-tauri/assets/defaults"
if [ -d "$DEFAULTS_DIR" ]; then
    cp -rn "$DEFAULTS_DIR"/* "$AETHER_CONFIG_DIR/" 2>/dev/null || true
fi

# ── Copy LD_PRELOAD library ───────────────────────────────
if [ -n "$PRELOAD_SO" ]; then
    info "Installing LD_PRELOAD library..."
    cp "$PRELOAD_SO" "$AETHER_LIB_DIR/libaether_preload.so"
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

# Prevent WebKitWebProcess crashes from bundled Mesa/GL conflicting with host GPU.
export WEBKIT_DISABLE_COMPOSITING_MODE=1
export WEBKIT_DISABLE_DMABUF_RENDERER=1

# Tell the AppImage not to override the host's GL/EGL/Vulkan drivers.
export APPIMAGE_GL_UNLOAD=1

# Scale for Steam Deck 1280x800 display.
export GDK_SCALE=1

# AppImage needs FUSE or --appimage-extract-and-run on SteamOS.
if [ -f "$DIR/AetherDesk.AppImage" ]; then
    exec env -u LIBGL_DRIVERS_PATH -u LIBVA_DRIVERS_PATH \
        "$DIR/AetherDesk.AppImage" --appimage-extract-and-run "$@"
else
    exec "$DIR/AetherDesk" "$@"
fi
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

# ── Hook Steam via LD_PRELOAD ────────────────────────────
if [ -n "$PRELOAD_SO" ]; then
    install_steam_wrapper
fi

# ── Summary ───────────────────────────────────────────────
ok "Aether installed successfully!"
echo ""
info "Installation:"
echo "  Binary:     ${AETHER_BIN_DIR}/AetherDesk"
echo "  Launcher:   ${AETHER_BIN_DIR}/launch-aetherdesk.sh"
echo "  Config:     ${AETHER_CONFIG_DIR}/"
echo "  Libraries:  ${AETHER_LIB_DIR}/"
echo ""
if [ -n "$PRELOAD_SO" ]; then
    ok "Steam client hook installed automatically."
    echo "  Restart Steam for the hook to take effect."
    echo ""
fi
info "To use AetherDesk in Gaming Mode:"
echo "  1. Open Steam in Desktop Mode"
echo "  2. Games > Add a Non-Steam Game > Browse"
echo "  3. Select: ${AETHER_BIN_DIR}/launch-aetherdesk.sh"
echo "  4. Switch back to Gaming Mode — AetherDesk appears in your library"
echo ""
if [ -n "$DLL_BINS" ]; then
    info "To hook a Proton game:"
    echo "  Run: ${AETHER_BIN_DIR}/aether-proton-setup.sh <app_id>"
    echo "  Then add to the game's Steam launch options:"
    echo "    WINEDLLOVERRIDES=\"xinput1_4=n,b\" %command%"
fi
