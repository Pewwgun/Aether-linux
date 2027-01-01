# ============================================================================
# AetherPreload — LD_PRELOAD shared library for native Linux Steam client.
#
# Loaded via LD_PRELOAD before the Steam client to intercept and augment
# Steam behavior on Linux/Steam Deck. The Proton/Wine games use the existing
# Windows DLLs via WINEDLLOVERRIDES; this library handles the native client.
#
# Build (standalone):
#   mkdir -p build && cd build && cmake .. && make -j$(nproc)
#
# Build (from top-level AetherDLL on Linux):
#   Included automatically via add_subdirectory when building on Linux.
# ============================================================================
cmake_minimum_required(VERSION 3.20)
project(AetherPreload LANGUAGES C CXX VERSION 1.1.1)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)
set(CMAKE_POSITION_INDEPENDENT_CODE ON)

# ============================================================================
# Dependencies — reuse parent targets when included from AetherDLL root,
# fetch only when building standalone.
# ============================================================================

include(FetchContent)

# toml++ (configuration parsing, same as AetherCore).
if(NOT TARGET tomlplusplus::tomlplusplus)
    FetchContent_Declare(tomlplusplus
        GIT_REPOSITORY https://github.com/marzer/tomlplusplus.git
        GIT_TAG v3.4.0)
    FetchContent_MakeAvailable(tomlplusplus)
endif()

# Lua 5.5 (scripting engine, same as AetherCore).
if(NOT TARGET lua_static)
    FetchContent_Declare(lua
        GIT_REPOSITORY https://github.com/lua/lua.git
        GIT_TAG v5.5.0)
    FetchContent_MakeAvailable(lua)
    if(EXISTS "${lua_SOURCE_DIR}/src/lapi.c")
        set(_lua_src "${lua_SOURCE_DIR}/src")
    else()
        set(_lua_src "${lua_SOURCE_DIR}")
    endif()
    file(GLOB LUA_SOURCES "${_lua_src}/*.c")
    list(FILTER LUA_SOURCES EXCLUDE REGEX "(lua|luac)\\.c$")
    add_library(lua_static STATIC ${LUA_SOURCES})
    target_include_directories(lua_static PUBLIC "${_lua_src}")
endif()

# Protobuf-lite target — already available when building from the parent.
if(TARGET protobuf::libprotobuf-lite)
    set(AP_PROTOBUF_LITE protobuf::libprotobuf-lite)
elseif(TARGET libprotobuf-lite)
    set(AP_PROTOBUF_LITE libprotobuf-lite)
else()
    set(protobuf_BUILD_TESTS OFF CACHE BOOL "" FORCE)
    set(protobuf_BUILD_CONFORMANCE OFF CACHE BOOL "" FORCE)
    set(protobuf_BUILD_EXAMPLES OFF CACHE BOOL "" FORCE)
    set(protobuf_BUILD_LIBUPB OFF CACHE BOOL "" FORCE)
    set(protobuf_WITH_ZLIB OFF CACHE BOOL "" FORCE)
    set(protobuf_BUILD_PROTOC_BINARIES OFF CACHE BOOL "" FORCE)
    set(ABSL_PROPAGATE_CXX_STD ON CACHE BOOL "" FORCE)
    set(ABSL_ENABLE_INSTALL ON CACHE BOOL "" FORCE)
    FetchContent_Declare(protobuf
        GIT_REPOSITORY https://github.com/protocolbuffers/protobuf.git
        GIT_TAG v25.3)
    FetchContent_MakeAvailable(protobuf)
    if(TARGET protobuf::libprotobuf-lite)
        set(AP_PROTOBUF_LITE protobuf::libprotobuf-lite)
    else()
        set(AP_PROTOBUF_LITE libprotobuf-lite)
    endif()
endif()

# Proto generated sources — use pre-generated files from the repository.
set(AP_PROTO_DIR "${CMAKE_CURRENT_SOURCE_DIR}/../proto/generated")
if(NOT EXISTS "${AP_PROTO_DIR}/steam_messages.pb.cc")
    message(WARNING "[AetherPreload] Proto sources not found at ${AP_PROTO_DIR}")
endif()

# Proto object library — reuse parent's aether_proto if available, otherwise
# build our own. Isolates Google-generated code from our -Werror.
if(NOT TARGET ap_proto)
    add_library(ap_proto STATIC "${AP_PROTO_DIR}/steam_messages.pb.cc")
    target_include_directories(ap_proto PUBLIC "${AP_PROTO_DIR}")
    target_link_libraries(ap_proto PUBLIC ${AP_PROTOBUF_LITE})
    target_compile_options(ap_proto PRIVATE -w)
endif()

# ============================================================================
# AetherPreload shared library
# ============================================================================

add_library(aether_preload SHARED
    src/preload_main.cpp
    src/core/config.cpp
    src/core/logger.cpp
    src/core/state.cpp
    src/ipc/unix_socket.cpp
    src/scripting/lua_engine.cpp
    src/hooks/interposition.cpp
    src/hooks/wire_hooks.cpp
)

target_include_directories(aether_preload PRIVATE
    ${CMAKE_CURRENT_SOURCE_DIR}/include
    ${CMAKE_CURRENT_SOURCE_DIR}/src
)

# Keep the lib prefix for standard Linux conventions.
set_target_properties(aether_preload PROPERTIES
    PREFIX "lib"
    OUTPUT_NAME "aether_preload"
    # Version the .so for update detection.
    VERSION ${PROJECT_VERSION}
    SOVERSION 1
)

target_compile_options(aether_preload PRIVATE
    -Wall -Wextra -Wpedantic
    -Wno-unused-parameter
    $<$<CONFIG:Release>:-O2>
)

# Link dependencies. Static linking for portability (LD_PRELOAD libraries
# must be self-contained since they load into an arbitrary process).
# Prefer the parent's aether_proto if available (same .pb.cc, same headers).
if(TARGET aether_proto)
    set(AP_PROTO_TARGET aether_proto)
else()
    set(AP_PROTO_TARGET ap_proto)
endif()

target_link_libraries(aether_preload PRIVATE
    tomlplusplus::tomlplusplus
    lua_static
    ${AP_PROTO_TARGET}
    dl
    pthread
)

# Write a version.txt sidecar for the Rust DLL version reader on Linux.
file(WRITE "${CMAKE_CURRENT_BINARY_DIR}/version.txt" "${PROJECT_VERSION}\n")
install(FILES "${CMAKE_CURRENT_BINARY_DIR}/version.txt"
    DESTINATION lib COMPONENT Runtime)
install(TARGETS aether_preload
    LIBRARY DESTINATION lib COMPONENT Runtime)
