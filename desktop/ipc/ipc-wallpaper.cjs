'use strict';
const { execFile } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
const { promisify } = require('node:util');

const run = promisify(execFile);
const LIMIT = 16 * 1024 * 1024;
const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const WINDOWS_WALLPAPER = String.raw`
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
[ComImport, Guid("B92B56A9-8B55-4E14-9A89-0199BBB6F93B"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
public interface TatakaiDesktopWallpaper {
    void SetWallpaper([MarshalAs(UnmanagedType.LPWStr)] string monitor, [MarshalAs(UnmanagedType.LPWStr)] string path);
}
public static class TatakaiWallpaper {
    public static void Set(string path) {
        var clsid = new Guid("C2CF3110-460E-4FC1-B9D0-8A1C0C9CC4BD");
        var setter = (TatakaiDesktopWallpaper)Activator.CreateInstance(Type.GetTypeFromCLSID(clsid));
        try { setter.SetWallpaper(null, path); }
        finally { Marshal.FinalReleaseComObject(setter); }
    }
}
'@
[TatakaiWallpaper]::Set($env:TATAKAI_SELECTED_WALLPAPER)
`;
const MAC_WALLPAPER = String.raw`
ObjC.import('AppKit');
function run(args) {
    const workspace = $.NSWorkspace.sharedWorkspace;
    const screens = $.NSScreen.screens;
    if (!screens.count) throw new Error('No active displays');
    const url = $.NSURL.fileURLWithPath(args[0]);
    const changed = [];
    try {
        for (let i = 0; i < screens.count; i++) {
            const screen = screens.objectAtIndex(i);
            const options = workspace.desktopImageOptionsForScreen(screen);
            const previous = workspace.desktopImageURLForScreen(screen);
            if (!workspace.setDesktopImageURLForScreenOptionsError(url, screen, options, Ref())) {
                throw new Error('Could not set desktop image');
            }
            changed.push({ screen, options, previous });
        }
    } catch (error) {
        for (const entry of changed) {
            if (entry.previous) workspace.setDesktopImageURLForScreenOptionsError(entry.previous, entry.screen, entry.options, Ref());
        }
        throw error;
    }
}
`;

function validateWallpaperImage(value) {
    if (!(value instanceof Uint8Array) || value.byteLength < 33 || value.byteLength > LIMIT) throw new Error('Invalid wallpaper image.');
    const bytes = Buffer.from(value);
    if (!bytes.subarray(0, 8).equals(PNG_SIGNATURE) || bytes.toString('ascii', 12, 16) !== 'IHDR') {
        throw new Error('Invalid wallpaper image.');
    }
    const width = bytes.readUInt32BE(16);
    const height = bytes.readUInt32BE(20);
    if (!width || !height || width > 4096 || height > 4096) throw new Error('Invalid wallpaper dimensions.');
    return bytes;
}

async function applyWallpaper(file) {
    const options = { timeout: 110_000, windowsHide: true, maxBuffer: 48 * 1024 };
    if (process.platform === 'win32') {
        const executable = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
        await run(executable, ['-NoProfile', '-NonInteractive', '-STA', '-Command', WINDOWS_WALLPAPER], {
            ...options,
            env: { ...process.env, TATAKAI_SELECTED_WALLPAPER: file },
        });
    } else if (process.platform === 'darwin') {
        await run('/usr/bin/osascript', ['-l', 'JavaScript', '-e', MAC_WALLPAPER, file], options);
    } else if (process.platform === 'linux') {
        const script = await fs.readFile(path.join(__dirname, 'wallpaper-portal.py'), 'utf8');
        await run('/usr/bin/python3', ['-I', '-c', script, file], options);
    } else {
        throw new Error('Wallpaper is unavailable on this platform.');
    }
}

module.exports = function registerWallpaperIpc(ipcMain, app, getMainWindow) {
    let applying = false;
    ipcMain.handle('wallpaper:set', async (event, payload) => {
        if (event.sender !== getMainWindow()?.webContents) return { success: false, error: 'Wallpaper is unavailable in this window.' };
        if (applying) return { success: false, error: 'A wallpaper change is already in progress.' };
        applying = true;
        try {
            const image = validateWallpaperImage(payload);
            const directory = path.join(app.getPath('userData'), 'desktop-wallpapers');
            const hash = crypto.createHash('sha256').update(image).digest('hex');
            const filename = path.join(directory, hash + '.png');
            await fs.mkdir(directory, { recursive: true, mode: 0o700 });
            try { await fs.writeFile(filename, image, { flag: 'wx', mode: 0o600 }); }
            catch (error) { if (error.code !== 'EEXIST') throw error; }
            await applyWallpaper(filename);
            return { success: true };
        } catch (error) {
            if (process.platform === 'linux' && error.code === 2) return { success: false, cancelled: true };
            return { success: false, error: 'Desktop wallpaper could not be set. You can download the image instead.' };
        } finally {
            applying = false;
        }
    });
};
module.exports.validateWallpaperImage = validateWallpaperImage;
