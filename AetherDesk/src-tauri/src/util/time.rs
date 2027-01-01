//! Cross-platform local-time formatting helpers.
//!
//! On Windows the logger and log-export code call `GetLocalTime` directly; on
//! Linux these functions provide equivalent formatting via libc `localtime_r`.

/// `YYYY-MM-DD HH:MM:SS.mmm` in local time.
#[cfg(not(target_os = "windows"))]
pub fn local_datetime_ms() -> String {
    let (tm, millis) = local_tm_now();
    format!(
        "{:04}-{:02}-{:02} {:02}:{:02}:{:02}.{:03}",
        tm.tm_year + 1900,
        tm.tm_mon + 1,
        tm.tm_mday,
        tm.tm_hour,
        tm.tm_min,
        tm.tm_sec,
        millis
    )
}

/// `YYYY-MM-DD HH:MM:SS` in local time, shifted back by `hours`.
#[cfg(not(target_os = "windows"))]
pub fn local_datetime_minus_hours(hours: u64) -> String {
    use std::time::{SystemTime, UNIX_EPOCH};
    let cutoff = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs()
        .saturating_sub(hours * 3600);
    let tm = localtime(cutoff as libc::time_t);
    format!(
        "{:04}-{:02}-{:02} {:02}:{:02}:{:02}",
        tm.tm_year + 1900,
        tm.tm_mon + 1,
        tm.tm_mday,
        tm.tm_hour,
        tm.tm_min,
        tm.tm_sec
    )
}

/// `HH-MM-SS` in local time (for log-bundle filenames).
#[cfg(not(target_os = "windows"))]
pub fn local_time_hms_dashed() -> String {
    let (tm, _) = local_tm_now();
    format!("{:02}-{:02}-{:02}", tm.tm_hour, tm.tm_min, tm.tm_sec)
}

/// Current local time as `libc::tm` plus sub-second milliseconds.
#[cfg(not(target_os = "windows"))]
fn local_tm_now() -> (libc::tm, u32) {
    use std::time::{SystemTime, UNIX_EPOCH};
    let dur = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default();
    let tm = localtime(dur.as_secs() as libc::time_t);
    let millis = dur.subsec_millis();
    (tm, millis)
}

/// Thread-safe `localtime_r` wrapper.
#[cfg(not(target_os = "windows"))]
fn localtime(epoch: libc::time_t) -> libc::tm {
    // SAFETY: `localtime_r` writes into the caller-owned `result` struct and
    // is thread-safe (unlike `localtime`). `epoch` is a plain integer.
    let mut result: libc::tm = unsafe { std::mem::zeroed() };
    unsafe {
        libc::localtime_r(&epoch, &mut result);
    }
    result
}

// Windows builds use the native Win32 `GetLocalTime` API directly in each
// call site; these helpers are unused there.
#[cfg(target_os = "windows")]
pub fn local_datetime_ms() -> String {
    unreachable!("Windows builds use GetLocalTime directly")
}
#[cfg(target_os = "windows")]
pub fn local_datetime_minus_hours(_hours: u64) -> String {
    unreachable!("Windows builds use GetSystemTimeAsFileTime directly")
}
#[cfg(target_os = "windows")]
pub fn local_time_hms_dashed() -> String {
    unreachable!("Windows builds use GetLocalTime directly")
}
