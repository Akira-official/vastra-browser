// Preload bridge — exposes a safe `vastra` API to the renderer.
const { contextBridge, ipcRenderer } = require('electron');

const invoke = (channel, payload) => ipcRenderer.invoke(channel, payload);

// Small helper so listeners get a stable `off()` and we never leak.
const bindListener = (channel, cb) => {
  const listener = (_e, payload) => cb(payload);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
};

contextBridge.exposeInMainWorld('vastra', {
  app: {
    getPlatform: () => invoke('app:get-platform'),
    getColorScheme: () => invoke('app:get-color-scheme'),
    getInfo: () => invoke('app:get-info'),
    relaunch: () => invoke('app:relaunch'),
    openLogs: () => invoke('app:open-logs'),
    saveScreenshot: () => invoke('app:save-screenshot'),
    saveDiagnostics: (note) => invoke('app:save-diagnostics', { note }),
    reportRendererError: (details) => invoke('app:report-renderer-error', details),
  },
  widgets: {
    fetch: (url) => invoke('widgets:fetch', { url }),
  },
  browserImport: {
    detect: () => invoke('import:detect'),
    run: (payload) => invoke('import:run', payload),
  },
  updates: {
    getState:    () => invoke('updates:get-state'),
    check:       () => invoke('updates:check'),
    download:    () => invoke('updates:download'),
    install:     () => invoke('updates:install'),
    setPrefs:    (prefs) => invoke('updates:set-prefs', prefs),
    ackUpdated:  () => invoke('updates:ack-updated'),
    onState:     (cb) => bindListener('updates:state', cb),
  },
  account: {
    // Privacy-safe: resolves to connection metadata only. Cookie names,
    // values, and Google credentials never cross the context bridge.
    googleStatus: (options = {}) => invoke('account:google-status', { verify: options?.verify === true, force: options?.force === true }),
    openGoogleExternal: (action) => invoke('account:open-google-external', { action }),
    importGoogleOAuthClient: () => invoke('account:google-oauth-import'),
    connectGoogleOAuth: () => invoke('account:google-oauth-connect'),
    disconnectGoogleOAuth: () => invoke('account:google-oauth-disconnect'),
    onGoogleAuthBlocked: (cb) => bindListener('account:google-auth-blocked', cb),
    // Browser-level Google sign-in (Chrome-style): one account for every tab.
    signInWithGoogle: () => invoke('account:google-signin'),
    signOutOfGoogle: () => invoke('account:google-signout'),
  },
  system: {
    taskManager: () => invoke('system:task-manager'),
    endTabProcess: (tabId) => invoke('system:end-tab-process', { tabId }),
  },
  window: {
    minimize: () => invoke('window:minimize'),
    maximize: () => invoke('window:maximize'),
    close: () => invoke('window:close'),
    toggleFullscreen: () => invoke('window:toggleFullscreen'),
    newWindow: (options = {}) => invoke('window:new', { workspaceId: options?.workspaceId }),
    newIncognitoWindow: (options = {}) => invoke('window:new-incognito', { workspaceId: options?.workspaceId }),
    setTitle: (name) => invoke('window:set-title', { name }),
    exit: () => invoke('window:exit'),
    // Pop a tab out into its own new Vastra window (Chrome-style detach).
    detachTab: (payload) => invoke('window:detach-tab', payload),
  },

  downloads: {
    pause:      (id) => invoke('downloads:pause', { id }),
    resume:     (id) => invoke('downloads:resume', { id }),
    cancel:     (id) => invoke('downloads:cancel', { id }),
    openFile:   (p)  => invoke('downloads:openFile', { path: p }),
    openFolder: (p)  => invoke('downloads:openFolder', { path: p }),
    configure:  (cfg) => invoke('downloads:configure', cfg),
    onAdded:    (cb) => bindListener('downloads:added', cb),
    onUpdated:  (cb) => bindListener('downloads:updated', cb),
    onDone:     (cb) => bindListener('downloads:done', cb),
  },

  privacy: {
    apply:       (cfg)   => invoke('privacy:apply', cfg),
    clearData:   (scope) => invoke('privacy:clearData', scope),
    getCounters: ()      => invoke('privacy:getCounters'),
    onCounters:  (cb)    => bindListener('privacy:counters', cb),
  },

  // Launch-time flags (hardware accel / smooth scrolling) — applied on restart.
  flags: {
    set: (flags) => invoke('flags:set', flags),
  },

  agent: {
    configure: (cfg) => invoke('agent:configure', cfg),
    action: (command, args = {}, options = {}) => invoke('agent:action', { command, args, ...options }),
    observe: (options = false) => invoke('agent:observe', typeof options === 'object' ? options : { screenshot: options }),
    getCapabilities: () => invoke('agent:get-capabilities'),
    getApprovals: () => invoke('agent:get-approvals'),
    getControls: () => invoke('agent:controls-get'),
    setPaused: (paused, reason = '') => invoke('agent:controls-pause', { paused, reason }),
    setSitePermission: (origin, scope, decision) => invoke('agent:controls-site', { origin, scope, decision }),
    resetSitePermission: (origin) => invoke('agent:controls-site-reset', { origin }),
    resolveApproval: (id, decision) => invoke('agent:resolve-approval', { id, decision }),
    getAiConfig: () => invoke('agent:ai-get-config'),
    setAiConfig: (cfg) => invoke('agent:ai-set-config', cfg),
    complete: (messages, options = {}) => invoke('agent:ai-complete', { messages, ...options }),
    testAiConnection: (options = {}) => invoke('agent:ai-test', options),
    live: {
      start: (options = {}) => invoke('agent:live-start', options),
      stop: () => invoke('agent:live-stop'),
      sendAudio: (data) => ipcRenderer.send('agent:live-audio', { data }),
      sendText: (text) => invoke('agent:live-text', { text }),
      endAudio: () => invoke('agent:live-audio-end'),
      respondToTool: (responses) => invoke('agent:live-tool-response', { responses }),
      onEvent: (cb) => bindListener('agent:live-event', cb),
    },
    onStatus: (cb) => bindListener('agent:status', cb),
    onCommand: (cb) => bindListener('agent:command', cb),
    onApprovalRequested: (cb) => bindListener('agent:approval-requested', cb),
    onApprovalResolved: (cb) => bindListener('agent:approval-resolved', cb),
    onMonitorTriggered: (cb) => bindListener('agent:monitor-triggered', cb),
  },
  helix: {
    getPairing: () => invoke('helix:pairing-get'),
    respondPairing: (requestId, approved) => invoke('helix:pairing-respond', { requestId, approved }),
    disconnect: () => invoke('helix:pairing-disconnect'),
    onPairingRequested: (cb) => bindListener('helix:pairing-requested', cb),
    onPairingStatus: (cb) => bindListener('helix:pairing-status', cb),
    setPagePrefs: (prefs) => invoke('helix:page-prefs', prefs),
    getMcpInfo: () => invoke('helix:mcp-info'),
    onAsk: (cb) => bindListener('helix:ask', cb),
    onStopRequested: (cb) => bindListener('helix:stop-requested', cb),
  },

  // VPN / proxy — REAL Chromium proxy wiring (routes once a server endpoint
  // exists; otherwise stays a direct connection and reports not-connected).
  vpn: {
    apply:  (cfg) => invoke('vpn:apply', cfg),
    status: ()    => invoke('vpn:status'),
  },

  find: {
    start: (id, text)          => invoke('find:start', { id, text }),
    next:  (id, text, forward) => invoke('find:next',  { id, text, forward }),
    stop:  (id)                => invoke('find:stop',  { id }),
    onResult: (cb)             => bindListener('find:result', cb),
  },

  zoom: {
    in:    (id) => invoke('zoom:in',    { id }),
    out:   (id) => invoke('zoom:out',   { id }),
    reset: (id) => invoke('zoom:reset', { id }),
    get:   (id) => invoke('zoom:get',   { id }),
    onLevel: (cb) => bindListener('zoom:level', cb),
  },

  shortcuts: {
    onFired: (cb) => bindListener('shortcut:fired', cb),
  },

  theme: {
    setSource: (source) => invoke('theme:setSource', { source }),
  },

  clipboard: {
    writeText: (text) => invoke('clipboard:writeText', { text }),
    clearText: (expected) => invoke('clipboard:clearText', { expected }),
  },

  vault: {
    list: (type) => invoke('vault:list', { type }),
    upsert: (type, value) => invoke('vault:upsert', { type, value }),
    remove: (type, id) => invoke('vault:remove', { type, id }),
    reveal: (type, id) => invoke('vault:reveal', { type, id }),
    audit: () => invoke('vault:audit'),
    exportPasswords: () => invoke('vault:export-passwords'),
    importPasswords: () => invoke('vault:import-passwords'),
    fill: (tabId, credentialId) => invoke('vault:fill', { tabId, credentialId }),
    onSavePrompt: (cb) => bindListener('vault:save-prompt', cb),
    resolveSavePrompt: (id, decision) => invoke('vault:resolve-save-prompt', { id, decision }),
  },

  prefs: {
    getDownloadsPath:    () => invoke('prefs:getDownloadsPath'),
    pickDownloadsPath:   () => invoke('prefs:pickDownloadsPath'),
    getLaunchAtLogin:    () => invoke('prefs:getLaunchAtLogin'),
    setLaunchAtLogin:    (enabled) => invoke('prefs:setLaunchAtLogin', { enabled }),
  },
  net: {
    fetch: (url, options) => invoke('net:fetch', { url, options }),
  },
  defaultBrowser: {
    status:        () => invoke('default:status'),
    setAsDefault:  () => invoke('default:setAsDefault'),
    openSettings:  () => invoke('default:openSettings'),
    onStatus: (cb) => {
      const listener = (_e, payload) => cb(payload);
      ipcRenderer.on('default:status', listener);
      return () => ipcRenderer.removeListener('default:status', listener);
    },
    // Back-compat aliases — kept so older renderer code still works.
    isDefault:    () => invoke('default:status').then((s) => s.isHttp && s.isHttps),
    setDefault:   () => invoke('default:setAsDefault').then((r) => r.ok && r.mode === 'silent'),
  },
  workspaces: {
    configureProxies: (configs) => invoke('workspaces:configure-proxies', { configs }),
  },
  tabs: {
    create: (id, url, incognito = false, muted = false, workspaceId = 'personal') => invoke('tab:create', { id, url, incognito, muted, workspaceId }),
    activate: (id) => invoke('tab:activate', { id }),
    close: (id, keepAliveMs) => invoke('tab:close', { id, keepAliveMs }),
    cancelKeepAlive: (id) => invoke('tab:cancel-keepalive', { id }),
    loadUrl: (id, url) => invoke('tab:load-url', { id, url }),
    back: (id) => invoke('tab:back', { id }),
    forward: (id) => invoke('tab:forward', { id }),
    reload: (id) => invoke('tab:reload', { id }),
    setMuted: (id, muted) => invoke('tab:set-muted', { id, muted }),
    toggleDevTools: (id) => invoke('tab:toggle-devtools', { id }),
    capture: (id) => invoke('tab:capture', { id }),
    copyVisual: (id) => invoke('tab:copy-visual', { id }),
    print: (id) => invoke('tab:print', { id }),
    edit: (id, action) => invoke('tab:edit', { id, action }),
    savePage: (id) => invoke('tab:save-page', { id }),
    readerMode: (id) => invoke('tab:reader-mode', { id }),
    createShortcut: (id) => invoke('tab:create-shortcut', { id }),
    installApp: (id) => invoke('tab:install-app', { id }),
    setBounds: (bounds) => invoke('tab:set-bounds', bounds),
    setPanes: (panes) => invoke('tab:set-panes', { panes }),
    setSide: (side) => invoke('tab:set-side', { side }),
    fullScreenshot: (id) => invoke('tab:full-screenshot', { id }),
    setDevice: (id, device) => invoke('tab:device', { id, device }),
    toggleRuler: (id) => invoke('tab:ruler', { id }),
    setPinned: (id, pinned) => invoke('tab:set-pinned', { id, pinned }),
    thumbnail: (id) => invoke('tab:thumbnail', { id }),
    pictureInPicture: (id) => invoke('tab:pip', { id }),
    onFocused: (cb) => {
      const listener = (_e, payload) => cb(payload);
      ipcRenderer.on('tab:focused', listener);
      return () => ipcRenderer.removeListener('tab:focused', listener);
    },
    onSplitRequest: (cb) => {
      const listener = (_e, payload) => cb(payload);
      ipcRenderer.on('tab:split-request', listener);
      return () => ipcRenderer.removeListener('tab:split-request', listener);
    },
    onGlanceRequest: (cb) => {
      const listener = (_e, payload) => cb(payload);
      ipcRenderer.on('tab:glance-request', listener);
      return () => ipcRenderer.removeListener('tab:glance-request', listener);
    },
    hide: () => invoke('tab:hide'),
    show: () => invoke('tab:show'),
    onMeta: (cb) => {
      const listener = (_e, payload) => cb(payload);
      ipcRenderer.on('tab:meta', listener);
      return () => ipcRenderer.removeListener('tab:meta', listener);
    },
    onOpenRequest: (cb) => {
      const listener = (_e, payload) => cb(payload);
      ipcRenderer.on('tab:open-request', listener);
      return () => ipcRenderer.removeListener('tab:open-request', listener);
    },
    onKeepAliveExpired: (cb) => {
      const listener = (_e, payload) => cb(payload);
      ipcRenderer.on('tab:keepalive-expired', listener);
      return () => ipcRenderer.removeListener('tab:keepalive-expired', listener);
    },
  },
  ai: {
    send: (payload) => invoke('ai:send', payload),
    pageContent: (id) => invoke('ai:page-content', { id }),
    onPageAction: (cb) => {
      const listener = (_e, payload) => cb(payload);
      ipcRenderer.on('ai:page-action', listener);
      return () => ipcRenderer.removeListener('ai:page-action', listener);
    },
  },
  feeds: {
    fetch: (url) => invoke('feeds:fetch', { url }),
  },
  media: {
    sessions: () => invoke('media:sessions'),
    control: (id, action) => invoke('media:control', { id, action }),
  },
  lens: {
    search: (dataUrl, query) => invoke('lens:search', { dataUrl, query }),
  },
  speech: {
    dictate: (lang) => invoke('speech:dictate', { lang }),
    stop: () => invoke('speech:stop'),
    onReady: (cb) => { const h = () => cb(); ipcRenderer.on('speech:ready', h); return () => ipcRenderer.removeListener('speech:ready', h); },
  },
  files: {
    show: (path) => invoke('files:show', { path }),
  },
  home: {
    gmailUnread: () => invoke('home:gmail-unread'),
    calendarToday: (url) => invoke('home:calendar-today', { url }),
  },
  extensions: {
    list: () => invoke('extensions:list'),
    loadUnpacked: () => invoke('extensions:load-unpacked'),
    installFromStore: (input) => invoke('extensions:install-store', { input }),
    updateAll: () => invoke('extensions:update-all'),
    remove: (id) => invoke('extensions:remove', { id }),
    reload: (id) => invoke('extensions:reload', { id }),
    showFolder: (extensionPath) => invoke('extensions:show-folder', { extensionPath }),
    onChanged: (cb) => bindListener('extensions:changed', cb),
  },
});
