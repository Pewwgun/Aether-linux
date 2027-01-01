# ============================================================================
# AetherPreload — LD_PRELOAD shared library for native Linux Steam client.
#
# Loaded via LD_PRELOAD before the Steam client to intercept and augment
# Steam behavior on Linux/Steam Deck. The Proton/Wine games use the existing
# Windows DLLs via WINEDLLOVERRIDES; this library handles the native client.
# ============================================================================
cmake_minimum_required(VERSION 3.20)
project(AetherPreload LANGUAGES C CXX VERSION 1.1.1)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)
set(CMAKE_POSITION_INDEPENDENT_CODE ON)

add_library(aether_preload SHARED
    src/preload_main.cpp
    src/steam_hooks.cpp
)

target_include_directories(aether_preload PRIVATE
    ${CMAKE_CURRENT_SOURCE_DIR}/include
)

# Strip the lib prefix so the output is aether_preload.so, not libaether_preload.so.
set_target_properties(aether_preload PROPERTIES
    PREFIX "lib"
    OUTPUT_NAME "aether_preload"
)

target_compile_options(aether_preload PRIVATE
    -Wall -Wextra -Wpedantic
    $<$<CONFIG:Release>:-O2>
)

target_link_libraries(aether_preload PRIVATE dl)
