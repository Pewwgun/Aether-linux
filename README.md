# Aether for Linux / Steam Deck

Linux port of Aether — a toolkit for Steam libraries. Installs Lua scripts and
manifests, manages backups and versions, adds online/presence features, etc.

It is made of two halves:

- **AetherDesk** — the desktop app (Tauri 2 / React / Rust).
- **AetherPreload** — an `LD_PRELOAD` shared library that hooks the native
  Steam client. For Proton/Wine games the existing Windows DLLs are deployed
  via `WINEDLLOVERRIDES`.

## Steam Deck (Gaming Mode)

1. Download the latest release from the
   [Releases](https://github.com/pewwgun/aether-linux/releases) page
2. Extract it and run `install_deck.sh`
3. AetherDesk appears as a Non-Steam Game in Gaming Mode
4. Open AetherDesk → **Aether** tab → install AetherPreload
5. Put your API key in the settings, scroll down and save

No root/sudo needed — everything lives in `~/.local/share/aether/`.
Uninstall with `install_deck.sh --uninstall`.

## Desktop Linux

Same steps, minus the Gaming Mode shortcut. Build from source:

```bash
# AetherDesk
cd AetherDesk && npm ci && npm run build && cd src-tauri && cargo build --release

# AetherPreload
cd AetherDLL && mkdir build && cd build
cmake .. -DAETHER_PROTO_PREGEN=ON -DAETHER_BUILD_TESTS=OFF -DCMAKE_BUILD_TYPE=Release
make -j$(nproc)
```

## Windows

See the upstream repo: https://github.com/michelegoku3/Aether

## Discord

Join Discord for support: https://discord.gg/U84RjMYQn9
