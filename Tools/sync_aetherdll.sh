#!/usr/bin/env bash
# ============================================================================
# sync_aetherdll.sh — Refresh AetherDLL source timestamps (Linux equivalent)
#
# Files downloaded from GitHub carry the commit time, which may be older than
# compiled objects. This script touches only files whose content hash changed
# since the last run, so a subsequent build recompiles only what changed.
#
# Usage: ./Tools/sync_aetherdll.sh
# ============================================================================
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DLL_DIR="${ROOT}/AetherDLL"
HASH_CACHE="${DLL_DIR}/out/.sync_hashes"

if [ ! -d "$DLL_DIR" ]; then
    echo "AetherDLL directory not found at ${DLL_DIR}"
    exit 1
fi

mkdir -p "$(dirname "$HASH_CACHE")"
touch "$HASH_CACHE"

UPDATED=0
CHECKED=0

while IFS= read -r -d '' file; do
    CHECKED=$((CHECKED + 1))
    hash=$(sha256sum "$file" | cut -d' ' -f1)
    rel="${file#"$DLL_DIR/"}"
    old_hash=$(grep "^${rel}:" "$HASH_CACHE" 2>/dev/null | cut -d: -f2- || true)
    if [ "$hash" != "$old_hash" ]; then
        touch "$file"
        UPDATED=$((UPDATED + 1))
        # Update cache in place.
        grep -v "^${rel}:" "$HASH_CACHE" > "${HASH_CACHE}.tmp" 2>/dev/null || true
        echo "${rel}:${hash}" >> "${HASH_CACHE}.tmp"
        mv "${HASH_CACHE}.tmp" "$HASH_CACHE"
    fi
done < <(find "$DLL_DIR" \( -name "*.cpp" -o -name "*.h" -o -name "*.c" -o -name "*.proto" \) \
    -not -path "*/out/*" -not -path "*/_deps/*" -print0)

echo "Checked ${CHECKED} files, refreshed ${UPDATED}."
