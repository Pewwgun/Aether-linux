// ---------------------------------------------------------------------------
// Configuration loader for AetherPreload.
//
// Reads aethercore.toml from the XDG-compliant Aether data directory and
// parses it into an immutable Settings snapshot. The same TOML schema that
// AetherCore uses on Windows is supported here.
// ---------------------------------------------------------------------------

#include "aether_preload.h"

#include <cstdlib>
#include <cstring>
#include <filesystem>
#include <string>

#include <toml++/toml.hpp>

namespace fs = std::filesystem;

namespace aether::config {
namespace {

// XDG base directory resolution. Steam Deck's Gaming Mode sets XDG_DATA_HOME
// to ~/.local/share (the default), but the user may override it.
std::string resolve_xdg_data_home() {
    const char* xdg = std::getenv("XDG_DATA_HOME");
    if (xdg && xdg[0] != '\0')
        return xdg;
    const char* home = std::getenv("HOME");
    if (home)
        return std::string(home) + "/.local/share";
    return "/tmp/aether";
}

std::string resolve_xdg_runtime_dir() {
    const char* xdg = std::getenv("XDG_RUNTIME_DIR");
    if (xdg && xdg[0] != '\0')
        return xdg;
    return "/tmp";
}

void parse_app_list(const toml::array& arr, std::vector<std::uint32_t>& out) {
    out.clear();
    for (const auto& item : arr) {
        if (auto v = item.value<std::int64_t>(); v && *v > 0) {
            out.push_back(static_cast<std::uint32_t>(*v));
        }
    }
}

} // namespace

std::string aether_data_dir() {
    static std::string dir;
    if (!dir.empty()) return dir;
    dir = resolve_xdg_data_home() + "/aether";
    return dir;
}

std::string aether_config_dir() {
    return aether_data_dir() + "/config";
}

std::string aether_log_dir() {
    return aether_data_dir() + "/logs";
}

std::string steam_root_dir() {
    // Steam Deck standard path. Also check the common Flatpak and native paths.
    static std::string dir;
    if (!dir.empty()) return dir;

    const char* home = std::getenv("HOME");
    if (!home) {
        dir = "/tmp";
        return dir;
    }

    // Ordered by likelihood on Steam Deck.
    const std::string candidates[] = {
        std::string(home) + "/.steam/steam",
        std::string(home) + "/.local/share/Steam",
        std::string(home) + "/.steam/debian-installation",
        std::string(home) + "/snap/steam/common/.local/share/Steam",
    };

    // The STEAM_DIR env var takes precedence if set.
    const char* env_steam = std::getenv("STEAM_DIR");
    if (env_steam && fs::is_directory(env_steam)) {
        dir = env_steam;
        return dir;
    }

    for (const auto& candidate : candidates) {
        if (fs::is_directory(candidate)) {
            dir = candidate;
            return dir;
        }
    }

    dir = std::string(home) + "/.steam/steam";
    return dir;
}

Settings load_settings() {
    Settings settings;

    std::string config_path = aether_config_dir() + "/aethercore.toml";
    // Fall back to the Steam-side copy (the DLL's traditional location).
    if (!fs::exists(config_path)) {
        config_path = steam_root_dir() + "/aethercore/aethercore.toml";
    }

    if (!fs::exists(config_path)) {
        return settings;
    }

    try {
        auto tbl = toml::parse_file(config_path);

        // [presence] section
        if (auto presence = tbl["presence"].as_table()) {
            if (auto mode = (*presence)["default_mode"].value<std::string>())
                settings.default_mode = *mode;
            if (auto arr = (*presence)["showonline_apps"].as_array())
                parse_app_list(*arr, settings.showonline_apps);
            if (auto arr = (*presence)["aetheronline_apps"].as_array())
                parse_app_list(*arr, settings.aetheronline_apps);
            if (auto arr = (*presence)["exclude_apps"].as_array())
                parse_app_list(*arr, settings.exclude_apps);
        }

        // [achievements] section
        if (auto ach = tbl["achievements"].as_table()) {
            if (auto ui = (*ach)["ui_service"].value<bool>())
                settings.ui_service = *ui;
        }

        // [scripts] section — Lua watch directory
        if (auto scripts = tbl["scripts"].as_table()) {
            if (auto dir = (*scripts)["lua_dir"].value<std::string>())
                settings.lua_dir = *dir;
        }

        // Debug flag from env takes precedence.
        settings.debug = (std::getenv("AETHER_DEBUG") != nullptr);

    } catch (const toml::parse_error& err) {
        // Invalid config is kept at defaults; the logger reports it.
        (void)err;
    }

    return settings;
}

} // namespace aether::config
