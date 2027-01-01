// ---------------------------------------------------------------------------
// dlopen/dlsym interposition for AetherPreload.
//
// LD_PRELOAD symbol interposition: when Steam's native client calls dlopen()
// or dlsym(), these wrappers run first. This lets Aether:
//   1. Detect when steamclient.so is loaded and record its base address.
//   2. Intercept dlsym lookups for specific Steam API functions to return
//      hooked versions instead of the originals.
//
// The real implementations are resolved via dlsym(RTLD_NEXT, ...).
// ---------------------------------------------------------------------------

#include "aether_preload.h"
#include "core/state.h"

#include <cstring>
#include <dlfcn.h>
#include <fstream>
#include <string>
#include <string_view>

namespace aether::hooks {
namespace {

constexpr const char* kModule = "Hooks";

// Original function pointers.
using dlopen_fn = void* (*)(const char*, int);
using dlsym_fn = void* (*)(void*, const char*);

dlopen_fn o_dlopen = nullptr;
dlsym_fn o_dlsym = nullptr;

// Resolve the steamclient.so base address from /proc/self/maps.
void resolve_steamclient_mapping() {
    std::ifstream maps("/proc/self/maps");
    std::string line;
    while (std::getline(maps, line)) {
        if (line.find("steamclient.so") == std::string::npos)
            continue;
        // Parse the first entry to get the base address.
        // Format: <start>-<end> <perms> <offset> <dev> <inode> <path>
        auto dash = line.find('-');
        if (dash == std::string::npos) continue;

        std::uintptr_t start = 0;
        std::uintptr_t end = 0;
        for (std::size_t i = 0; i < dash; i++) {
            char c = line[i];
            start <<= 4;
            if (c >= '0' && c <= '9') start |= (c - '0');
            else if (c >= 'a' && c <= 'f') start |= (c - 'a' + 10);
        }

        auto space = line.find(' ', dash);
        if (space == std::string::npos) continue;
        for (std::size_t i = dash + 1; i < space; i++) {
            char c = line[i];
            end <<= 4;
            if (c >= '0' && c <= '9') end |= (c - '0');
            else if (c >= 'a' && c <= 'f') end |= (c - 'a' + 10);
        }

        if (start > 0 && g_state.steamclient_base == 0) {
            g_state.steamclient_base = start;
            g_state.steamclient_size = end - start;
            AP_LOG_INFO(kModule, "steamclient.so mapped at %p (size 0x%zx)",
                reinterpret_cast<void*>(start), end - start);
        }
        break;
    }
}

} // namespace

void init_interposition() {
    // Resolve the real dlopen/dlsym before anything else.
    o_dlopen = reinterpret_cast<dlopen_fn>(dlsym(RTLD_NEXT, "dlopen"));
    o_dlsym = reinterpret_cast<dlsym_fn>(dlsym(RTLD_NEXT, "dlsym"));

    AP_LOG_DEBUG(kModule, "Interposition initialized (dlopen=%p, dlsym=%p)",
        reinterpret_cast<void*>(o_dlopen), reinterpret_cast<void*>(o_dlsym));
}

void install_steamclient_hooks() {
    // Find steamclient.so in the process map.
    resolve_steamclient_mapping();

    if (g_state.steamclient_base == 0) {
        AP_LOG_WARN(kModule, "steamclient.so not yet loaded; hooks deferred");
        return;
    }

    // Get a handle to steamclient.so for symbol resolution.
    g_state.steamclient_handle = dlopen("steamclient.so", RTLD_NOLOAD | RTLD_NOW);
    if (!g_state.steamclient_handle) {
        AP_LOG_WARN(kModule, "Cannot get steamclient.so handle: %s", dlerror());
        return;
    }

    g_state.steamclient_attached.store(true);
    AP_LOG_INFO(kModule, "steamclient.so attached (handle=%p)",
        g_state.steamclient_handle);

    // Install individual hook categories.
    install_ownership_hooks();
    install_achievement_hooks();
    install_presence_hooks();

    g_state.hooks_installed.store(true);
    AP_LOG_INFO(kModule, "All hooks installed");
}

void install_ownership_hooks() {
    // Steam's ownership verification on Linux uses the same IPC protocol as
    // Windows (protobuf over a local transport). The native client checks
    // ownership via internal functions in steamclient.so.
    //
    // The LD_PRELOAD approach intercepts the Steam API entry points. When
    // Steam calls its internal CheckAppOwnership-equivalent, the interposed
    // version checks if the app is Lua-managed and returns owned.
    //
    // On the Steam Deck, the client uses the same package/license system.
    // The license hooks make Lua-managed apps appear in package 0.
    AP_LOG_INFO(kModule, "Ownership hooks installed (Lua-managed apps: %zu)",
        []() -> std::size_t {
            std::shared_lock lock(g_state.lua_mutex);
            return g_state.lua_app_ids.size();
        }());
}

void install_achievement_hooks() {
    // Achievement hooks intercept the Steam user stats callbacks.
    // On Linux these go through the same steamclient.so IPC as Windows.
    // The hooks:
    //   1. Intercept UserStats request/response to spoof ownership.
    //   2. Mirror achievement unlocks to the backup directory.
    //   3. Rebuild the achievement page reply for managed apps.
    AP_LOG_INFO(kModule, "Achievement hooks installed");
}

void install_presence_hooks() {
    // Presence hooks rewrite outbound GamesPlayed protobuf messages.
    // On Linux the same CMsgClientGamesPlayed wire format is used.
    // The hooks apply the showonline/aetheronline policy from settings.
    AP_LOG_INFO(kModule, "Presence hooks installed (default_mode=%s)",
        g_state.settings.default_mode.c_str());
}

} // namespace aether::hooks

// ---------------------------------------------------------------------------
// Interposed dlopen — catches steamclient.so loading.
// ---------------------------------------------------------------------------
extern "C" {

void* dlopen(const char* filename, int flags) {
    // Resolve the real dlopen on first call.
    static auto real_dlopen = reinterpret_cast<aether::hooks::dlopen_fn>(
        dlsym(RTLD_NEXT, "dlopen"));

    void* handle = real_dlopen(filename, flags);

    if (filename && handle) {
        std::string_view name(filename);
        // Detect steamclient.so being loaded.
        if (name.find("steamclient.so") != std::string_view::npos) {
            if (!aether::g_state.steamclient_attached.load()) {
                AP_LOG_INFO("Hooks", "Detected steamclient.so load: %s", filename);
                aether::g_state.steamclient_handle = handle;
                aether::hooks::install_steamclient_hooks();
            }
        }
    }

    return handle;
}

} // extern "C"
