// ---------------------------------------------------------------------------
// Logger for AetherPreload.
//
// Writes to ~/.local/share/aether/logs/aetherdll_main.log in the same format
// AetherCore uses on Windows (shared_contracts.md §10):
//
//   [YYYY-MM-DD HH:MM:SS.mmm] [TID:1234] [INFO ] [Module    ] message
//
// No PID field (same convention as the Windows DLL log). Respects
// AETHER_DEBUG for stderr output; keeps stderr quiet by default for Steam
// Deck Gaming Mode.
// ---------------------------------------------------------------------------

#include "aether_preload.h"

#include <cerrno>
#include <chrono>
#include <cstdarg>
#include <cstdio>
#include <cstring>
#include <ctime>
#include <filesystem>
#include <fstream>
#include <mutex>
#include <string>
#include <sys/syscall.h>
#include <unistd.h>

namespace aether::log {
namespace {

std::ofstream s_file;
std::mutex s_mutex;
Level s_minLevel = Level::Info;
bool s_debug = false;

const char* level_tag(Level level) {
    switch (level) {
    case Level::Trace: return "TRACE";
    case Level::Debug: return "DEBUG";
    case Level::Info:  return "INFO ";
    case Level::Warn:  return "WARN ";
    case Level::Error: return "ERROR";
    default:           return "?????";
    }
}

void format_timestamp(char* buf, std::size_t len) {
    using namespace std::chrono;
    auto now = system_clock::now();
    auto time_t_now = system_clock::to_time_t(now);
    auto ms = duration_cast<milliseconds>(now.time_since_epoch()) % 1000;

    struct tm tm_buf{};
    localtime_r(&time_t_now, &tm_buf);
    std::snprintf(buf, len,
        "%04d-%02d-%02d %02d:%02d:%02d.%03d",
        tm_buf.tm_year + 1900, tm_buf.tm_mon + 1, tm_buf.tm_mday,
        tm_buf.tm_hour, tm_buf.tm_min, tm_buf.tm_sec,
        static_cast<int>(ms.count()));
}

} // namespace

void init(const std::string& log_path, bool debug) {
    std::lock_guard<std::mutex> lock(s_mutex);
    s_debug = debug;
    s_minLevel = debug ? Level::Debug : Level::Info;

    // Ensure the log directory exists.
    std::filesystem::create_directories(
        std::filesystem::path(log_path).parent_path());

    s_file.open(log_path, std::ios::app);
    if (!s_file.is_open() && debug) {
        std::fprintf(stderr, "[AetherPreload] Cannot open log file: %s (%s)\n",
            log_path.c_str(), std::strerror(errno));
    }
}

void write(Level level, const char* module, const char* fmt, ...) {
    if (level < s_minLevel)
        return;

    char timestamp[32];
    format_timestamp(timestamp, sizeof(timestamp));

    pid_t tid = static_cast<pid_t>(syscall(SYS_gettid));

    char body[2048];
    va_list args;
    va_start(args, fmt);
    std::vsnprintf(body, sizeof(body), fmt, args);
    va_end(args);

    // Pad module to 10 chars for alignment (matches AetherCore format).
    char line[2560];
    std::snprintf(line, sizeof(line),
        "[%s] [TID:%-5d] [%s] [%-10s] %s\n",
        timestamp, tid, level_tag(level), module, body);

    {
        std::lock_guard<std::mutex> lock(s_mutex);
        if (s_file.is_open()) {
            s_file << line;
            s_file.flush();
        }
    }

    if (s_debug) {
        std::fputs(line, stderr);
    }
}

void shutdown() {
    std::lock_guard<std::mutex> lock(s_mutex);
    if (s_file.is_open()) {
        s_file.flush();
        s_file.close();
    }
}

} // namespace aether::log
