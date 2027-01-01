#pragma once
// AetherPreload — LD_PRELOAD hooks for the native Linux Steam client.
//
// Loaded via LD_PRELOAD before Steam to intercept library calls. On Steam
// Deck this runs in Gaming Mode alongside the Steam client.

#include <cstdint>
#include <memory>
#include <string>
#include <vector>

namespace aether {

/// One-time initialization called from the .so constructor.
void preload_init();

/// Install function hooks via dlsym interposition.
void install_steam_hooks();

} // namespace aether

// ---------------------------------------------------------------------------
// Forward declarations for subsystem modules.
// ---------------------------------------------------------------------------
namespace aether::config {

struct Settings {
    // Presence policy
    std::string default_mode = "none";
    std::vector<std::uint32_t> showonline_apps;
    std::vector<std::uint32_t> aetheronline_apps;
    std::vector<std::uint32_t> exclude_apps;

    // Achievement service toggle
    bool ui_service = true;

    // Lua watch directories
    std::string lua_dir;

    // Logging
    bool debug = false;
};

/// Load settings from aethercore.toml (XDG-aware).
Settings load_settings();

/// Return the XDG_DATA_HOME/aether base directory.
std::string aether_data_dir();

/// Return the config directory path.
std::string aether_config_dir();

/// Return the log directory path.
std::string aether_log_dir();

/// Return the Steam root directory path.
std::string steam_root_dir();

} // namespace aether::config

namespace aether::log {

enum class Level { Trace, Debug, Info, Warn, Error };

void init(const std::string& log_path, bool debug);
void write(Level level, const char* module, const char* fmt, ...)
    __attribute__((format(printf, 3, 4)));
void shutdown();

} // namespace aether::log

// Convenience macros matching AetherCore's log shape.
#define AP_LOG_TRACE(mod, ...) aether::log::write(aether::log::Level::Trace, mod, __VA_ARGS__)
#define AP_LOG_DEBUG(mod, ...) aether::log::write(aether::log::Level::Debug, mod, __VA_ARGS__)
#define AP_LOG_INFO(mod, ...)  aether::log::write(aether::log::Level::Info,  mod, __VA_ARGS__)
#define AP_LOG_WARN(mod, ...)  aether::log::write(aether::log::Level::Warn,  mod, __VA_ARGS__)
#define AP_LOG_ERROR(mod, ...) aether::log::write(aether::log::Level::Error, mod, __VA_ARGS__)

namespace aether::ipc {

/// Start the Unix domain socket IPC server for AetherDesk communication.
void start_server();
/// Stop the IPC server and clean up the socket.
void stop_server();
/// Send a message to AetherDesk (if connected).
bool send_message(const std::string& msg);

} // namespace aether::ipc

namespace aether::lua {

/// Initialize the Lua scripting engine.
void init();
/// Load all .lua scripts from the configured directory.
void load_scripts(const std::string& lua_dir);
/// Shutdown the Lua engine.
void shutdown();

/// Query whether an app ID is managed by Lua scripts.
bool has_app(std::uint32_t app_id);
/// Query whether a depot ID has an associated key.
bool has_depot(std::uint32_t depot_id);
/// Get the hex-encoded depot key for a depot.
std::string depot_key(std::uint32_t depot_id);
/// Get all managed app IDs.
std::vector<std::uint32_t> library_app_ids();

} // namespace aether::lua

namespace aether::hooks {

/// Initialize dlopen/dlsym interposition.
void init_interposition();
/// Install steamclient.so function hooks via runtime patching.
void install_steamclient_hooks();
/// Install ownership/license hooks.
void install_ownership_hooks();
/// Install achievement hooks.
void install_achievement_hooks();
/// Install presence/persona hooks.
void install_presence_hooks();

} // namespace aether::hooks
