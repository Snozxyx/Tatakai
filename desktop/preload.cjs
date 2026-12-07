const { contextBridge, ipcRenderer } = require('electron');
const { sharedTexture } = require('electron');
const rtxTargets = new Map();
const rtxCaptureBuffers = new Map();
if (sharedTexture?.setSharedTextureReceiver) sharedTexture.setSharedTextureReceiver(async ({ importedSharedTexture }, metadata) => {
    let frame;
    try {
        const rtxTarget = rtxTargets.get(metadata.session);
        if (!rtxTarget || rtxTarget.generation !== metadata.generation) return;
        const canvas = document.getElementById(rtxTarget.id);
        if (!canvas || canvas.tagName !== 'CANVAS') return;
        const video = canvas.closest('.player-media-stack')?.querySelector('video');
        if (video && (video.seeking || Math.abs(video.currentTime - metadata.timestamp) > 0.1)) { canvas.style.display = 'none'; canvas.width = canvas.height = 1; delete canvas.dataset.rtxPresentedTimestamp; return; }
        frame = importedSharedTexture.getVideoFrame();
        canvas.width = metadata.width; canvas.height = metadata.height;
        const bitmapContext = canvas.getContext('bitmaprenderer');
        if (bitmapContext) {
            const bitmap = await createImageBitmap(frame);
            bitmapContext.transferFromImageBitmap(bitmap);
        } else {
            const context = canvas.getContext('2d');
            if (!context) return;
            context.drawImage(frame, 0, 0);
        }
        canvas.dataset.rtxPresentedTimestamp = String(metadata.timestamp);
        canvas.style.display = '';
    } finally { frame?.close(); importedSharedTexture.release(); }
});

contextBridge.exposeInMainWorld('electron', {
    reservePlayerPiP: key => ipcRenderer.sendSync('player:reserve-pip', key),
    onPlayerVisibility: callback => {
        const handler = (_event, hidden) => callback(hidden);
        ipcRenderer.on('player:visibility', handler);
        return () => ipcRenderer.removeListener('player:visibility', handler);
    },
    rtxVideo: {
        capability: () => sharedTexture?.setSharedTextureReceiver ? ipcRenderer.invoke('rtx-video:capability') : Promise.resolve({ available: false, reason: 'This desktop build cannot receive shared GPU textures.', maxOutputHeight: 1080 }),
        start: (config) => ipcRenderer.invoke('rtx-video:start', config),
        configure: (session, config) => ipcRenderer.invoke('rtx-video:configure', session, config),
        frame: (frame) => ipcRenderer.invoke('rtx-video:frame', frame),
        captureFrame: async (metadata) => {
            const target = rtxTargets.get(metadata.session);
            if (!target || target.generation !== metadata.generation) throw new Error('RTX capture is no longer current.');
            const canvas = document.getElementById(target.id);
            const video = canvas?.closest('.player-media-stack')?.querySelector('video');
            if (!video || video.seeking || video.readyState < 2) throw new Error('The video frame is not ready.');
            let frame;
            try {
                frame = new VideoFrame(video, { timestamp: Math.round(metadata.timestamp * 1e6) });
                const size = frame.allocationSize({ format: 'BGRA' });
                let bytes = rtxCaptureBuffers.get(metadata.session);
                if (!bytes || bytes.byteLength !== size) { bytes = new Uint8Array(size); rtxCaptureBuffers.set(metadata.session, bytes); }
                await frame.copyTo(bytes, { format: 'BGRA' });
                if (rtxTargets.get(metadata.session)?.generation !== metadata.generation) throw new Error('RTX capture is no longer current.');
                return await ipcRenderer.invoke('rtx-video:frame', { ...metadata, width: video.videoWidth, height: video.videoHeight, bytes });
            } finally { frame?.close(); }
        },
        stop: (session) => { rtxCaptureBuffers.delete(session); rtxTargets.delete(session); return ipcRenderer.invoke('rtx-video:stop', session); },
        restartWithGpuPreference: (enabled) => ipcRenderer.invoke('rtx-video:restart-gpu', enabled),
        setTarget: (target) => {
            if (target === null) { rtxTargets.clear(); return; }
            if (typeof target?.session !== 'string' || !Number.isSafeInteger(target.generation)) return;
            if (target.id === null) { rtxTargets.delete(target.session); return; }
            if (typeof target.id === 'string' && /^[a-zA-Z0-9-]{1,100}$/.test(target.id)) rtxTargets.set(target.session, target);
        },
        onStatus: (callback) => {
            const handler = (_event, message) => callback(message);
            ipcRenderer.on('rtx-video:status', handler);
            return () => ipcRenderer.removeListener('rtx-video:status', handler);
        },
    },
    upscaler: {
        status: () => ipcRenderer.invoke('upscaler:status'),
        install: (engine) => ipcRenderer.invoke('upscaler:install', engine),
        enhance: (payload) => ipcRenderer.invoke('upscaler:enhance', payload),
        cancel: (id) => ipcRenderer.invoke('upscaler:cancel', id),
        cancelSetup: () => ipcRenderer.invoke('upscaler:cancel-setup'),
        clearCache: () => ipcRenderer.invoke('upscaler:clear-cache'),
        onProgress: (callback) => {
            const handler = (_event, message) => callback(message);
            ipcRenderer.on('upscaler:event', handler);
            return () => ipcRenderer.removeListener('upscaler:event', handler);
        },
    },
    translate: {
        request: (command, args) => ipcRenderer.invoke('translate:request', { command, args }),
        importPages: (args) => ipcRenderer.invoke('translate:import', args),
        exportPages: (args) => ipcRenderer.invoke('translate:export', args),
        backup: () => ipcRenderer.invoke('translate:backup'),
        restore: () => ipcRenderer.invoke('translate:restore'),
        importFont: (args) => ipcRenderer.invoke('translate:font', args),
        offlineStatus: () => ipcRenderer.invoke('translate:offline-status'),
        setupOffline: (args) => ipcRenderer.invoke('translate:offline-setup', args),
        cancelOfflineSetup: () => ipcRenderer.invoke('translate:offline-cancel'),
        modelStatus: () => ipcRenderer.invoke('translate:model-status'),
        startModel: (args) => ipcRenderer.invoke('translate:model-start', args),
        stopModel: () => ipcRenderer.invoke('translate:model-stop'),
        importChapter: (args) => ipcRenderer.invoke('translate:chapter', args),
        onEvent: (callback) => {
            const handler = (_event, message) => callback(message);
            ipcRenderer.on('translate:event', handler);
            return () => ipcRenderer.removeListener('translate:event', handler);
        },
    },
    compatibilityRequest: (payload) => ipcRenderer.invoke('compatibility:request', payload),
    configureExtension: (url) => ipcRenderer.invoke('extension:configure', url),
    onConfiguredExtension: (callback) => {
        const handler = (_event, url) => callback(url);
        ipcRenderer.on('extension:configured', handler);
        return () => ipcRenderer.removeListener('extension:configured', handler);
    },
    proxyExtensionSource: (payload) => ipcRenderer.invoke('extension:proxy-source', payload),
    fetchExtensionResource: (payload) => ipcRenderer.invoke('extension:fetch-resource', payload),
    // Synchronous platform flag (available in sandboxed preload) so the renderer
    // can branch on macOS at first paint without awaiting an IPC round-trip —
    // used by the title bar to yield to native traffic lights.
    platform: process.platform,
    getPlatform: () => ipcRenderer.invoke('get-platform'),
    persistTheme: (payload) => ipcRenderer.invoke('theme:persist', payload),
    backdrop: {
        getCapabilities: () => ipcRenderer.invoke('backdrop:get-capabilities'),
        getSelection: () => ipcRenderer.invoke('backdrop:get-selection'),
        setSelection: (payload) => ipcRenderer.invoke('backdrop:set-selection', payload),
    },
    branding: {
        getCapabilities: () => ipcRenderer.invoke('branding:get-capabilities'),
        getSelection: () => ipcRenderer.invoke('branding:get-selection'),
        setSelection: (payload) => ipcRenderer.invoke('branding:set-selection', payload),
    },
    getSplashTheme: () => ipcRenderer.invoke('theme:get-splash'),
    updateRPC: (data) => ipcRenderer.send('update-rpc', data),
    clearRPC: () => ipcRenderer.send('clear-rpc'),
    onNavigate: (callback) => {
        const handler = (_event, path) => callback(path);
        ipcRenderer.on('navigate', handler);
        return () => ipcRenderer.removeListener('navigate', handler);
    },
    onMagnetOpen: (callback) => {
        const handler = (_event, magnetUrl) => callback(magnetUrl);
        ipcRenderer.on('torrent:open-magnet', handler);
        return () => ipcRenderer.removeListener('torrent:open-magnet', handler);
    },
    onFileOpen: (callback) => {
        const handler = (_event, filePath) => callback(filePath);
        ipcRenderer.on('torrent:open-file', handler);
        return () => ipcRenderer.removeListener('torrent:open-file', handler);
    },
    startDownload: (payload) => ipcRenderer.invoke('start-download', payload),
    getDownloadRecovery: () => ipcRenderer.invoke('download:recovery'),
    setDownloadAutoResume: (enabled) => ipcRenderer.invoke('download:recovery-config', enabled),
    resumeInterruptedDownloads: () => ipcRenderer.invoke('download:resume-interrupted'),
    cancelDownload: (params) => ipcRenderer.invoke('cancel-download', params),
    deleteAnime: (animePath) => ipcRenderer.invoke('delete-anime', animePath),
    getDownloadsDir: (customPath) => ipcRenderer.invoke('get-downloads-dir', customPath),
    getOfflineLibrary: (customPath) => ipcRenderer.invoke('get-offline-library', customPath),
    scanLocalLibrary: (directoryPath) => ipcRenderer.invoke('scan-local-library', directoryPath),
    syncOfflineLibrary: (customPath) => ipcRenderer.invoke('sync-offline-library', customPath),
    importVideoFiles: () => ipcRenderer.invoke('import-video-files'),
    analyzeImportPaths: (paths) => ipcRenderer.invoke('analyze-import-paths', paths),
    finalizeImport: (payload) => ipcRenderer.invoke('finalize-import', payload),
    selectImportFiles: () => ipcRenderer.invoke('select-import-files'),
    selectImportDirectory: () => ipcRenderer.invoke('select-import-directory'),
    parseReleaseName: (name) => ipcRenderer.invoke('parse-release-name', name),
    openDownloadsFolder: (customPath) => ipcRenderer.invoke('open-downloads-folder', customPath),
    repairAnime: (params) => ipcRenderer.invoke('repair-anime', params),
    selectDirectory: () => ipcRenderer.invoke('select-directory'),
    selectFile: (options) => ipcRenderer.invoke('select-file', options),
    pickExtensionPackage: () => ipcRenderer.invoke('extension:pick-package'),
    openPath: (path) => ipcRenderer.invoke('open-path', path),
    streamLocalFile: (filePath) => ipcRenderer.invoke('media:stream-local-file', filePath),
    debridRequest: (payload) => ipcRenderer.invoke('debrid:request', payload),
    openExternal: (url) => {
        if (/^https?:\/\//i.test(String(url || ''))) {
            return ipcRenderer.invoke('shell:open-external', url);
        }
        return Promise.resolve({ success: false });
    },
    
    // Auto Downloader
    autoDownload: {
        subscribe: (animeId, title, nextEpisode, anilistId) => ipcRenderer.invoke('auto-download:subscribe', animeId, title, nextEpisode, anilistId),
        unsubscribe: (animeId) => ipcRenderer.invoke('auto-download:unsubscribe', animeId),
        simulate: (id, episode) => ipcRenderer.invoke('auto-download:simulate', id, episode),
        setProfile: (id, profile) => ipcRenderer.invoke('auto-download:profile', id, profile),
        checkNow: () => ipcRenderer.invoke('auto-download:check'),
        list: () => ipcRenderer.invoke('auto-download:list')
    },
    
    // Phase 0: generic invoke() removed — all IPC must be explicit named handlers.
    onDownloadProgress: (callback) => ipcRenderer.on('download-progress', (event, data) => callback(data)),
    onDownloadCompleted: (callback) => ipcRenderer.on('download-completed', (event, data) => callback(data)),
    onDownloadError: (callback) => ipcRenderer.on('download-error', (event, data) => callback(data)),
    removeDownloadListeners: () => {
        ipcRenderer.removeAllListeners('download-progress');
        ipcRenderer.removeAllListeners('download-completed');
        ipcRenderer.removeAllListeners('download-error');
    },
    onToggleLogViewer: (callback) => {
        const listener = () => callback();
        ipcRenderer.on('toggle-log-viewer', listener);
        return () => ipcRenderer.removeListener('toggle-log-viewer', listener);
    },

    // ── Manga chapter downloads + offline library ─────────────────────────────
    // Dedicated event channels (manga-download-*) with PER-CHANNEL listener
    // removal — never `removeAllListeners`, so the singleton monitor and any
    // component listeners don't tear each other down.
    manga: {
        enqueueAll: (payload) => ipcRenderer.invoke('manga-download:enqueue-all', payload),
        enqueueChapter: (payload) => ipcRenderer.invoke('manga-download:enqueue-chapter', payload),
        cancel: (params) => ipcRenderer.invoke('manga-download:cancel', params),
        list: () => ipcRenderer.invoke('manga-download:list'),
        getOfflineLibrary: (customRoot) => ipcRenderer.invoke('manga:get-offline-library', customRoot),
        getOfflinePages: (params) => ipcRenderer.invoke('manga:get-offline-pages', params),
        deleteChapter: (params) => ipcRenderer.invoke('manga:delete-chapter', params),
        deleteSeries: (params) => ipcRenderer.invoke('manga:delete-series', params),
        openFolder: (params) => ipcRenderer.invoke('manga:open-folder', params),
        onProgress: (callback) => {
            const h = (_event, data) => callback(data);
            ipcRenderer.on('manga-download-progress', h);
            return () => ipcRenderer.removeListener('manga-download-progress', h);
        },
        onCompleted: (callback) => {
            const h = (_event, data) => callback(data);
            ipcRenderer.on('manga-download-completed', h);
            return () => ipcRenderer.removeListener('manga-download-completed', h);
        },
        onError: (callback) => {
            const h = (_event, data) => callback(data);
            ipcRenderer.on('manga-download-error', h);
            return () => ipcRenderer.removeListener('manga-download-error', h);
        },
    },

    minimize: () => ipcRenderer.send('window-minimize'),
    maximize: () => ipcRenderer.send('window-maximize'),
    close: () => ipcRenderer.send('window-close'),
    isMaximized: () => ipcRenderer.invoke('window:is-maximized'),
    onMaximizeChanged: (callback) => {
        const handler = (_event, isMaximized) => callback(isMaximized);
        ipcRenderer.on('window:maximize-changed', handler);
        return () => ipcRenderer.removeListener('window:maximize-changed', handler);
    },
    setFullscreen: (enabled) => ipcRenderer.invoke('window:set-fullscreen', enabled),
    isFullscreen: () => ipcRenderer.invoke('window:is-fullscreen'),
    onFullscreenChanged: (callback) => {
        const handler = (_event, isFullscreen) => callback(isFullscreen);
        ipcRenderer.on('window:fullscreen-changed', handler);
        return () => ipcRenderer.removeListener('window:fullscreen-changed', handler);
    },
    log: (level, message, data) => ipcRenderer.send('log', { level, message, data }),
    exportLogs: () => ipcRenderer.invoke('export-logs'),
    // Update actions live on the modern update:* channels below
    // (updateCheck / updateDownload / updateInstall). `onUpdaterEvent` is the
    // shared broadcast channel, owned by update-manager.cjs.
    onUpdaterEvent: (callback) => {
        const handler = (_event, data) => callback(data);
        ipcRenderer.on('updater-event', handler);
        return () => ipcRenderer.removeListener('updater-event', handler);
    },
    resetAppData: () => ipcRenderer.invoke('reset-app-data'),
    appRelaunch: () => ipcRenderer.invoke('app-relaunch'),
    setAutoLaunch: (enabled) => ipcRenderer.invoke('set-auto-launch', enabled),
    getAutoLaunch: () => ipcRenderer.invoke('get-auto-launch'),
    getSystemInfo: () => ipcRenderer.invoke('get-system-info'),
    getStorageInfo: (downloadsPath, torrentCachePath) => ipcRenderer.invoke('system:get-storage-info', downloadsPath, torrentCachePath),
    clearStorageCategory: (category, customPath) => ipcRenderer.invoke('system:clear-storage-category', category, customPath),
    setMemoryProfile: (profile) => ipcRenderer.invoke('system:set-memory-profile', profile),
    reclaimMemory: () => ipcRenderer.invoke('system:reclaim-memory'),
    getExtensionApiPort: () => ipcRenderer.invoke('runtime:get-extension-api-port'),
    setExtensionApiPort: (port) => ipcRenderer.invoke('runtime:set-extension-api-port', port),
    openDevTools: () => ipcRenderer.send('open-devtools'),

    // ── Production-readiness IPC bridge (Req 8.1, 8.2, 8.3, 8.4, 8.5) ─────────
    logTail: (lines) => ipcRenderer.invoke('log:tail', lines),
    perfGetHistory: (lastN) => ipcRenderer.invoke('perf:get-history', lastN),
    updateCheck: (channel) => ipcRenderer.invoke('update:check', channel),
    updateDownload: () => ipcRenderer.invoke('update:download'),
    updateInstall: () => ipcRenderer.invoke('update:install'),
    updateRollback: (version) => ipcRenderer.invoke('update:rollback', version),
    updateGetHistory: () => ipcRenderer.invoke('update:get-history'),
    updateGetPolicy: (channel) => ipcRenderer.invoke('update:get-policy', channel),
    onCrashPrevious: (cb) => {
        const h = (_event, d) => cb(d);
        ipcRenderer.on('crash:previous', h);
        return () => ipcRenderer.removeListener('crash:previous', h);
    },

    // Extension discovery — used by manga-extension-runtime.ts and other consumers
    // to detect which extensions are loaded and what capabilities they expose.
    // Requirements: 1.5, 12.3
    listInstalledExtensions: () => ipcRenderer.invoke('electron.listInstalledExtensions'),

    // Home Server — must live on window.electron (settings UI)
    // NOTE: there is deliberately NO generic `invoke(channel, ...)` passthrough
    // here (see docs/security/SECURITY_AUDIT.md, finding DESK-1). Mirroring the
    // whole ipcMain surface into the renderer turns any renderer-side code
    // execution into arbitrary main-process IPC — file reads/writes, downloads,
    // torrent control, home-server admin. Every capability must be a named,
    // reviewable entry in this bridge.
    homeServerGetStatus: () => ipcRenderer.invoke('home-server:get-status'),
    homeServerGetConfig: () => ipcRenderer.invoke('home-server:get-config'),
    homeServerSetConfig: (patch) => ipcRenderer.invoke('home-server:set-config', patch),
    homeServerStart: (overrides) => ipcRenderer.invoke('home-server:start', overrides || {}),
    homeServerStop: () => ipcRenderer.invoke('home-server:stop'),
    homeServerCreateToken: (opts) => ipcRenderer.invoke('home-server:create-token', opts || {}),
    homeServerRevokeToken: (token) => ipcRenderer.invoke('home-server:revoke-token', token),
    homeServerUpsertUser: (user) => ipcRenderer.invoke('home-server:upsert-user', user),
    homeServerListConsent: () => ipcRenderer.invoke('home-server:list-consent'),
    homeServerDecideConsent: (payload) => ipcRenderer.invoke('home-server:decide-consent', payload),
    homeServer: {
        getStatus: () => ipcRenderer.invoke('home-server:get-status'),
        getConfig: () => ipcRenderer.invoke('home-server:get-config'),
        setConfig: (patch) => ipcRenderer.invoke('home-server:set-config', patch),
        start: (overrides) => ipcRenderer.invoke('home-server:start', overrides || {}),
        stop: () => ipcRenderer.invoke('home-server:stop'),
        createToken: (opts) => ipcRenderer.invoke('home-server:create-token', opts || {}),
        revokeToken: (token) => ipcRenderer.invoke('home-server:revoke-token', token),
        upsertUser: (user) => ipcRenderer.invoke('home-server:upsert-user', user),
        listConsent: () => ipcRenderer.invoke('home-server:list-consent'),
        decideConsent: (payload) => ipcRenderer.invoke('home-server:decide-consent', payload),
    },
    onHomeServerStatus: (callback) => {
        const handler = (_event, data) => callback(data);
        ipcRenderer.on('home-server:status', handler);
        return () => ipcRenderer.removeListener('home-server:status', handler);
    },

    // App-level ad / popunder blocker, scoped to the watch page.
    // `setWatchActive` arms the network filter (nothing is filtered elsewhere);
    // `setEmbedActive` additionally tells the main process an untrusted embed is on
    // screen so popups from it are refused instead of being opened in the user's
    // real browser.
    security: {
        getAdBlockStats: () => ipcRenderer.invoke('security:get-adblock-stats'),
        setWatchActive: (active) => ipcRenderer.invoke('security:set-watch-active', active === true),
        setEmbedActive: (active) => ipcRenderer.invoke('security:set-embed-active', active === true),
        setAdBlockEnabled: (enabled) => ipcRenderer.invoke('security:set-adblock-enabled', enabled !== false),
    },
    onSecurityBlocked: (callback) => {
        const handler = (_event, data) => callback(data);
        ipcRenderer.on('security:blocked', handler);
        return () => ipcRenderer.removeListener('security:blocked', handler);
    },
});

// Phase 0+: tatakaiRuntime — typed IPC bridge for the V6 local runtime.
// Stubs filled progressively: Phase 4 (local runtime / WARP), Phase 5 (torrent), Phase 7 (extensions).
contextBridge.exposeInMainWorld('tatakaiRuntime', {
    // Runtime health
    health: () => ipcRenderer.invoke('runtime:health'),

    // Extension-API host base URL + mounted namespaces (generic SSE consumer).
    // Renderer resolves this once and builds `${baseUrl}/api/v3/<namespace>/...`.
    getExtensionApiBase: () => ipcRenderer.invoke('runtime:get-api-base'),
    getExtensionApiPort: () => ipcRenderer.invoke('runtime:get-extension-api-port'),
    setExtensionApiPort: (port) => ipcRenderer.invoke('runtime:set-extension-api-port', port),

    // Watch-party host tunnel (host-hosted streaming over a Cloudflare quick
    // tunnel). Desktop-host only; publishShareSource returns the public share
    // URLs the renderer writes to the room row.
    startShareTunnel: () => ipcRenderer.invoke('share:start-tunnel'),
    stopShareTunnel: () => ipcRenderer.invoke('share:stop-tunnel'),
    getShareStatus: () => ipcRenderer.invoke('share:get-status'),
    publishShareSource: (options) => ipcRenderer.invoke('share:publish-source', options),
    // Publish a local video file (device pick or offline-library episode) to the
    // party — serves it off disk over the same tunnel and returns the public URL.
    publishLocalFile: (options) => ipcRenderer.invoke('share:publish-local-file', options),

    // Source resolution (Phase 4 — local extension scraping)
    resolveEpisodeSources: (options) =>
        ipcRenderer.invoke('runtime:resolve-sources', options),

    // Extension execution (Phase 7 — Extension Hub)
    loadExtension: (extensionId, manifest) =>
        ipcRenderer.invoke('extension:load', { extensionId, manifest }),
    unloadExtension: (extensionId) =>
        ipcRenderer.invoke('extension:unload', extensionId),
    invokeExtension: (extensionId, method, args) =>
        ipcRenderer.invoke('extension:invoke', { extensionId, method, args }),
    setExtensionEnabled: (id, enabled) => ipcRenderer.invoke('extension:set-enabled', id, enabled),
    removeExtension: (id) => ipcRenderer.invoke('extension:remove', id),
    installManifest: (manifest, bundleCode) => ipcRenderer.invoke('extension:install-manifest', manifest, bundleCode),
    sideloadManifest: (manifest, bundleCode) =>
        ipcRenderer.invoke('extension:sideload-manifest', manifest, bundleCode),
    setExtensionKillSwitch: (extensionId, blocked) =>
        ipcRenderer.invoke('extension:set-kill-switch', extensionId, blocked),
    getExtensionAuditLog: (limit) =>
        ipcRenderer.invoke('extension:get-audit-log', limit),
    // .kai format
    // NOTE: ArrayBuffer is NOT transferred by contextBridge — convert to Uint8Array first
    // so Electron serialises it correctly as a Buffer on the main-process side.
    loadKaiExtension: (kaiBuffer, skipSignatureCheck) => {
        const buf = kaiBuffer instanceof ArrayBuffer ? new Uint8Array(kaiBuffer) : kaiBuffer;
        return ipcRenderer.invoke('extension:load-kai', { kaiBuffer: buf, skipSignatureCheck });
    },
    getKaiMeta: (extensionId) =>
        ipcRenderer.invoke('extension:get-kai-meta', extensionId),

    // Extension marketplace (Phase 11 — submission, review, source transparency)
    submitExtension: (kaiBuffer, metadata) => {
        const buf = kaiBuffer instanceof ArrayBuffer ? new Uint8Array(kaiBuffer) : kaiBuffer;
        return ipcRenderer.invoke('extension:submit', { kaiBuffer: buf, metadata });
    },
    getReviewStatus: (submissionId) =>
        ipcRenderer.invoke('extension:review-status', { submissionId }),
    getExtensionSourceCode: (extensionId) =>
        ipcRenderer.invoke('extension:get-source-code', extensionId),
    // Renderer contribution bundle (trust-gated in main; renderer loader imports it).
    getRendererBundle: (extensionId) =>
        ipcRenderer.invoke('runtime:get-renderer-bundle', extensionId),

    // Local cache (Phase 4)
    kittenTts: {
        status: () => ipcRenderer.invoke('kitten-tts:status'),
        download: payload => ipcRenderer.invoke('kitten-tts:download', payload),
        cancelDownload: payload => ipcRenderer.invoke('kitten-tts:cancel-download', payload),
        deleteModel: payload => ipcRenderer.invoke('kitten-tts:delete-model', payload),
        synthesize: payload => ipcRenderer.invoke('kitten-tts:synthesize', payload),
        stop: () => ipcRenderer.invoke('kitten-tts:stop'),
        onProgress: callback => {
            const handler = (_event, progress) => callback(progress);
            ipcRenderer.on('kitten-tts:progress', handler);
            return () => ipcRenderer.removeListener('kitten-tts:progress', handler);
        },
    },
    readLocalCache: (key) => ipcRenderer.invoke('cache:read', key),
    writeLocalCache: (key, value) => ipcRenderer.invoke('cache:write', { key, value }),

    // Network (WARP/DoH)
    getWarpStatus: () => ipcRenderer.invoke('network:get-warp-status'),
    toggleWarp: (enabled) => ipcRenderer.invoke('network:toggle-warp', enabled),
    setWarpMode: (mode) => ipcRenderer.invoke('network:set-warp-mode', mode),
    setWarpRouting: (flags) => ipcRenderer.invoke('network:set-warp-routing', flags),
    getWarpRoutingLog: () => ipcRenderer.invoke('network:get-warp-routing-log'),

    // Torrent (Phase 5 — desktop only)
    startTorrentSession: (infoHash, options) => ipcRenderer.invoke('torrent:start', infoHash, options),
    restoreTorrentSession: (snapshot) => ipcRenderer.invoke('torrent:restore-session', snapshot),
    stopTorrentSession: (sessionId, options) => ipcRenderer.invoke('torrent:stop', sessionId, options),
    disconnectTorrentPeers: (sessionId) => ipcRenderer.invoke('torrent:disconnect-peers', sessionId),
    getTorrentStats: (sessionId) => ipcRenderer.invoke('torrent:stats', sessionId),
    updateTorrentPlayback: (sessionId, currentTime, duration) =>
        ipcRenderer.invoke('torrent:update-playback', sessionId, currentTime, duration),
    preloadNextTorrentEpisode: (sessionId, nextEpisode, budget) => ipcRenderer.invoke('torrent:preload-next', sessionId, nextEpisode, budget),
    cancelTorrentPreload: (sessionId) => ipcRenderer.invoke('torrent:cancel-preload', sessionId),
    preloadTorrentSource: (magnet, episode, budget) => ipcRenderer.invoke('torrent:preload-source', magnet, episode, budget),
    releaseTorrentPreload: (sessionId) => ipcRenderer.invoke('torrent:release-preload', sessionId),
    getTorrentStreamUrl: (sessionId, fileIndex, options) => ipcRenderer.invoke('torrent:stream', sessionId, fileIndex, options),
    clearAllTorrentData: () => ipcRenderer.invoke('torrent:clear-all'),
    restartTorrentService: () => ipcRenderer.invoke('torrent:restart-service'),
    updateTorrentSettings: (settings) => ipcRenderer.invoke('torrent:update-settings', settings),
    importMagnetFile: (filePath) => ipcRenderer.invoke('torrent:import-magnet-file', filePath),
    importTorrentFile: (filePath) => ipcRenderer.invoke('torrent:import-file', filePath),
    resolveMagnetMetadata: (magnetLink) => ipcRenderer.invoke('torrent:resolve-metadata', magnetLink),
    // New torrent channels (Phase 15)
    previewTorrent: (magnet) => ipcRenderer.invoke('torrent:preview', magnet),
    getTorrentPeers: (sessionId) => ipcRenderer.invoke('torrent:peers', sessionId),
    getTorrentFilePath: (sessionId) => ipcRenderer.invoke('torrent:get-file-path', sessionId),
    getTorrentStoragePaths: () => ipcRenderer.invoke('torrent:get-storage-paths'),
    setTorrentStoragePath: (nextPath) => ipcRenderer.invoke('torrent:set-storage-path', nextPath),
    ensureTorrentPrebuffer: (sessionId, fileIndex, options) =>
        ipcRenderer.invoke('torrent:ensure-prebuffer', sessionId, fileIndex, options),
    startTorrentFromFile: (torrentBuffer, options) => {
        // ArrayBuffer is NOT transferred by contextBridge — convert to Uint8Array
        const buf = torrentBuffer instanceof ArrayBuffer ? new Uint8Array(torrentBuffer) : torrentBuffer;
        return ipcRenderer.invoke('torrent:start-file', { torrentBuffer: buf, options });
    },
    onTorrentMetadataReady: (callback) => {
        const handler = (_event, data) => callback(data);
        ipcRenderer.on('torrent:metadata-ready', handler);
        return () => ipcRenderer.removeListener('torrent:metadata-ready', handler);
    },
    reannounceTorrent: (sessionId) => ipcRenderer.invoke('torrent:reannounce', sessionId),
    dumpTorrentDiagnostics: (sessionId) => ipcRenderer.invoke('torrent:dump-diagnostics', sessionId),
    listTorrentSessions: () => ipcRenderer.invoke('torrent:list-sessions'),
    onTorrentBlocked: (callback) => {
        const handler = (_event, data) => callback(data);
        ipcRenderer.on('torrent:blocked', handler);
        return () => ipcRenderer.removeListener('torrent:blocked', handler);
    },
    onTorrentRestartShortcut: (callback) => {
        const handler = (_event, data) => callback(data);
        ipcRenderer.on('torrent:restart-shortcut', handler);
        return () => ipcRenderer.removeListener('torrent:restart-shortcut', handler);
    },

    // External Player
    detectExternalPlayers: () => ipcRenderer.invoke('external-player:detect'),
    launchExternalPlayer: (opts) => ipcRenderer.invoke('external-player:launch', opts),
    getExternalPlayerPref: () => ipcRenderer.invoke('external-player:get-pref'),
    saveExternalPlayerPref: (executablePath) => ipcRenderer.invoke('external-player:save-pref', executablePath),

    // Media Probe
    probeMedia: (url) => ipcRenderer.invoke('media:probe', url),
    setDesktopWallpaper: (image) => ipcRenderer.invoke('wallpaper:set', image),
    extractSubtitle: (url, trackIndex, options) => ipcRenderer.invoke('media:extract-subtitle', url, trackIndex, options),
    extractAudioTrack: (url, trackIndex) => ipcRenderer.invoke('media:extract-audio-track', url, trackIndex),
    readLocalFile: (filePath, originalAss) => ipcRenderer.invoke('media:read-local-file', filePath, originalAss),

    // FlareSolverr — configure and query the external bypass service
    flareSolverrConfig: (config) => ipcRenderer.invoke('runtime:flaresolverr-config', config),
    flareSolverrStatus: () => ipcRenderer.invoke('runtime:flaresolverr-status'),
    flareSolverrSetBypassMode: (mode) => ipcRenderer.invoke('runtime:bypass-mode', mode),

    // Tatakai Home Server (LAN / remote media server)
    homeServerGetStatus: () => ipcRenderer.invoke('home-server:get-status'),
    homeServerGetConfig: () => ipcRenderer.invoke('home-server:get-config'),
    homeServerSetConfig: (patch) => ipcRenderer.invoke('home-server:set-config', patch),
    homeServerStart: (overrides) => ipcRenderer.invoke('home-server:start', overrides || {}),
    homeServerStop: () => ipcRenderer.invoke('home-server:stop'),
    homeServerCreateToken: (opts) => ipcRenderer.invoke('home-server:create-token', opts || {}),
    homeServerRevokeToken: (token) => ipcRenderer.invoke('home-server:revoke-token', token),
    homeServerUpsertUser: (user) => ipcRenderer.invoke('home-server:upsert-user', user),
    homeServerListConsent: () => ipcRenderer.invoke('home-server:list-consent'),
    homeServerDecideConsent: (payload) => ipcRenderer.invoke('home-server:decide-consent', payload),
    homeServer: {
        getStatus: () => ipcRenderer.invoke('home-server:get-status'),
        getConfig: () => ipcRenderer.invoke('home-server:get-config'),
        setConfig: (patch) => ipcRenderer.invoke('home-server:set-config', patch),
        start: (overrides) => ipcRenderer.invoke('home-server:start', overrides || {}),
        stop: () => ipcRenderer.invoke('home-server:stop'),
        createToken: (opts) => ipcRenderer.invoke('home-server:create-token', opts || {}),
        revokeToken: (token) => ipcRenderer.invoke('home-server:revoke-token', token),
        upsertUser: (user) => ipcRenderer.invoke('home-server:upsert-user', user),
        listConsent: () => ipcRenderer.invoke('home-server:list-consent'),
        decideConsent: (payload) => ipcRenderer.invoke('home-server:decide-consent', payload),
    },
    onHomeServerStatus: (callback) => {
        const handler = (_event, data) => callback(data);
        ipcRenderer.on('home-server:status', handler);
        return () => ipcRenderer.removeListener('home-server:status', handler);
    },

    // Events
    onTorrentProgress: (callback) =>
    {
        const handler = (_event, data) => callback(data);
        ipcRenderer.on('torrent:progress', handler);
        return () => ipcRenderer.removeListener('torrent:progress', handler);
    },
    onPlaybackEvent: (callback) => {
        const handler = (_event, data) => callback(data);
        ipcRenderer.on('player:event', handler);
        return () => ipcRenderer.removeListener('player:event', handler);
    },

    // Home Server (also on tatakaiRuntime for settings UI)
    homeServerGetStatus: () => ipcRenderer.invoke('home-server:get-status'),
    homeServerGetConfig: () => ipcRenderer.invoke('home-server:get-config'),
    homeServerSetConfig: (patch) => ipcRenderer.invoke('home-server:set-config', patch),
    homeServerStart: (overrides) => ipcRenderer.invoke('home-server:start', overrides || {}),
    homeServerStop: () => ipcRenderer.invoke('home-server:stop'),
    homeServerCreateToken: (opts) => ipcRenderer.invoke('home-server:create-token', opts || {}),
    homeServerRevokeToken: (token) => ipcRenderer.invoke('home-server:revoke-token', token),
    homeServerUpsertUser: (user) => ipcRenderer.invoke('home-server:upsert-user', user),
    homeServerListConsent: () => ipcRenderer.invoke('home-server:list-consent'),
    homeServerDecideConsent: (payload) => ipcRenderer.invoke('home-server:decide-consent', payload),
    homeServer: {
        getStatus: () => ipcRenderer.invoke('home-server:get-status'),
        getConfig: () => ipcRenderer.invoke('home-server:get-config'),
        setConfig: (patch) => ipcRenderer.invoke('home-server:set-config', patch),
        start: (overrides) => ipcRenderer.invoke('home-server:start', overrides || {}),
        stop: () => ipcRenderer.invoke('home-server:stop'),
        createToken: (opts) => ipcRenderer.invoke('home-server:create-token', opts || {}),
        revokeToken: (token) => ipcRenderer.invoke('home-server:revoke-token', token),
        upsertUser: (user) => ipcRenderer.invoke('home-server:upsert-user', user),
        listConsent: () => ipcRenderer.invoke('home-server:list-consent'),
        decideConsent: (payload) => ipcRenderer.invoke('home-server:decide-consent', payload),
    },

    // Cleanup
    removeTorrentProgressListeners: () => ipcRenderer.removeAllListeners('torrent:progress'),
    removePlaybackEventListeners: () => ipcRenderer.removeAllListeners('player:event'),
});
