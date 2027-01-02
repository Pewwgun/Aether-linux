'use strict';
// A plain window around the game. The page has no Node access and never opens the network.
const { app, BrowserWindow, Menu, session, shell } = require('electron');
const path = require('path');
const fs = require('fs');

// From a checkout the game sits next to this folder; a packaged build carries a copy.
const game = [path.join(__dirname, 'game', 'index.html'), path.join(__dirname, '..', 'index.html')].find(f => fs.existsSync(f));
let win;
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
  app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    // The session would otherwise fetch a spelling dictionary before the window's own setting counts.
    session.defaultSession.setSpellCheckerEnabled(false); session.defaultSession.setSpellCheckerLanguages([]);
    win = new BrowserWindow({ width: 1360, height: 840, minWidth: 380, minHeight: 480, backgroundColor: '#183858', title: 'Holocene', icon: path.join(path.dirname(game), 'icon.png'), show: false, webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false, backgroundThrottling: false } });
    win.once('ready-to-show', () => { win.maximize(); win.show(); });
    win.webContents.on('before-input-event', (e, k) => { if (k.type === 'keyDown' && k.key === 'F11') win.setFullScreen(!win.isFullScreen()); if (k.type === 'keyDown' && k.key === 'F12' && !app.isPackaged) win.webContents.openDevTools(); });
    win.webContents.setWindowOpenHandler(({ url }) => { if (url.startsWith('https://')) shell.openExternal(url); return { action: 'deny' }; });
    win.webContents.on('will-navigate', e => e.preventDefault());
    // Closing waits for the running world to be written, with a limit so a stuck page cannot block it.
    let closing = false; win.on('close', e => { if (closing) return; e.preventDefault(); closing = true; const end = () => { if (!win.isDestroyed()) win.close(); }; Promise.race([win.webContents.executeJavaScript('W && C.autosave ? saveSlot(true).then(() => 1, () => 0) : 0', true), new Promise(r => setTimeout(r, 4000))]).then(end, end); });
    win.loadFile(game);
  });
  app.on('window-all-closed', () => app.quit());
}
