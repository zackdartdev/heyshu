const path = require('path');
const fs = require('fs');
const {
  app,
  BrowserWindow,
  ipcMain,
  screen,
  globalShortcut,
  Tray,
  Menu,
  nativeImage,
  clipboard,
  shell,
  dialog,
  utilityProcess,
} = require('electron');

const store = require('./services/store.cjs');
const systemBridge = require('./services/systemBridge.cjs');
const notionBridge = require('./services/notionBridge.cjs');
const aiBrain = require('./services/aiBrain.cjs');
const mobileServer = require('./services/mobileServer.cjs');
const { createEngine } = require('./brain/engine.cjs');
const { createBrainService } = require('./brain/service.cjs');
const { ramGBFromBytes } = require('./brain/catalog.cjs');
const { nextReveal } = require('./services/revealZone.cjs');

let islandWindow = null;
let studioWindow = null;
let chatWindow = null;
let brain = null;
let llmEngine = null;
let tray = null;
let isQuitting = false;
let lastClipboardText = '';
let islandExpanded = false;

const isDev = process.env.SHU_DEV === '1';
const isMac = process.platform === 'darwin';
const DEV_URL = 'http://localhost:5177';

// Single-instance lock: prevent duplicate Dynamic Islands & EADDRINUSE conflicts
const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (islandWindow && !islandWindow.isDestroyed()) {
      islandWindow.show();
      islandWindow.setAlwaysOnTop(true, 'screen-saver', 1);
      islandWindow.focus();
      islandWindow.webContents.send('island-toggle');
    } else if (studioWindow && !studioWindow.isDestroyed()) {
      studioWindow.show();
      studioWindow.focus();
    }
  });
}

// Keep animations smooth when the island is in the background
app.commandLine.appendSwitch('disable-background-timer-throttling');

// Build exact Win32 SetWindowRgn rectangles matching a top-flush Dynamic Island pill
// with curved bottom corners so Windows 11 DWM NEVER draws a ghost titlebar outside the pill
let lastShapeRect = null;

// The island window is transparent (per-pixel alpha), so the notch's curves are anti-aliased.
// Clicks outside the notch pass through to the apps below: the cursor is checked every 50 ms.
// Polling (instead of mouseleave) keeps file drag-and-drop onto the notch working.
// Benchmark on the dev machine: idle ~0.1-0.2% CPU, morphing 1.3% (setShape was 1.7%).
function startHitTesting() {
  let ignoring = true;
  setInterval(() => {
    if (!islandWindow || islandWindow.isDestroyed() || !lastShapeRect) return;
    const p = screen.getCursorScreenPoint();
    const b = islandWindow.getBounds();
    const r = lastShapeRect;
    const ear = r.ears || 0;
    const inside = !r.hidden && p.x >= b.x + r.x - ear && p.x <= b.x + r.x + r.width + ear && p.y >= b.y + r.y && p.y <= b.y + r.y + r.height + 6;
    const shouldIgnore = !inside;
    if (shouldIgnore !== ignoring) {
      ignoring = shouldIgnore;
      islandWindow.setIgnoreMouseEvents(shouldIgnore, { forward: true });
    }
  }, 50);
}

function applyIslandShape(rect) {
  lastShapeRect = rect;
  if (!islandWindow || islandWindow.isDestroyed()) return;
  // Nothing to clip: the window is transparent and the notch is drawn (anti-aliased) by CSS.
  // The rect is only used for hit testing (startHitTesting).
}

function getRendererUrl(routeHash) {
  if (isDev) {
    return `${DEV_URL}/#${routeHash}`;
  }
  const indexPath = path.join(__dirname, '..', 'dist', 'index.html');
  return `file://${indexPath.replace(/\\/g, '/')}#${routeHash}`;
}

function broadcastDesktop(channel, payload) {
  if (islandWindow && !islandWindow.isDestroyed()) {
    islandWindow.webContents.send(channel, payload);
  }
  if (studioWindow && !studioWindow.isDestroyed()) {
    studioWindow.webContents.send(channel, payload);
  }
  if (chatWindow && !chatWindow.isDestroyed()) {
    chatWindow.webContents.send(channel, payload);
  }
}

function createTrayIcon() {
  // Crisp minimalist glowing cyan Shu icon as 16x16 SVG data URL
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">
    <rect x="2" y="5" width="28" height="22" rx="11" fill="#050811" stroke="#38BDF8" stroke-width="2.5"/>
    <circle cx="11.5" cy="16" r="3" fill="#38BDF8"/>
    <circle cx="20.5" cy="16" r="3" fill="#38BDF8"/>
  </svg>`;
  return nativeImage.createFromDataURL(`data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`);
}

function createIslandWindow() {
  const display = screen.getPrimaryDisplay();
  const { width: screenW } = display.bounds;

  // Generous transparent canvas centered at the very top (y=0) so spring morphs & shadows never clip
  const winW = Math.min(920, screenW);
  const winH = 560;
  const x = Math.round((screenW - winW) / 2);

  islandWindow = new BrowserWindow({
    width: winW,
    height: winH,
    x,
    y: 0,
    show: false,
    title: '',
    frame: false,
    thickFrame: false,
    // Transparent on every OS: the notch, its ears and its shadow are drawn anti-aliased by CSS
    transparent: true,
    roundedCorners: false,
    autoHideMenuBar: true,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    skipTaskbar: true,
    hasShadow: false,
    alwaysOnTop: true,
    fullscreenable: false,
    backgroundColor: '#00000000',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  islandWindow.setIgnoreMouseEvents(true, { forward: true });
  islandWindow.setMenu(null);
  islandWindow.removeMenu();

  // Highest Windows Z-order layer so Dynamic Island stays above ALL apps like a native OS feature
  islandWindow.setAlwaysOnTop(true, 'screen-saver', 1);
  islandWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });

  // Immediately clip HWND region to the exact compact pill before showing so DWM never paints a bar
  applyIslandShape({ x: Math.round((winW - 214) / 2), y: 0, width: 214, height: 54, radius: 22, ears: 18 });

  islandWindow.once('ready-to-show', () => {
    if (!islandWindow || islandWindow.isDestroyed()) return;
    islandWindow.showInactive();
    islandWindow.setAlwaysOnTop(true, 'screen-saver', 1);
  });

  islandWindow.loadURL(getRendererUrl('/island'));

  // Re-center if display resolution/DPI changes (e.g. docking a laptop)
  screen.on('display-metrics-changed', () => {
    if (!islandWindow || islandWindow.isDestroyed()) return;
    const d = screen.getPrimaryDisplay();
    const nx = Math.round((d.bounds.width - winW) / 2);
    islandWindow.setBounds({ x: nx, y: 0, width: winW, height: winH });
  });

  // Also ensure Windows never flashes a white non-client frame on focus/blur
  islandWindow.on('show', () => {
    islandWindow.setAlwaysOnTop(true, 'screen-saver', 1);
  });

  islandWindow.on('close', (e) => {
    if (!isQuitting) {
      e.preventDefault();
      islandWindow.hide();
    }
  });
}

function createStudioWindow(initialSection = 'home') {
  if (studioWindow && !studioWindow.isDestroyed()) {
    studioWindow.show();
    studioWindow.focus();
    studioWindow.webContents.send('studio-section', initialSection);
    return;
  }

  studioWindow = new BrowserWindow({
    width: 1120,
    height: 740,
    minWidth: 920,
    minHeight: 620,
    frame: false,
    titleBarStyle: 'hidden',
    backgroundColor: '#000000',
    icon: createTrayIcon(),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  studioWindow.loadURL(getRendererUrl(`/studio?section=${encodeURIComponent(initialSection)}`));
  studioWindow.on('closed', () => {
    studioWindow = null;
  });
}

function createChatWindow() {
  if (chatWindow && !chatWindow.isDestroyed()) {
    chatWindow.show();
    chatWindow.focus();
    return;
  }
  chatWindow = new BrowserWindow({
    width: 980,
    height: 680,
    minWidth: 720,
    minHeight: 520,
    frame: false,
    titleBarStyle: 'hidden',
    backgroundColor: '#000000',
    icon: createTrayIcon(),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });
  chatWindow.loadURL(getRendererUrl('/chat'));
  chatWindow.on('closed', () => {
    chatWindow = null;
  });
}

function startBrain() {
  const totalRamGB = ramGBFromBytes(require('os').totalmem());
  llmEngine = createEngine({
    spawnWorker: () => utilityProcess.fork(path.join(__dirname, 'brain', 'llmWorker.mjs'), [], { serviceName: 'HeyShu LLM' }),
    totalRamGB,
    runTool: (name, args) => brain.runTool(name, args),
  });
  brain = createBrainService({
    store,
    engine: llmEngine,
    modelsDir: path.join(app.getPath('userData'), 'models'),
    broadcast: broadcastDesktop,
    bridge: systemBridge,
    hooks: getAiHooks(),
    userApps: aiBrain.userApps,
    totalRamGB,
    fastPath: (text) => aiBrain.tryLocalCommand(text, store, getAiHooks()),
  });
  brain.registerIpc(ipcMain);
}

/** Normal mode: watch the cursor and tell the island when to appear (see revealZone.cjs). */
function startRevealWatcher() {
  let state = { revealed: false, lastInsideAt: 0 };
  let sent = null;
  setInterval(() => {
    if (!islandWindow || islandWindow.isDestroyed()) return;
    const mode = store.getAll().shu.islandMode || 'overlay';
    if (mode !== 'reveal') {
      if (sent !== true) {
        sent = true;
        islandWindow.webContents.send('island-reveal', true);
      }
      state = { revealed: false, lastInsideAt: 0 };
      return;
    }
    state = nextReveal({
      cursor: screen.getCursorScreenPoint(),
      bounds: islandWindow.getBounds(),
      shape: lastShapeRect && !lastShapeRect.hidden ? lastShapeRect : null,
      revealed: state.revealed || islandExpanded,
      lastInsideAt: islandExpanded ? Date.now() : state.lastInsideAt,
      now: Date.now(),
    });
    if (state.revealed !== sent) {
      sent = state.revealed;
      islandWindow.webContents.send('island-reveal', state.revealed);
    }
  }, 50);
}

function setIslandMode(mode) {
  store.updateSection('shu', { islandMode: mode });
  broadcastDesktop('store-updated', store.getAll());
  createTray();
}

function createTray() {
  if (tray && !tray.isDestroyed()) tray.destroy();
  const mode = store.getAll().shu.islandMode || 'overlay';
  tray = new Tray(createTrayIcon());
  tray.setToolTip('Shu Island');
  const menu = Menu.buildFromTemplate([
    {
      label: 'Mostrar ou esconder a Shu (Ctrl+Alt+Space)',
      click: () => {
        if (islandWindow) {
          islandWindow.show();
          islandWindow.webContents.send('island-toggle');
        }
      },
    },
    {
      label: 'Ilha sempre visível (sobre todos os apps)',
      type: 'radio',
      checked: mode === 'overlay',
      click: () => setIslandMode('overlay'),
    },
    {
      label: 'Ilha aparece ao aproximar o mouse',
      type: 'radio',
      checked: mode === 'reveal',
      click: () => setIslandMode('reveal'),
    },
    { type: 'separator' },
    {
      label: 'Abrir Shu Chat',
      click: () => createChatWindow(),
    },
    {
      label: 'Abrir Shu Studio (Configurações)',
      click: () => createStudioWindow('home'),
    },
    {
      label: 'Conectar Celular (QR Code)',
      click: () => createStudioWindow('mobile'),
    },
    { type: 'separator' },
    {
      label: 'Abrir pasta ShuDrop',
      click: () => shell.openPath(store.getTransfersDir()),
    },
    { type: 'separator' },
    {
      label: 'Sair da Shu Island',
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ]);
  tray.setContextMenu(menu);
  tray.on('double-click', () => createStudioWindow('home'));
}

function startBackgroundPollers() {
  // 1) System telemetry every 3.5s
  setInterval(async () => {
    try {
      const stats = await systemBridge.getSystemStats();
      broadcastDesktop('system-stats', stats);
    } catch {}
  }, 3500);

  // 2) Windows Media (SMTC) + Volume every 2.8s
  setInterval(async () => {
    try {
      const media = await systemBridge.getNowPlaying();
      broadcastDesktop('media-updated', media);
      mobileServer.broadcastAll({ type: 'media-updated', media });
    } catch {}
  }, 2800);

  // 3) Clipboard monitor every 1s
  lastClipboardText = clipboard.readText() || '';
  setInterval(() => {
    try {
      const current = clipboard.readText() || '';
      if (current && current !== lastClipboardText && current.trim().length > 0) {
        lastClipboardText = current;
        const data = store.getAll();
        const entry = {
          id: `clip_${Date.now()}`,
          text: current.slice(0, 2000),
          timestamp: new Date().toISOString(),
        };
        data.clipboardHistory = [entry, ...(data.clipboardHistory || []).filter((c) => c.text !== entry.text)].slice(0, 30);
        store.save();
        broadcastDesktop('clipboard-updated', data.clipboardHistory);
        mobileServer.broadcastAll({ type: 'clipboard-updated', clipboard: data.clipboardHistory.slice(0, 10) });
      }
    } catch {}
  }, 1000);

  // 4) Foreground window monitor for Smart Auto-Hide on fullscreen/maximized apps
  setInterval(async () => {
    try {
      const data = store.getAll();
      if (!data.shu.autoHideFullscreen || islandExpanded) return;
      const winInfo = await systemBridge.getActiveWindowInfo();
      if (winInfo) {
        const display = screen.getPrimaryDisplay();
        const scale = display.scaleFactor || 1;
        const physW = Math.round(display.bounds.width * scale);
        const physH = Math.round(display.bounds.height * scale);
        const isSelf = /electron|shu/i.test(winInfo.process || '');
        const isDesktop = /explorer|searchhost|shellexperiencehost/i.test(winInfo.process || '') && !winInfo.title;
        const isFullscreenApp =
          !isSelf &&
          !isDesktop &&
          winInfo.width >= physW - 20 &&
          winInfo.height >= physH - 20;
        const isMaximizedApp =
          !isSelf &&
          !isDesktop &&
          winInfo.top <= 8 &&
          winInfo.width >= physW - 60 &&
          winInfo.height >= physH - 120;

        broadcastDesktop('active-window', {
          ...winInfo,
          isFullscreenApp,
          isMaximizedApp,
        });
      }
    } catch {}
  }, 2200);
}

function getAiHooks() {
  return {
    localBrain: brain,
    broadcast: (ch, data) => broadcastDesktop(ch, data),
    startTimer: ({ seconds, label }) => {
      broadcastDesktop('island-timer', { seconds, label });
    },
    triggerDiagnostic: () => {
      broadcastDesktop('island-notify', {
        title: 'Verificando seu PC...',
        subtitle: 'Acompanhe o diagnóstico em Meu PC',
        type: 'diagnostic',
      });
      systemBridge.runPcDiagnostic((progress) => {
        broadcastDesktop('diagnostic-progress', progress);
      });
    },
  };
}

function registerIpc() {
  // Click-through is decided by startHitTesting (cursor vs. notch rect); kept for older renderers.
  ipcMain.on('island:ignore-mouse', () => {});

  ipcMain.on('island:set-shape', (_e, rect) => {
    if (rect && typeof rect.width === 'number' && typeof rect.height === 'number') {
      applyIslandShape(rect);
    }
  });

  ipcMain.on('island:expanded-state', (_e, expanded) => {
    islandExpanded = Boolean(expanded);
    if (islandWindow && !islandWindow.isDestroyed()) {
      // Keep topmost z-order fresh when expanding
      islandWindow.setAlwaysOnTop(true, 'screen-saver', 1);
      if (expanded) islandWindow.focus();
    }
  });

  ipcMain.on('window:open-studio', (_e, section) => createStudioWindow(section || 'home'));
  ipcMain.on('window:open-chat', () => createChatWindow());
  ipcMain.on('window:chat-control', (_e, action) => {
    if (!chatWindow || chatWindow.isDestroyed()) return;
    if (action === 'close') chatWindow.close();
    if (action === 'minimize') chatWindow.minimize();
    if (action === 'maximize') (chatWindow.isMaximized() ? chatWindow.unmaximize() : chatWindow.maximize());
  });
  ipcMain.on('window:close-studio', () => studioWindow?.close());
  ipcMain.on('window:minimize-studio', () => studioWindow?.minimize());
  ipcMain.on('window:maximize-studio', () => {
    if (!studioWindow) return;
    if (studioWindow.isMaximized()) studioWindow.unmaximize();
    else studioWindow.maximize();
  });

  // Store
  ipcMain.handle('store:get', () => store.getAll());
  ipcMain.handle('store:update', (_e, { section, patch }) => {
    const updated = store.updateSection(section, patch);
    broadcastDesktop('store-updated', store.getAll());
    if (section === 'shu' && patch && 'islandMode' in patch) createTray();
    mobileServer.broadcastAll({ type: 'store-updated', tasks: store.getAll().tasks, schedule: store.getAll().schedule });
    return updated;
  });

  ipcMain.handle('system:set-startup', (_e, enabled) => {
    try {
      app.setLoginItemSettings({ openAtLogin: Boolean(enabled) });
      store.updateSection('shu', { startWithWindows: Boolean(enabled) });
      broadcastDesktop('store-updated', store.getAll());
      return { ok: true, enabled: Boolean(enabled) };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  // AI
  ipcMain.handle('ai:ask', async (_e, text) => {
    return aiBrain.askShu(text, store, getAiHooks());
  });

  ipcMain.handle('ai:test', async (_e, { prompt }) => {
    return aiBrain.askShu(prompt || 'Oi Shu! Me conte uma curiosidade rápida em 1 frase.', store, getAiHooks());
  });

  // Notion
  ipcMain.handle('notion:test', async (_e, token) => {
    try {
      const info = await notionBridge.testConnection(token);
      store.updateSection('notion', {
        token,
        connected: true,
        workspaceName: info.workspaceName,
        lastSync: new Date().toISOString(),
        cachedPages: info.pages,
      });
      broadcastDesktop('store-updated', store.getAll());
      return info;
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle('notion:sync', async () => {
    try {
      const data = store.getAll();
      const result = await notionBridge.syncNotionData(data.notion);
      if (result.ok) {
        data.notion.connected = true;
        data.notion.workspaceName = result.workspaceName;
        data.notion.lastSync = result.syncedAt;
        data.notion.cachedPages = result.pages;
        if (result.tasks.length) {
          const localOnly = data.tasks.filter((t) => t.source !== 'notion');
          data.tasks = [...result.tasks, ...localOnly];
        }
        store.save();
        broadcastDesktop('store-updated', data);
      }
      return result;
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle('notion:create', async (_e, payload) => {
    try {
      const data = store.getAll();
      const created = await notionBridge.createNotionItem(data.notion, payload);
      data.tasks.unshift(created);
      store.save();
      broadcastDesktop('store-updated', data);
      return { ok: true, item: created };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  // System & PC
  ipcMain.handle('system:stats', () => systemBridge.getSystemStats());
  ipcMain.handle('system:diagnostic', async () => {
    return systemBridge.runPcDiagnostic((progress) => {
      broadcastDesktop('diagnostic-progress', progress);
    });
  });
  ipcMain.handle('system:clean-temp', () => systemBridge.cleanTempFiles());
  ipcMain.handle('system:screenshot', () => systemBridge.captureScreenshot());
  ipcMain.handle('system:open-app', (_e, target) => systemBridge.openAppOrCommand(target));
  ipcMain.handle('system:show-desktop', () => systemBridge.showDesktop());
  ipcMain.handle('system:lock', () => systemBridge.lockScreen());
  ipcMain.handle('system:open-path', (_e, p) => shell.openPath(p));

  ipcMain.handle('files:pick', async () => {
    const res = await dialog.showOpenDialog({
      properties: ['openFile', 'multiSelections'],
      title: 'Selecionar arquivos para enviar ao celular',
    });
    if (res.canceled) return [];
    return res.filePaths.map((fp) => mobileServer.addPcFileForPhone(fp));
  });

  // Media & Volume
  ipcMain.handle('media:now-playing', () => systemBridge.getNowPlaying());
  ipcMain.handle('media:key', (_e, action) => systemBridge.sendMediaKey(action));
  ipcMain.handle('media:get-volume', () => systemBridge.getSystemVolume());
  ipcMain.handle('media:set-volume', (_e, level) => systemBridge.setSystemVolume(level));

  // Clipboard
  ipcMain.handle('clipboard:copy', (_e, text) => {
    lastClipboardText = String(text);
    clipboard.writeText(lastClipboardText);
    return { ok: true };
  });

  // Mobile
  ipcMain.handle('mobile:info', () => mobileServer.getFreshConnectionInfo());
  ipcMain.handle('mobile:new-qr', () => mobileServer.refreshPairing());
  ipcMain.handle('mobile:devices', () => mobileServer.listDevices());
  ipcMain.handle('mobile:revoke', (_e, deviceId) => ({ ok: mobileServer.revokeDevice(String(deviceId)) }));
  ipcMain.handle('mobile:send-file', (_e, filePath) => {
    try {
      const entry = mobileServer.addPcFileForPhone(filePath);
      return { ok: true, entry };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });
  ipcMain.handle('mobile:open-folder', () => shell.openPath(store.getTransfersDir()));

  // Routines
  ipcMain.handle('routines:run', async (_e, routineId) => {
    const data = store.getAll();
    const routine = (data.routines || []).find((r) => r.id === routineId);
    if (!routine) return { ok: false, error: 'Rotina não encontrada' };

    for (const act of routine.actions || []) {
      if (act.type === 'open_url' || act.type === 'open_app') {
        // routines are configured by the user in Studio, so their targets count as taught apps
        systemBridge.openAppOrCommand(act.value, { [act.value]: act.value });
      } else if (act.type === 'start_timer') {
        broadcastDesktop('island-timer', { seconds: (act.value || 25) * 60, label: act.label || routine.name });
      } else if (act.type === 'set_volume') {
        await systemBridge.setSystemVolume(act.value);
      } else if (act.type === 'pc_diagnostic') {
        systemBridge.runPcDiagnostic((progress) => broadcastDesktop('diagnostic-progress', progress));
      }
    }
    broadcastDesktop('island-notify', {
      title: `Rotina "${routine.name}" ativada!`,
      subtitle: routine.description,
      type: 'routine',
    });
    return { ok: true, routine };
  });
}

function registerGlobalShortcuts() {
  globalShortcut.unregisterAll();
  const toggleIsland = () => {
    if (islandWindow && !islandWindow.isDestroyed()) {
      islandWindow.show();
      islandWindow.setAlwaysOnTop(true, 'screen-saver', 1);
      islandWindow.webContents.send('island-toggle');
    }
  };
  const toggleKey = store.getAll().shu?.hotkeyToggle || 'Ctrl+Alt+Space';
  if (!globalShortcut.register(toggleKey, toggleIsland) && toggleKey !== 'Ctrl+Alt+Space') {
    globalShortcut.register('Ctrl+Alt+Space', toggleIsland);
  }
  globalShortcut.register('Alt+V', () => {
    if (islandWindow && !islandWindow.isDestroyed()) {
      islandWindow.show();
      islandWindow.setAlwaysOnTop(true, 'screen-saver', 1);
      islandWindow.webContents.send('island-voice');
    }
  });
  globalShortcut.register('Alt+D', () => {
    if (islandWindow && !islandWindow.isDestroyed()) {
      islandWindow.show();
      islandWindow.setAlwaysOnTop(true, 'screen-saver', 1);
      islandWindow.webContents.send('island-drop');
    }
  });
}

if (gotTheLock) {
app.whenReady().then(async () => {
  store.init();
  registerIpc();
  startBrain();
  // ShuDrop first, so the island's first QR already has the LAN address
  await mobileServer.start(store, {
    getSystemStats: () => systemBridge.getSystemStats(),
    getNowPlaying: () => systemBridge.getNowPlaying(),
    getSystemVolume: () => systemBridge.getSystemVolume(),
    askShu: (text) => aiBrain.askShu(text, store, getAiHooks()),
    broadcastDesktop,
    notifyIsland: (note) => broadcastDesktop('island-notify', note),
    executeRemoteAction: async (type, payload) => {
      if (type === 'media') return systemBridge.sendMediaKey(payload);
      if (type === 'volume') return systemBridge.setSystemVolume(payload);
      if (type === 'open_app') return systemBridge.openAppOrCommand(payload);
      if (type === 'screenshot') return systemBridge.captureScreenshot();
      if (type === 'lock') return systemBridge.lockScreen();
      if (type === 'desktop') return systemBridge.showDesktop();
      if (type === 'diagnostic') {
        return systemBridge.runPcDiagnostic((p) => broadcastDesktop('diagnostic-progress', p));
      }
      if (type === 'add_task') {
        const data = store.getAll();
        const task = {
          id: `t_${Date.now()}`,
          title: payload.title,
          done: false,
          priority: payload.priority || 'medium',
          source: 'mobile',
          due: payload.due || 'Hoje',
          createdAt: new Date().toISOString(),
        };
        data.tasks.unshift(task);
        store.save();
        broadcastDesktop('store-updated', data);
        return task;
      }
      if (type === 'toggle_task') {
        const data = store.getAll();
        data.tasks = data.tasks.map((t) => (t.id === payload.id ? { ...t, done: !t.done } : t));
        store.save();
        broadcastDesktop('store-updated', data);
        return { ok: true };
      }
      if (type === 'start_timer') {
        broadcastDesktop('island-timer', { seconds: (payload.minutes || 15) * 60, label: payload.label || 'Timer Mobile' });
        return { ok: true };
      }
      return { ok: false, error: 'Ação desconhecida' };
    },
  });

  createIslandWindow();
  createTray();
  registerGlobalShortcuts();
  startBackgroundPollers();
  startRevealWatcher();
  startHitTesting();
});
}

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
  llmEngine?.unload();
});

app.on('window-all-closed', () => {
  if (isQuitting) app.quit();
});
