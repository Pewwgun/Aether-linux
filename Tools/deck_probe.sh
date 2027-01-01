#!/usr/bin/env bash
# deck_probe.sh — Collects Steam Deck runtime info for finishing the Linux port.
# Run on your Steam Deck in Desktop Mode (Konsole).
# Usage: bash deck_probe.sh
# Output: ~/aether_probe/ directory with all collected data.

set -euo pipefail

OUT="$HOME/aether_probe"
rm -rf "$OUT"
mkdir -p "$OUT"

echo "=== Aether Steam Deck Probe ==="
echo "Output directory: $OUT"
echo

# --------------------------------------------------------------------------
# 1. System info
# --------------------------------------------------------------------------
echo "[1/8] System info..."
{
    echo "--- uname ---"
    uname -a
    echo
    echo "--- os-release ---"
    cat /etc/os-release 2>/dev/null || echo "(not found)"
    echo
    echo "--- cpu ---"
    lscpu | head -20
    echo
    echo "--- gpu ---"
    lspci 2>/dev/null | grep -i vga || echo "(lspci not available)"
    echo
    echo "--- display ---"
    echo "XDG_SESSION_TYPE=$XDG_SESSION_TYPE"
    echo "WAYLAND_DISPLAY=${WAYLAND_DISPLAY:-unset}"
    echo "DISPLAY=${DISPLAY:-unset}"
    echo "XDG_RUNTIME_DIR=${XDG_RUNTIME_DIR:-unset}"
    echo "XDG_DATA_HOME=${XDG_DATA_HOME:-unset}"
} > "$OUT/system_info.txt" 2>&1

# --------------------------------------------------------------------------
# 2. Find Steam installation
# --------------------------------------------------------------------------
echo "[2/8] Locating Steam..."
{
    echo "--- Steam paths ---"
    for d in \
        "$HOME/.steam/steam" \
        "$HOME/.local/share/Steam" \
        "$HOME/.steam/debian-installation" \
        "$HOME/snap/steam/common/.local/share/Steam" \
        "$HOME/.var/app/com.valvesoftware.Steam/data/Steam"; do
        if [ -d "$d" ]; then
            echo "FOUND: $d"
            echo "  ubuntu12_32: $(ls "$d/ubuntu12_32/" 2>/dev/null | head -5)"
            echo "  ubuntu12_64: $(ls "$d/ubuntu12_64/" 2>/dev/null | head -5)"
        fi
    done

    echo
    echo "--- Steam version ---"
    steam --version 2>/dev/null || echo "(steam --version failed)"
    echo

    echo "--- steamclient.so locations ---"
    find "$HOME/.steam" "$HOME/.local/share/Steam" \
        -name "steamclient.so" 2>/dev/null || echo "(not found)"
} > "$OUT/steam_paths.txt" 2>&1

# Resolve the steamclient.so path for later steps.
SC_SO=""
for candidate in \
    "$HOME/.steam/steam/ubuntu12_64/steamclient.so" \
    "$HOME/.local/share/Steam/ubuntu12_64/steamclient.so" \
    "$HOME/.steam/debian-installation/ubuntu12_64/steamclient.so"; do
    if [ -f "$candidate" ]; then
        SC_SO="$candidate"
        break
    fi
done

if [ -z "$SC_SO" ]; then
    echo "WARNING: steamclient.so not found. Some steps will be skipped."
    echo "         Make sure Steam is installed."
fi

# --------------------------------------------------------------------------
# 3. steamclient.so symbol tables
# --------------------------------------------------------------------------
echo "[3/8] Dumping steamclient.so symbols..."
if [ -n "$SC_SO" ]; then
    nm -D "$SC_SO" > "$OUT/steamclient_nm.txt" 2>&1 || echo "(nm failed)" > "$OUT/steamclient_nm.txt"
    readelf -s "$SC_SO" > "$OUT/steamclient_readelf.txt" 2>&1 || echo "(readelf failed)" > "$OUT/steamclient_readelf.txt"

    # Extract the interesting symbols for quick reference.
    {
        echo "--- Ownership / License ---"
        grep -iE "subscribed|ownership|license|appinstalled|bIsApp|package" "$OUT/steamclient_nm.txt" || echo "(none)"
        echo
        echo "--- Achievements / UserStats ---"
        grep -iE "achievement|userstats|userstat|getstat|setstat|storestat" "$OUT/steamclient_nm.txt" || echo "(none)"
        echo
        echo "--- Presence / Persona ---"
        grep -iE "persona|presence|gamesplayed|friendpersona|richpresence" "$OUT/steamclient_nm.txt" || echo "(none)"
        echo
        echo "--- IPC / Pipe / Message ---"
        grep -iE "ipc|pipe|cmsg|emsg|sendmsg|serialize|protobuf" "$OUT/steamclient_nm.txt" || echo "(none)"
        echo
        echo "--- DLC ---"
        grep -iE "dlc|isDlc|BIsDlc" "$OUT/steamclient_nm.txt" || echo "(none)"
        echo
        echo "--- Depot / Manifest ---"
        grep -iE "depot|manifest|decrypt" "$OUT/steamclient_nm.txt" || echo "(none)"
    } > "$OUT/steamclient_interesting.txt" 2>&1

    # File info.
    file "$SC_SO" > "$OUT/steamclient_file.txt" 2>&1
    ls -la "$SC_SO" >> "$OUT/steamclient_file.txt" 2>&1
else
    echo "(skipped — steamclient.so not found)" > "$OUT/steamclient_nm.txt"
fi

# --------------------------------------------------------------------------
# 4. Steam process info (only if Steam is running)
# --------------------------------------------------------------------------
echo "[4/8] Steam process info..."
STEAM_PID=$(pgrep -o steam 2>/dev/null || true)
if [ -n "$STEAM_PID" ]; then
    {
        echo "--- Steam processes ---"
        pgrep -a steam
        echo
        echo "--- Process maps ---"
        cat "/proc/$STEAM_PID/maps" 2>/dev/null || echo "(cannot read maps)"
        echo
        echo "--- Open sockets ---"
        ls -la "/proc/$STEAM_PID/fd" 2>/dev/null | grep socket | head -30 || echo "(none)"
        echo
        echo "--- Unix sockets ---"
        cat "/proc/$STEAM_PID/net/unix" 2>/dev/null | head -50 || echo "(cannot read)"
        echo
        echo "--- Environment (filtered) ---"
        tr '\0' '\n' < "/proc/$STEAM_PID/environ" 2>/dev/null \
            | grep -iE "^(STEAM|XDG_|HOME|LD_|DISPLAY|WAYLAND|DBUS)" || echo "(cannot read)"
        echo
        echo "--- Command line ---"
        tr '\0' ' ' < "/proc/$STEAM_PID/cmdline" 2>/dev/null || echo "(cannot read)"
        echo
    } > "$OUT/steam_process.txt" 2>&1
else
    echo "(Steam not running — start Steam and re-run for full data)" > "$OUT/steam_process.txt"
fi

# --------------------------------------------------------------------------
# 5. Steam IPC sockets
# --------------------------------------------------------------------------
echo "[5/8] Steam IPC sockets..."
{
    echo "--- /tmp/steam_* ---"
    ls -la /tmp/steam_* 2>/dev/null || echo "(none)"
    echo
    echo "--- XDG_RUNTIME_DIR steam sockets ---"
    ls -la "${XDG_RUNTIME_DIR:-/run/user/$(id -u)}"/steam* 2>/dev/null || echo "(none)"
    echo
    echo "--- All steam-related sockets ---"
    ss -lnp 2>/dev/null | grep -i steam || echo "(none from ss)"
    echo
    echo "--- Abstract sockets mentioning steam ---"
    ss -lnpx 2>/dev/null | grep -i steam || echo "(none)"
    echo
    echo "--- /tmp/ steam dirs ---"
    find /tmp -maxdepth 2 -name "*steam*" -ls 2>/dev/null || echo "(none)"
} > "$OUT/steam_sockets.txt" 2>&1

# --------------------------------------------------------------------------
# 6. Proton / Wine prefixes
# --------------------------------------------------------------------------
echo "[6/8] Proton & Wine info..."
{
    echo "--- Installed Proton versions ---"
    find "$HOME/.steam/steam/compatibilitytools.d" \
         "$HOME/.steam/steam/steamapps/common" \
         -maxdepth 1 -name "Proton*" -type d 2>/dev/null || echo "(none found)"
    echo
    echo "--- Sample compatdata prefixes (first 10) ---"
    ls -d "$HOME/.steam/steam/steamapps/compatdata"/*/ 2>/dev/null | head -10 || echo "(none)"
    echo
    echo "--- Example prefix structure ---"
    SAMPLE_PREFIX=$(ls -d "$HOME/.steam/steam/steamapps/compatdata"/*/ 2>/dev/null | head -1 || true)
    if [ -n "$SAMPLE_PREFIX" ]; then
        find "$SAMPLE_PREFIX" -maxdepth 3 -type f -name "*.dll" 2>/dev/null | head -10 || echo "(no dlls)"
        echo
        echo "--- user.reg winedlloverrides (first prefix) ---"
        grep -i "dlloverrides" "$SAMPLE_PREFIX/pfx/user.reg" 2>/dev/null | head -5 || echo "(none)"
    fi
} > "$OUT/proton_info.txt" 2>&1

# --------------------------------------------------------------------------
# 7. CEF / Chrome DevTools info
# --------------------------------------------------------------------------
echo "[7/8] CEF / Chrome DevTools..."
{
    echo "--- CEF remote debugging ---"
    find /tmp -maxdepth 2 -name "DevToolsActive*" 2>/dev/null || echo "(none in /tmp)"
    echo
    echo "--- Steam CEF command line args ---"
    if [ -n "$STEAM_PID" ]; then
        for pid in $(pgrep -P "$STEAM_PID" 2>/dev/null || true); do
            cmdline=$(tr '\0' ' ' < "/proc/$pid/cmdline" 2>/dev/null || true)
            if echo "$cmdline" | grep -qi "cef\|remote-debug\|devtools"; then
                echo "PID $pid: $cmdline"
            fi
        done
    fi
    echo
    echo "--- .cef-enable-remote-debugging marker ---"
    STEAM_ROOT="${HOME}/.steam/steam"
    if [ -e "$STEAM_ROOT/.cef-enable-remote-debugging" ]; then
        echo "EXISTS: $(ls -la "$STEAM_ROOT/.cef-enable-remote-debugging")"
    else
        echo "NOT PRESENT at $STEAM_ROOT/.cef-enable-remote-debugging"
    fi
} > "$OUT/cef_info.txt" 2>&1

# --------------------------------------------------------------------------
# 8. Gaming Mode info
# --------------------------------------------------------------------------
echo "[8/8] Gaming Mode info..."
{
    echo "--- Gamescope ---"
    pgrep -a gamescope 2>/dev/null || echo "(not running — probably in Desktop Mode)"
    echo
    echo "--- Non-Steam Game shortcuts ---"
    SHORTCUTS="$HOME/.steam/steam/userdata"
    if [ -d "$SHORTCUTS" ]; then
        find "$SHORTCUTS" -name "shortcuts.vdf" -ls 2>/dev/null || echo "(none)"
        echo
        echo "--- shortcuts.vdf content (binary, strings only) ---"
        for f in $(find "$SHORTCUTS" -name "shortcuts.vdf" 2>/dev/null); do
            echo "File: $f"
            strings "$f" 2>/dev/null | head -30
            echo "---"
        done
    fi
    echo
    echo "--- Decky Loader ---"
    if [ -d "$HOME/homebrew" ]; then
        echo "FOUND: $HOME/homebrew"
        ls "$HOME/homebrew/plugins/" 2>/dev/null || echo "(no plugins)"
    else
        echo "Decky Loader not installed"
    fi
} > "$OUT/gaming_mode.txt" 2>&1

# --------------------------------------------------------------------------
# Done — package it up
# --------------------------------------------------------------------------
echo
echo "=== Done! ==="
echo
echo "Files collected in: $OUT/"
ls -la "$OUT/"
echo

# Create a tarball for easy transfer.
TARBALL="$HOME/aether_probe.tar.gz"
tar -czf "$TARBALL" -C "$HOME" aether_probe/
echo "Tarball created: $TARBALL"
echo "Size: $(du -h "$TARBALL" | cut -f1)"
echo
echo "Transfer this file back to me (upload it to the chat)."
echo "If you're in Gaming Mode, copy it to a USB drive or use:"
echo "  scp $TARBALL your-pc:~/"
