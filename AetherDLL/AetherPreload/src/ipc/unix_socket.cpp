// ---------------------------------------------------------------------------
// IPC server for AetherDesk communication via Unix domain sockets.
//
// Replaces the Windows named pipe used by AetherCore. The socket path follows
// XDG conventions: $XDG_RUNTIME_DIR/aether-desk.sock (or /tmp fallback).
// The message protocol mirrors the same length-prefixed JSON format that
// AetherDesk expects (shared_contracts.md §7).
// ---------------------------------------------------------------------------

#include "aether_preload.h"
#include "core/state.h"

#include <cerrno>
#include <cstring>
#include <filesystem>
#include <string>
#include <thread>

#include <poll.h>
#include <sys/socket.h>
#include <sys/un.h>
#include <unistd.h>

namespace aether::ipc {
namespace {

constexpr const char* kModule = "IPC";

int s_server_fd = -1;
int s_client_fd = -1;
std::thread s_accept_thread;
std::thread s_recv_thread;
std::string s_socket_path;

std::string resolve_socket_path() {
    const char* xdg = std::getenv("XDG_RUNTIME_DIR");
    if (xdg && xdg[0] != '\0')
        return std::string(xdg) + "/aether-desk.sock";
    return "/tmp/aether-desk.sock";
}

// Read a length-prefixed message: 4-byte little-endian length, then payload.
bool read_message(int fd, std::string& out) {
    std::uint32_t len = 0;
    ssize_t n = recv(fd, &len, sizeof(len), MSG_WAITALL);
    if (n != sizeof(len))
        return false;
    if (len > 1024 * 1024) // 1 MiB sanity limit
        return false;
    out.resize(len);
    n = recv(fd, out.data(), len, MSG_WAITALL);
    return n == static_cast<ssize_t>(len);
}

// Write a length-prefixed message.
bool write_message(int fd, const std::string& msg) {
    std::uint32_t len = static_cast<std::uint32_t>(msg.size());
    if (send(fd, &len, sizeof(len), MSG_NOSIGNAL) != sizeof(len))
        return false;
    ssize_t n = send(fd, msg.data(), msg.size(), MSG_NOSIGNAL);
    return n == static_cast<ssize_t>(msg.size());
}

void handle_message(const std::string& msg) {
    // The IPC contract uses JSON messages. For now, log received messages.
    // AetherDesk sends commands like status queries, setting updates, etc.
    AP_LOG_DEBUG(kModule, "Received IPC message (%zu bytes)", msg.size());

    // Respond with a basic status acknowledgment.
    if (s_client_fd >= 0) {
        std::string response = R"({"status":"ok","version":"1.1.1"})";
        write_message(s_client_fd, response);
    }
}

void recv_loop() {
    while (!g_state.shutdown_requested.load()) {
        if (s_client_fd < 0) {
            std::this_thread::sleep_for(std::chrono::milliseconds(100));
            continue;
        }

        struct pollfd pfd{};
        pfd.fd = s_client_fd;
        pfd.events = POLLIN;

        int ret = poll(&pfd, 1, 500); // 500 ms timeout for shutdown check
        if (ret <= 0) continue;

        if (pfd.revents & (POLLERR | POLLHUP)) {
            AP_LOG_INFO(kModule, "AetherDesk disconnected");
            close(s_client_fd);
            s_client_fd = -1;
            continue;
        }

        if (pfd.revents & POLLIN) {
            std::string msg;
            if (read_message(s_client_fd, msg)) {
                handle_message(msg);
            } else {
                AP_LOG_INFO(kModule, "AetherDesk disconnected (read failed)");
                close(s_client_fd);
                s_client_fd = -1;
            }
        }
    }
}

void accept_loop() {
    while (!g_state.shutdown_requested.load()) {
        struct pollfd pfd{};
        pfd.fd = s_server_fd;
        pfd.events = POLLIN;

        int ret = poll(&pfd, 1, 1000);
        if (ret <= 0) continue;

        int client = accept(s_server_fd, nullptr, nullptr);
        if (client < 0) continue;

        // Only one client at a time (AetherDesk).
        if (s_client_fd >= 0) {
            close(s_client_fd);
        }
        s_client_fd = client;
        AP_LOG_INFO(kModule, "AetherDesk connected (fd=%d)", client);
    }
}

} // namespace

void start_server() {
    s_socket_path = resolve_socket_path();

    // Remove stale socket.
    unlink(s_socket_path.c_str());

    s_server_fd = socket(AF_UNIX, SOCK_STREAM, 0);
    if (s_server_fd < 0) {
        AP_LOG_ERROR(kModule, "Cannot create Unix socket: %s", std::strerror(errno));
        return;
    }

    struct sockaddr_un addr{};
    addr.sun_family = AF_UNIX;
    std::strncpy(addr.sun_path, s_socket_path.c_str(), sizeof(addr.sun_path) - 1);

    if (bind(s_server_fd, reinterpret_cast<struct sockaddr*>(&addr), sizeof(addr)) < 0) {
        AP_LOG_ERROR(kModule, "Cannot bind socket %s: %s",
            s_socket_path.c_str(), std::strerror(errno));
        close(s_server_fd);
        s_server_fd = -1;
        return;
    }

    if (listen(s_server_fd, 1) < 0) {
        AP_LOG_ERROR(kModule, "Cannot listen on socket: %s", std::strerror(errno));
        close(s_server_fd);
        s_server_fd = -1;
        return;
    }

    AP_LOG_INFO(kModule, "IPC server listening on %s", s_socket_path.c_str());

    s_accept_thread = std::thread(accept_loop);
    s_accept_thread.detach();

    s_recv_thread = std::thread(recv_loop);
    s_recv_thread.detach();
}

void stop_server() {
    g_state.shutdown_requested.store(true);

    if (s_client_fd >= 0) {
        close(s_client_fd);
        s_client_fd = -1;
    }
    if (s_server_fd >= 0) {
        close(s_server_fd);
        s_server_fd = -1;
    }
    if (!s_socket_path.empty()) {
        unlink(s_socket_path.c_str());
    }

    AP_LOG_INFO(kModule, "IPC server stopped");
}

bool send_message(const std::string& msg) {
    if (s_client_fd < 0)
        return false;
    return write_message(s_client_fd, msg);
}

} // namespace aether::ipc
