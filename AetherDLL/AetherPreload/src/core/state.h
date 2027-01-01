#pragma once
// ---------------------------------------------------------------------------
// Central application state for AetherPreload.
//
// Mirrors AetherCoreState from the Windows DLL: all shared mutable runtime
// data lives here so ownership and lifetime are explicit. Module-local state
// is allowed only for the exceptions documented in ARCHITECTURE.md.
// ---------------------------------------------------------------------------

#include "aether_preload.h"

#include <atomic>
#include <cstdint>
#include <map>
#include <mutex>
#include <shared_mutex>
#include <string>
#include <unordered_map>
#include <unordered_set>
#include <vector>

namespace aether {

struct ManifestOverride {
    std::uint64_t gid = 0;
    std::uint64_t size = 0;
};

struct PreloadState {
    // Settings snapshot (immutable after load, reloaded atomically).
    config::Settings settings;

    // Lua-provided data, guarded by lua_mutex.
    mutable std::shared_mutex lua_mutex;

    // App IDs registered by Lua scripts.
    std::unordered_set<std::uint32_t> lua_app_ids;

    // Depot ID -> hex-encoded decryption key.
    std::unordered_map<std::uint32_t, std::string> depot_keys;

    // App ID -> list of depot IDs it declares.
    std::unordered_map<std::uint32_t, std::vector<std::uint32_t>> app_depots;

    // Depot ID -> manifest override (pinned GID + size).
    std::unordered_map<std::uint32_t, ManifestOverride> manifest_overrides;

    // DLC tokens: depot ID -> token string.
    std::unordered_map<std::uint32_t, std::string> dlc_tokens;

    // Lifecycle flags.
    std::atomic<bool> hooks_installed{false};
    std::atomic<bool> steamclient_attached{false};
    std::atomic<bool> shutdown_requested{false};

    // steamclient.so base address and handle (resolved at attach time).
    void* steamclient_handle = nullptr;
    std::uintptr_t steamclient_base = 0;
    std::size_t steamclient_size = 0;
};

/// Global state instance. Initialized in preload_init().
extern PreloadState g_state;

} // namespace aether
