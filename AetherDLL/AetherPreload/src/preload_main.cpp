// ---------------------------------------------------------------------------
// AetherPreload entry point — loaded via LD_PRELOAD before the Steam client.
//
// The .so constructor runs before Steam's main(), giving Aether the chance to
// install hooks and read configuration before Steam initializes.
//
// On Steam Deck Gaming Mode, stderr is suppressed by default to avoid noise
// in the compositor log. Set AETHER_DEBUG=1 for diagnostic output.
// ---------------------------------------------------------------------------

#include "aether_preload.h"
#include "core/state.h"

#include <cstdio>
#include <cstdlib>
#include <dlfcn.h>

// GCC/Clang .so constructor — runs when the library is loaded via LD_PRELOAD.
__attribute__((constructor))
static void aether_preload_entry() {
    aether::preload_init();
    aether::install_steam_hooks();
}

// .so destructor — clean shutdown.
__attribute__((destructor))
static void aether_preload_exit() {
    aether::g_state.shutdown_requested.store(true);
    aether::ipc::stop_server();
    aether::lua::shutdown();
    aether::log::shutdown();
}

namespace aether {

void preload_init() {
    // Load configuration first (determines paths and debug mode).
    g_state.settings = config::load_settings();

    bool debug = g_state.settings.debug || (std::getenv("AETHER_DEBUG") != nullptr);

    // Initialize logging.
    std::string log_path = config::aether_log_dir() + "/aetherdll_main.log";
    log::init(log_path, debug);

    AP_LOG_INFO("Init", "AetherPreload v1.1.1 starting");
    AP_LOG_INFO("Init", "Data dir: %s", config::aether_data_dir().c_str());
    AP_LOG_INFO("Init", "Steam dir: %s", config::steam_root_dir().c_str());
    AP_LOG_INFO("Init", "Log file: %s", log_path.c_str());

    // Initialize the Lua scripting engine and load scripts.
    lua::init();
    lua::load_scripts(g_state.settings.lua_dir);

    // Start the IPC server for AetherDesk communication.
    ipc::start_server();

    AP_LOG_INFO("Init", "Initialization complete (apps=%zu, depots=%zu)",
        []() -> std::size_t {
            std::shared_lock lock(g_state.lua_mutex);
            return g_state.lua_app_ids.size();
        }(),
        []() -> std::size_t {
            std::shared_lock lock(g_state.lua_mutex);
            return g_state.depot_keys.size();
        }());
}

void install_steam_hooks() {
    // Initialize dlopen/dlsym interposition.
    hooks::init_interposition();

    // Attempt immediate steamclient.so hook installation. If steamclient.so
    // is not yet loaded (common — the preload runs before Steam's main()),
    // the interposed dlopen() will catch it when Steam loads it.
    hooks::install_steamclient_hooks();
}

} // namespace aether
