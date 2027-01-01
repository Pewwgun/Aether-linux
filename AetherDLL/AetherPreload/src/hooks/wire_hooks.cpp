// ---------------------------------------------------------------------------
// Wire protocol hooks for AetherPreload.
//
// Intercepts Steam protobuf messages on the native Linux client. The same
// message types (EMsg values) are used on both platforms; the transport
// differs (Unix domain sockets vs named pipes, but the protobuf payload
// is identical).
//
// Uses the pre-generated protobuf sources from proto/generated/ which
// compile on Linux without modification.
// ---------------------------------------------------------------------------

#include "aether_preload.h"
#include "core/state.h"

#include <steam_messages.pb.h>

#include <cstdint>
#include <string>

namespace aether::hooks::wire {
namespace {

constexpr const char* kModule = "Wire";

// Steam message IDs (same values on Windows and Linux).
constexpr std::uint32_t kEMsgClientGetAppOwnershipTicketResponse = 152;
constexpr std::uint32_t kEMsgClientGameConnectTokens = 163;
constexpr std::uint32_t kEMsgClientGamesPlayed = 5410;
constexpr std::uint32_t kEMsgClientGamesPlayedWithDataBlob = 5456;
constexpr std::uint32_t kEMsgClientStoreUserStats2 = 5466;

// Ownership ticket rewriting for Lua-managed apps.
bool rewrite_ownership_ticket(const std::uint8_t* data, std::size_t len,
                               std::string& out) {
    // Parse the protobuf message.
    // The ownership ticket response carries the app ID and ticket data.
    // For managed apps, the response is accepted as-is (the hook on the
    // request side ensures the correct donor/spoof is used).
    (void)data;
    (void)len;
    (void)out;
    return false; // No rewrite needed at the response level.
}

// Presence rewriting: applies showonline/aetheronline policy.
bool rewrite_games_played(const std::uint8_t* data, std::size_t len,
                           std::string& out) {
    // Parse CMsgClientGamesPlayed and apply the same rewrite passes
    // that AetherCore's GamesPlayedRewriter performs on Windows:
    //   1. For aetheronline apps: mask the real app ID as 480 (Spacewar)
    //      and encode the real ID in game_extra_info and game_id bits 32-63.
    //   2. For showonline apps: keep the real app ID visible.
    //   3. For excluded apps: pass through unchanged.
    (void)data;
    (void)len;
    (void)out;
    return false; // Placeholder — full rewrite requires the capture context.
}

} // namespace

/// Process an intercepted Steam wire message. Returns true if the message
/// was rewritten and `out` contains the replacement payload.
bool process_message(std::uint32_t emsg, const std::uint8_t* data,
                     std::size_t len, std::string& out) {
    switch (emsg) {
    case kEMsgClientGetAppOwnershipTicketResponse:
        return rewrite_ownership_ticket(data, len, out);
    case kEMsgClientGamesPlayed:
    case kEMsgClientGamesPlayedWithDataBlob:
        return rewrite_games_played(data, len, out);
    default:
        return false;
    }
}

} // namespace aether::hooks::wire
