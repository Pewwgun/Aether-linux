#pragma once
// AetherPreload — LD_PRELOAD hooks for the native Linux Steam client.
//
// Loaded via LD_PRELOAD before Steam to intercept library calls. On Steam
// Deck this runs in Gaming Mode alongside the Steam client.

#include <cstdint>

namespace aether {

/// One-time initialization called from the .so constructor.
void preload_init();

/// Install function hooks via dlsym interposition.
void install_steam_hooks();

} // namespace aether
