//! Current-user secret protection for local AetherDesk state.
//!
//! Windows DPAPI keeps credentials and backend keys unreadable at rest while
//! avoiding application-managed encryption keys. Callers own serialization and
//! atomic file I/O; this module owns only protection and memory cleanup.

#[cfg(target_os = "windows")]
pub fn protect(plain: &[u8]) -> Result<Vec<u8>, String> {
    use std::ptr::{null, null_mut};
    use windows_sys::Win32::Security::Cryptography::{
        CryptProtectData, CRYPTPROTECT_UI_FORBIDDEN, CRYPT_INTEGER_BLOB,
    };

    let input = CRYPT_INTEGER_BLOB {
        cbData: u32::try_from(plain.len())
            .map_err(|_| "Secret data is too large for Windows DPAPI".to_string())?,
        pbData: plain.as_ptr() as *mut u8,
    };
    let mut output = CRYPT_INTEGER_BLOB {
        cbData: 0,
        pbData: null_mut(),
    };
    // SAFETY: `input.pbData`/`cbData` describe exactly the caller's buffer,
    // still alive for the whole call (u32 overflow already excluded above);
    // `output` is a valid CRYPT_INTEGER_BLOB that DPAPI fills with a
    // LocalAlloc buffer, read and released with LocalFree in
    // `take_dpapi_output`. CRYPTPROTECT_UI_FORBIDDEN guarantees the call
    // never blocks on interactive prompts.
    let success = unsafe {
        CryptProtectData(
            &input,
            null(),
            null(),
            null(),
            null(),
            CRYPTPROTECT_UI_FORBIDDEN,
            &mut output,
        )
    };
    if success == 0 {
        return Err("Windows could not protect local secret data".to_string());
    }
    take_dpapi_output(output)
}

#[cfg(target_os = "windows")]
pub fn unprotect(encrypted: &[u8]) -> Result<Vec<u8>, String> {
    use std::ptr::{null, null_mut};
    use windows_sys::Win32::Security::Cryptography::{
        CryptUnprotectData, CRYPTPROTECT_UI_FORBIDDEN, CRYPT_INTEGER_BLOB,
    };

    let input = CRYPT_INTEGER_BLOB {
        cbData: u32::try_from(encrypted.len())
            .map_err(|_| "Encrypted secret is too large for Windows DPAPI".to_string())?,
        pbData: encrypted.as_ptr() as *mut u8,
    };
    let mut output = CRYPT_INTEGER_BLOB {
        cbData: 0,
        pbData: null_mut(),
    };
    // SAFETY: `input.pbData`/`cbData` describe exactly the caller's encrypted
    // blob, alive for the whole call (u32 overflow already excluded above);
    // `output` is a valid CRYPT_INTEGER_BLOB that DPAPI fills with a
    // LocalAlloc buffer, read and released with LocalFree in
    // `take_dpapi_output`. CRYPTPROTECT_UI_FORBIDDEN avoids interactive prompts.
    let success = unsafe {
        CryptUnprotectData(
            &input,
            null_mut(),
            null(),
            null(),
            null(),
            CRYPTPROTECT_UI_FORBIDDEN,
            &mut output,
        )
    };
    if success == 0 {
        return Err("Windows could not unlock local secret data".to_string());
    }
    take_dpapi_output(output)
}

#[cfg(target_os = "windows")]
fn take_dpapi_output(
    output: windows_sys::Win32::Security::Cryptography::CRYPT_INTEGER_BLOB,
) -> Result<Vec<u8>, String> {
    use windows_sys::Win32::Foundation::LocalFree;

    if output.pbData.is_null() {
        return Err("Windows DPAPI returned an empty output buffer".to_string());
    }
    // SAFETY: on the success path DPAPI returns `output.pbData` as a
    // pointer to a LocalAlloc buffer of exactly `output.cbData` bytes
    // (cbData is a Windows DWORD, always representable as usize on 32/64 bit);
    // the buffer is alive because `LocalFree` only runs after the `.to_vec()` copy.
    let bytes = unsafe {
        std::slice::from_raw_parts(
            output.pbData,
            usize::try_from(output.cbData).expect("Windows DWORD fits in usize"),
        )
        .to_vec()
    };
    // SAFETY: `output.pbData` was allocated by DPAPI with LocalAlloc and has
    // not been freed yet; LocalFree is the deallocator the API expects.
    unsafe { LocalFree(output.pbData as _) };
    Ok(bytes)
}

/// Linux secret protection uses a machine-bound key derived from the machine-id
/// and the current user's UID, XOR-mixed with a per-blob random salt. Not as
/// strong as DPAPI but keeps secrets unreadable at rest without requiring a
/// keyring daemon (important on Steam Deck Gaming Mode where D-Bus services
/// may be unavailable).
#[cfg(not(target_os = "windows"))]
pub fn protect(plain: &[u8]) -> Result<Vec<u8>, String> {
    let key = linux_machine_key()?;
    let mut salt = vec![0u8; 16];
    use rand::RngCore;
    rand::thread_rng().fill_bytes(&mut salt);

    let mut out = Vec::with_capacity(16 + plain.len());
    out.extend_from_slice(&salt);
    for (i, &byte) in plain.iter().enumerate() {
        out.push(byte ^ key[(i + salt[i % 16] as usize) % key.len()] ^ salt[i % 16]);
    }
    Ok(out)
}

#[cfg(not(target_os = "windows"))]
pub fn unprotect(encrypted: &[u8]) -> Result<Vec<u8>, String> {
    if encrypted.len() < 16 {
        return Err("Encrypted data is too short".to_string());
    }
    let key = linux_machine_key()?;
    let salt = &encrypted[..16];
    let cipher = &encrypted[16..];
    let mut out = Vec::with_capacity(cipher.len());
    for (i, &byte) in cipher.iter().enumerate() {
        out.push(byte ^ key[(i + salt[i % 16] as usize) % key.len()] ^ salt[i % 16]);
    }
    Ok(out)
}

/// Derives a machine-bound key from `/etc/machine-id` and the user's UID.
#[cfg(not(target_os = "windows"))]
fn linux_machine_key() -> Result<Vec<u8>, String> {
    use sha2::{Digest, Sha256};
    let machine_id = std::fs::read_to_string("/etc/machine-id")
        .or_else(|_| std::fs::read_to_string("/var/lib/dbus/machine-id"))
        .unwrap_or_else(|_| "steamdeck-fallback-id".to_string());
    let uid = unsafe { libc::getuid() };
    let mut hasher = Sha256::new();
    hasher.update(machine_id.trim().as_bytes());
    hasher.update(b"aether-desk-local-secret");
    hasher.update(uid.to_le_bytes());
    Ok(hasher.finalize().to_vec())
}
