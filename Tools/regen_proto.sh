#!/usr/bin/env bash
# ============================================================
# regen_proto.sh — Regenerate AetherDLL/proto/generated/steam_messages.pb.{h,cc}
#
# When needed: ONLY after editing AetherDLL/proto/steam_messages.proto
# Requirement: protoc MUST be version 25.3
# ============================================================
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PROTO_DIR="${ROOT}/AetherDLL/proto"
OUT_DIR="${PROTO_DIR}/generated"
PROTOC="${ROOT}/AetherDLL/out/linux/native/build/_deps/protobuf-build/protoc"

if [ ! -x "$PROTOC" ]; then
    if command -v protoc >/dev/null 2>&1; then
        echo "[WARNING] Using the protoc found in PATH: it MUST be version 25.3."
        protoc --version
        PROTOC="protoc"
    else
        echo "[ERROR] protoc not found."
        echo ""
        echo "  With AETHER_PROTO_PREGEN=ON protoc is not built. Alternatives:"
        echo "   1. Configure a build with -DAETHER_PROTO_PREGEN=OFF, build the"
        echo "      protoc target once, then re-run this script."
        echo "   2. Install protoc 25.3: apt install protobuf-compiler (or pacman -S protobuf)"
        exit 1
    fi
fi

mkdir -p "$OUT_DIR"
"$PROTOC" "--cpp_out=lite:${OUT_DIR}" -I "$PROTO_DIR" "${PROTO_DIR}/steam_messages.proto"

echo ""
echo "Done: ${OUT_DIR}/steam_messages.pb.h and .cc regenerated."
echo "Remember to commit them TOGETHER with steam_messages.proto."
