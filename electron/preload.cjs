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
      'studio-section',
    ];
    if (!allowed.includes(channel)) return () => {};
    const listener = (_event, data) => callback(data);
    ipcRenderer.on(channel, listener);
    return () => ipcRenderer.removeListener(channel, listener);
  },
});
