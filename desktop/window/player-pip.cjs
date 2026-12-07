'use strict';

const tickets = new WeakMap();

function registerPlayerPiP(ipcMain, getMainWindow) {
    ipcMain.on('player:reserve-pip', (event, key) => {
        const main = getMainWindow();
        const allowed = Boolean(main && event.sender === main.webContents && event.senderFrame === main.webContents.mainFrame &&
            typeof key === 'string' && /^[a-f0-9-]{36}$/i.test(key));
        event.returnValue = allowed;
        if (allowed) tickets.set(main.webContents, { key, expires: Date.now() + 2500 });
    });
}

function allowPlayerPiP(contents, details) {
    const ticket = tickets.get(contents);
    if (!ticket || Date.now() > ticket.expires || details.url !== 'about:blank' ||
        details.frameName !== 'tatakai-player-pip:' + ticket.key) return null;
    tickets.delete(contents);
    return { action: 'allow', overrideBrowserWindowOptions: {
        alwaysOnTop: true, width: 470, height: 300, minWidth: 280, minHeight: 160,
        autoHideMenuBar: true, fullscreenable: false, maximizable: false,
        webPreferences: { nodeIntegration: false, contextIsolation: true, sandbox: true },
    } };
}

module.exports = { registerPlayerPiP, allowPlayerPiP };
