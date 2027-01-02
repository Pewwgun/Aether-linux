// Packs the game with its runtime. Usage: node build.mjs win|linux
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, Platform } from 'electron-builder';
const here = path.dirname(fileURLToPath(import.meta.url)), game = path.join(here, 'game'), win = process.argv[2] !== 'linux';
fs.rmSync(game, { recursive: true, force: true });
for (const f of ['index.html', 'style.css', 'icon.png', 'src', 'fonts']) fs.cpSync(path.join(here, '..', f), path.join(game, f), { recursive: true });
await build({
  targets: (win ? Platform.WINDOWS : Platform.LINUX).createTarget(win ? 'portable' : 'AppImage'), publish: 'never', projectDir: here,
  config: { publish: null, appId: 'app.holocene', productName: 'Holocene', electronLanguages: ['en-US'], compression: 'normal', files: ['main.js', 'package.json', 'game/**'], directories: { output: 'dist' }, icon: path.join(here, '..', 'icon.png'), win: { artifactName: 'Holocene-${version}-windows.exe' }, portable: { requestExecutionLevel: 'user' }, linux: { category: 'Game', artifactName: 'Holocene-${version}-linux.AppImage' } },
});
