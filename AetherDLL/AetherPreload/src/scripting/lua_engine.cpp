// ---------------------------------------------------------------------------
// Lua scripting engine for AetherPreload.
//
// Mirrors AetherCore's ScriptEngine: loads .lua files from the configured
// directory, exposes the same binding surface (addappid, setManifestid,
// addtoken, etc.), and populates the global PreloadState with the results.
//
// The bindings match the Windows DLL so the same .lua scripts work on both
// platforms without modification.
// ---------------------------------------------------------------------------

#include "aether_preload.h"
#include "core/state.h"

extern "C" {
#include <lauxlib.h>
#include <lua.h>
#include <lualib.h>
}

#include <cstdint>
#include <filesystem>
#include <mutex>
#include <string>
#include <string_view>

namespace fs = std::filesystem;

namespace aether::lua {
namespace {

constexpr const char* kModule = "Lua";
constexpr std::size_t kDepotKeyHexChars = 64;

lua_State* s_lua = nullptr;
std::mutex s_lua_mutex;

// The app ID derived from the currently parsing file's numeric stem.
std::uint32_t s_current_file_app = 0;

// ---- Input validation helpers (same as AetherCore) -------------------------

std::uint32_t check_uint32(lua_State* L, int idx, const char* where) {
    if (!lua_isinteger(L, idx)) {
        luaL_error(L, "%s: arg #%d must be an integer", where, idx);
    }
    lua_Integer v = lua_tointeger(L, idx);
    if (v < 0 || v > static_cast<lua_Integer>(UINT32_MAX)) {
        luaL_error(L, "%s: arg #%d out of uint32 range", where, idx);
    }
    return static_cast<std::uint32_t>(v);
}

std::string_view check_string(lua_State* L, int idx, const char* where) {
    if (!lua_isstring(L, idx)) {
        luaL_error(L, "%s: arg #%d must be a string", where, idx);
    }
    std::size_t len = 0;
    const char* p = lua_tolstring(L, idx, &len);
    return {p, len};
}

bool is_valid_hex(std::string_view s) {
    for (char c : s) {
        if (!((c >= '0' && c <= '9') || (c >= 'a' && c <= 'f') || (c >= 'A' && c <= 'F')))
            return false;
    }
    return true;
}

// ---- Lua bindings (same API surface as AetherCore) -------------------------

// addappid(depotId [, _, hexKey])
int l_addappid(lua_State* L) {
    std::uint32_t depot = check_uint32(L, 1, "addappid");
    std::string key;
    if (lua_gettop(L) > 2) {
        auto raw = check_string(L, 3, "addappid");
        if (!raw.empty()) {
            if (raw.size() != kDepotKeyHexChars)
                return luaL_error(L, "addappid: key must be exactly 64 hex characters");
            if (!is_valid_hex(raw))
                return luaL_error(L, "addappid: key must be hex");
            key.assign(raw.data(), raw.size());
        }
    }

    std::unique_lock lock(g_state.lua_mutex);
    g_state.depot_keys[depot] = key;
    if (s_current_file_app > 0) {
        g_state.app_depots[s_current_file_app].push_back(depot);
    }
    return 0;
}

// addtoken(depotId, token)
int l_addtoken(lua_State* L) {
    std::uint32_t depot = check_uint32(L, 1, "addtoken");
    auto token = check_string(L, 2, "addtoken");

    std::unique_lock lock(g_state.lua_mutex);
    g_state.dlc_tokens[depot] = std::string(token);
    return 0;
}

// setManifestid(depotId, gidStr)
int l_set_manifest_id(lua_State* L) {
    std::uint32_t depot = check_uint32(L, 1, "setManifestid");
    auto gid_str = check_string(L, 2, "setManifestid");

    std::uint64_t gid = 0;
    for (char c : gid_str) {
        if (c < '0' || c > '9')
            return luaL_error(L, "setManifestid: gid must be numeric");
        gid = gid * 10 + static_cast<std::uint64_t>(c - '0');
    }

    std::unique_lock lock(g_state.lua_mutex);
    g_state.manifest_overrides[depot] = ManifestOverride{gid, 0};
    return 0;
}

// addappname(appId, name) — informational, stored for display.
int l_addappname(lua_State* L) {
    // Accept and discard: the Linux preload does not need display names
    // but must not error on scripts that call it.
    (void)L;
    return 0;
}

// addsize(depotId, sizeStr) — record download size for a depot.
int l_addsize(lua_State* L) {
    std::uint32_t depot = check_uint32(L, 1, "addsize");
    auto size_str = check_string(L, 2, "addsize");

    std::uint64_t size = 0;
    for (char c : size_str) {
        if (c < '0' || c > '9') break;
        size = size * 10 + static_cast<std::uint64_t>(c - '0');
    }

    std::unique_lock lock(g_state.lua_mutex);
    auto it = g_state.manifest_overrides.find(depot);
    if (it != g_state.manifest_overrides.end()) {
        it->second.size = size;
    }
    return 0;
}

void register_bindings(lua_State* L) {
    lua_register(L, "addappid", l_addappid);
    lua_register(L, "addtoken", l_addtoken);
    lua_register(L, "setManifestid", l_set_manifest_id);
    lua_register(L, "addappname", l_addappname);
    lua_register(L, "addsize", l_addsize);
}

void auto_register_from_filename(const fs::path& file) {
    const std::string stem = file.stem().string();
    if (stem.empty()) return;
    for (char c : stem) {
        if (c < '0' || c > '9') return;
    }
    try {
        unsigned long val = std::stoul(stem);
        if (val > 0 && val <= UINT32_MAX) {
            auto app_id = static_cast<std::uint32_t>(val);
            s_current_file_app = app_id;
            std::unique_lock lock(g_state.lua_mutex);
            g_state.lua_app_ids.insert(app_id);
        }
    } catch (...) {}
}

} // namespace

void init() {
    std::lock_guard lock(s_lua_mutex);
    if (s_lua) return;

    s_lua = luaL_newstate();
    if (!s_lua) {
        AP_LOG_ERROR(kModule, "Failed to create Lua state");
        return;
    }

    // Open only safe libraries (no os/io for sandboxing).
    luaL_requiref(s_lua, "_G", luaopen_base, 1);
    luaL_requiref(s_lua, "string", luaopen_string, 1);
    luaL_requiref(s_lua, "table", luaopen_table, 1);
    luaL_requiref(s_lua, "math", luaopen_math, 1);
    lua_pop(s_lua, 4);

    register_bindings(s_lua);

    AP_LOG_INFO(kModule, "Lua engine initialized (Lua %s)", LUA_VERSION);
}

void load_scripts(const std::string& lua_dir) {
    std::lock_guard lock(s_lua_mutex);
    if (!s_lua) return;

    std::string dir = lua_dir;
    if (dir.empty()) {
        // Default: Steam's stplug-in directory (same as Windows).
        dir = config::steam_root_dir() + "/config/stplug-in";
    }

    if (!fs::is_directory(dir)) {
        AP_LOG_INFO(kModule, "Lua directory does not exist: %s", dir.c_str());
        return;
    }

    int count = 0;
    std::error_code ec;
    for (const auto& entry : fs::directory_iterator(dir, ec)) {
        if (!entry.is_regular_file()) continue;
        if (entry.path().extension() != ".lua") continue;

        auto_register_from_filename(entry.path());

        const std::string path = entry.path().string();
        if (luaL_dofile(s_lua, path.c_str()) != LUA_OK) {
            const char* err = lua_tostring(s_lua, -1);
            AP_LOG_WARN(kModule, "Error loading %s: %s", path.c_str(), err ? err : "(unknown)");
            lua_pop(s_lua, 1);
        } else {
            count++;
            AP_LOG_DEBUG(kModule, "Loaded %s", path.c_str());
        }

        s_current_file_app = 0;
    }

    AP_LOG_INFO(kModule, "Loaded %d Lua scripts from %s", count, dir.c_str());
}

void shutdown() {
    std::lock_guard lock(s_lua_mutex);
    if (s_lua) {
        lua_close(s_lua);
        s_lua = nullptr;
    }
}

bool has_app(std::uint32_t app_id) {
    std::shared_lock lock(g_state.lua_mutex);
    return g_state.lua_app_ids.count(app_id) > 0;
}

bool has_depot(std::uint32_t depot_id) {
    std::shared_lock lock(g_state.lua_mutex);
    return g_state.depot_keys.count(depot_id) > 0;
}

std::string depot_key(std::uint32_t depot_id) {
    std::shared_lock lock(g_state.lua_mutex);
    auto it = g_state.depot_keys.find(depot_id);
    if (it != g_state.depot_keys.end()) return it->second;
    return {};
}

std::vector<std::uint32_t> library_app_ids() {
    std::shared_lock lock(g_state.lua_mutex);
    return {g_state.lua_app_ids.begin(), g_state.lua_app_ids.end()};
}

} // namespace aether::lua
