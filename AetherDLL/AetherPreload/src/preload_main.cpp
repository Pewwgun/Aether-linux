// AetherPreload entry point — loaded via LD_PRELOAD before the Steam client.
//
// The .so constructor runs before Steam's main(), giving Aether the chance to
// install hooks and read configuration before Steam initializes.

#include "aether_preload.h"
#include <cstdio>
#include <cstdlib>
#include <dlfcn.h>

namespace {

/// Read Aether configuration from the standard data directory.
/// On Steam Deck: ~/.local/share/aether/config/
const char* aether_config_dir() {
    static char path[4096] = {};
    if (path[0] != '\0') return path;

    const char* xdg = std::getenv("XDG_DATA_HOME");
    if (xdg && xdg[0] != '\0') {
        std::snprintf(path, sizeof(path), "%s/aether/config", xdg);
    } else {
        const char* home = std::getenv("HOME");
        if (home) {
            std::snprintf(path, sizeof(path), "%s/.local/share/aether/config", home);
        }
    }
    return path;
}

} // namespace

// GCC/Clang .so constructor — runs when the library is loaded via LD_PRELOAD.
__attribute__((constructor))
static void aether_preload_entry() {
    const char* config = aether_config_dir();

    // Silence output unless AETHER_DEBUG is set (avoids noise in Gaming Mode).
    if (std::getenv("AETHER_DEBUG")) {
        std::fprintf(stderr, "[AetherPreload] Loaded. Config dir: %s\n", config);
    }

    aether::preload_init();
    aether::install_steam_hooks();
}
