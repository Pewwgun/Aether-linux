#!/usr/bin/env bash
# Post-build hook for the AetherDesk AppImage.
# 1. Removes bundled Mesa/GL libs (host GPU drivers are used instead).
# 2. Injects WebKit env vars to prevent WebKitWebProcess SIGABRT on Steam Deck.
set -euo pipefail

APPDIR="${APPDIR:-.}"

# Strip bundled GL/Mesa/GPU driver libs.
find "$APPDIR" -type f \( \
    -name "libEGL*.so*" \
    -o -name "libGLX*.so*" \
    -o -name "libGLESv2*.so*" \
    -o -name "libGL.so*" \
    -o -name "libGLdispatch*.so*" \
    -o -name "libdrm*.so*" \
    -o -name "libgbm*.so*" \
    -o -name "libvulkan*.so*" \
    -o -name "libva*.so*" \
    -o -name "libglapi*.so*" \
    -o -name "*_dri.so" \
\) -delete 2>/dev/null || true

# Inject WebKit stability env vars into AppRun hooks.
HOOKS_DIR="$APPDIR/apprun-hooks"
if [ -d "$HOOKS_DIR" ]; then
    cat > "$HOOKS_DIR/aether-webkit-fix.sh" << 'HOOK'
#! /usr/bin/env bash
export WEBKIT_DISABLE_COMPOSITING_MODE=1
export WEBKIT_DISABLE_DMABUF_RENDERER=1
HOOK
fi

echo "[appimage-patch] Patched AppDir for Steam Deck compatibility"
