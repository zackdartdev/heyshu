const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('shuAPI', {
  // Window & Island overlay controls
  setIgnoreMouseEvents: (ignore) => ipcRenderer.send('island:ignore-mouse', ignore),
  setIslandShape: (rect) => ipcRenderer.send('island:set-shape', rect),
  openStudio: (section) => ipcRenderer.send('window:open-studio', section),
  closeStudio: () => ipcRenderer.send('window:close-studio'),
  minimizeStudio: () => ipcRenderer.send('window:minimize-studio'),
  maximizeStudio: () => ipcRenderer.send('window:maximize-studio'),
  expandIsland: (expanded) => ipcRenderer.send('island:expanded-state', expanded),

  // Store & Settings
  getStore: () => ipcRenderer.invoke('store:get'),
  updateSection: (section, patch) => ipcRenderer.invoke('store:update', { section, patch }),
  setStartup: (enabled) => ipcRenderer.invoke('system:set-startup', enabled),

  // Shu AI Chat
  askShu: (text) => ipcRenderer.invoke('ai:ask', text),
  testAi: (provider, prompt) => ipcRenderer.invoke('ai:test', { provider, prompt }),

  // Integrations
  integrationsStatus: () => ipcRenderer.invoke('integrations:status'),
  integrationsAction: (action, arg) => {
    const allowed = ['folder-add', 'folder-remove', 'mcp-add', 'mcp-remove', 'mcp-toggle', 'mcp-tool', 'google-connect', 'google-disconnect'];
    return allowed.includes(action) ? ipcRenderer.invoke(`integrations:${action}`, arg) : Promise.resolve({ ok: false });
  },

  // Reports
  reportsList: () => ipcRenderer.invoke('reports:list'),
  reportsRead: (id) => ipcRenderer.invoke('reports:read', id),
  reportsCreate: (type) => ipcRenderer.invoke('reports:create', type),
  reportsRemove: (id) => ipcRenderer.invoke('reports:remove', id),
  reportsExport: (payload) => ipcRenderer.invoke('reports:export', payload),

  // Privacy
  privacyExport: () => ipcRenderer.invoke('privacy:export'),
  privacyDeleteAll: () => ipcRenderer.invoke('privacy:delete-all'),

  // Voice (local Whisper / Piper)
  sendPcm: (samples) => ipcRenderer.send('voice:pcm', samples),
  voiceMicError: (message) => ipcRenderer.send('voice:mic-error', message),
  voiceCommand: () => ipcRenderer.invoke('voice:command'),
  voiceSpeak: (text) => ipcRenderer.invoke('voice:speak', text),
  voiceStatus: () => ipcRenderer.invoke('voice:status'),
  voiceDownload: (ids) => ipcRenderer.invoke('voice:download', ids),
  voiceCancelDownload: () => ipcRenderer.invoke('voice:cancel-download'),
  voiceApplySettings: () => ipcRenderer.invoke('voice:apply-settings'),

  // Local brain (Qwen3) and Shu Chat
  openChat: () => ipcRenderer.send('window:open-chat'),
  reactOnIsland: (name) => ipcRenderer.send('island:react', name),
  chatWindow: (action) => ipcRenderer.send('window:chat-control', action),
  brainCatalog: () => ipcRenderer.invoke('brain:catalog'),
  brainDownload: (id) => ipcRenderer.invoke('brain:download', id),
  brainCancelDownload: (id) => ipcRenderer.invoke('brain:cancel-download', id),
  brainDeleteModel: (id) => ipcRenderer.invoke('brain:delete-model', id),
  brainSetActive: (id) => ipcRenderer.invoke('brain:set-active', id),
  chatList: () => ipcRenderer.invoke('chat:list'),
  chatGet: (id) => ipcRenderer.invoke('chat:get', id),
  chatCreate: (opts) => ipcRenderer.invoke('chat:create', opts),
  chatDelete: (id) => ipcRenderer.invoke('chat:delete', id),
  chatSetModel: (chatId, model) => ipcRenderer.invoke('chat:set-model', { chatId, model }),
  chatSend: (payload) => ipcRenderer.invoke('chat:send', payload),
  chatAbort: (requestId) => ipcRenderer.invoke('chat:abort', requestId),

  // Notion
  notionTest: (token) => ipcRenderer.invoke('notion:test', token),
  notionSync: () => ipcRenderer.invoke('notion:sync'),
  notionCreate: (payload) => ipcRenderer.invoke('notion:create', payload),

  // System & PC Tools
  getSystemStats: () => ipcRenderer.invoke('system:stats'),
  runDiagnostic: () => ipcRenderer.invoke('system:diagnostic'),
  cleanTemp: () => ipcRenderer.invoke('system:clean-temp'),
  captureScreenshot: () => ipcRenderer.invoke('system:screenshot'),
  openApp: (target) => ipcRenderer.invoke('system:open-app', target),
  showDesktop: () => ipcRenderer.invoke('system:show-desktop'),
  lockScreen: () => ipcRenderer.invoke('system:lock'),
  openPath: (p) => ipcRenderer.invoke('system:open-path', p),
  pickFiles: () => ipcRenderer.invoke('files:pick'),

  // Media & Volume
  getNowPlaying: () => ipcRenderer.invoke('media:now-playing'),
  mediaKey: (action) => ipcRenderer.invoke('media:key', action),
  getVolume: () => ipcRenderer.invoke('media:get-volume'),
  setVolume: (level) => ipcRenderer.invoke('media:set-volume', level),

  // Clipboard
  copyText: (text) => ipcRenderer.invoke('clipboard:copy', text),

  // Mobile & File Transfers
  getMobileInfo: () => ipcRenderer.invoke('mobile:info'),
  newMobileQr: () => ipcRenderer.invoke('mobile:new-qr'),
  getMobileDevices: () => ipcRenderer.invoke('mobile:devices'),
  revokeMobileDevice: (deviceId) => ipcRenderer.invoke('mobile:revoke', deviceId),
  sendFileToPhone: (filePath) => ipcRenderer.invoke('mobile:send-file', filePath),
  getPathForFile: (file) => {
    try {
      return webUtils.getPathForFile(file);
    } catch {
      return file?.path || '';
    }
  },
  openTransfersFolder: () => ipcRenderer.invoke('mobile:open-folder'),

  // Routines
  runRoutine: (routineId) => ipcRenderer.invoke('routines:run', routineId),

  // Events from Main -> Renderer
  on: (channel, callback) => {
    const allowed = [
      'store-updated',
      'integrations-updated',
      'chat-updated',
      'diagnostic-progress',
      'island-notify',
      'island-toggle',
      'island-voice',
      'island-drop',
      'island-timer',
      'active-window',
      'clipboard-updated',
      'media-updated',
      'system-stats',
      'mobile-clients',
      'mobile-qr-updated',
      'island-reveal',
      'voice-state',
      'island-react',
      'island-look',
      'voice-mic',
      'voice-play',
      'voice-say',
      'voice-progress',
      'studio-section',
      'brain-progress',
      'chat-stream',
    ];
    if (!allowed.includes(channel)) return () => {};
    const listener = (_event, data) => callback(data);
    ipcRenderer.on(channel, listener);
    return () => ipcRenderer.removeListener(channel, listener);
  },
});
