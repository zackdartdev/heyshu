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
  session,
} = require('electron');

const store = require('./services/store.cjs');
const systemBridge = require('./services/systemBridge.cjs');
const notionBridge = require('./services/notionBridge.cjs');
const aiBrain = require('./services/aiBrain.cjs');
const mobileServer = require('./services/mobileServer.cjs');
const { createEngine } = require('./brain/engine.cjs');
const { createBrainService } = require('./brain/service.cjs');
const { ramGBFromBytes } = require('./brain/catalog.cjs');
const { createIntegrations } = require('./integrations/service.cjs');
const { createMcpHub } = require('./integrations/mcp.cjs');
const { createGoogle } = require('./integrations/google.cjs');
const { createReports } = require('./brain/reports.cjs');
const { buildExport, wipeTargets } = require('./services/dataControl.cjs');
const { nextReveal } = require('./services/revealZone.cjs');
const { createVoiceService } = require('./voice/service.cjs');
const { createVoiceWorkerClient } = require('./voice/workerClient.cjs');
const { createCtrlGesture } = require('./voice/hotkeys.cjs');
const { pasteText } = require('./voice/paste.cjs');
const voiceModels = require('./voice/models.cjs');
const { asrForRam, voiceFor, VOICE_MODELS } = require('./voice/catalog.cjs');

let islandWindow = null;
let studioWindow = null;
let chatWindow = null;
let brain = null;
let llmEngine = null;
let voice = null;
let voiceWorker = null;
let reports = null;
let integrations = null;
let voiceDownload = null; // AbortController of the running voice model download
let tray = null;
let isQuitting = false;
let lastClipboardText = '';
let islandExpanded = false;

const isDev = process.env.SHU_DEV === '1';
// Same value as src/studio/consent.ts: raise both to ask everyone again
const CONSENT_VERSION = '1.2';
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
function buildRoundedBottomRects(x, y, width, height, radius) {
  const w = Math.max(20, Math.round(width));
  const h = Math.max(6, Math.round(height));
  const r = Math.min(Math.max(0, Math.round(radius)), Math.floor(w / 2), h);
  const rects = [];
  if (h - r > 0) {
    rects.push({ x: Math.round(x), y: Math.round(y), width: w, height: h - r });
  }
  for (let i = 0; i < r; i++) {
    const dy = i + 0.5;
    const dx = Math.ceil(r - Math.sqrt(Math.max(0, r * r - dy * dy)));
    const rowW = Math.max(2, w - dx * 2);
    rects.push({
      x: Math.round(x + dx),
      y: Math.round(y + (h - r) + i),
      width: rowW,
      height: 1,
    });
  }
  return rects;
}

/**
 * Rows for the two concave "ears" at the top corners of the notch (the site's .notch-ear):
 * each ear is an `ears`-sized square minus a quarter circle, so the notch melts into the top edge.
 */
function buildEarRects(x, width, ears) {
  const e = Math.max(0, Math.round(ears || 0));
  const rects = [];
  for (let i = 0; i < e; i++) {
    const d = e - (i + 0.5);
    const inside = Math.ceil(Math.sqrt(Math.max(0, e * e - d * d)));
    const w = e - inside;
    if (w <= 0) continue;
    rects.push({ x: Math.round(x - e + inside), y: i, width: w, height: 1 });
    rects.push({ x: Math.round(x + width), y: i, width: w, height: 1 });
  }
  return rects;
}

let lastShapeRect = null;

// macOS has no window shapes: pass clicks through outside the pill by watching the cursor.
// Polling (instead of mouseleave) keeps file drag-and-drop onto the pill working.
function startMacHitTesting() {
  let ignoring = true;
  setInterval(() => {
    if (!islandWindow || islandWindow.isDestroyed() || !lastShapeRect) return;
    const p = screen.getCursorScreenPoint();
    const b = islandWindow.getBounds();
    const r = lastShapeRect;
    const inside = p.x >= b.x + r.x && p.x <= b.x + r.x + r.width && p.y >= b.y + r.y && p.y <= b.y + r.y + r.height + 6;
    const shouldIgnore = !inside && !islandExpanded;
    if (shouldIgnore !== ignoring) {
      ignoring = shouldIgnore;
      islandWindow.setIgnoreMouseEvents(shouldIgnore, { forward: true });
    }
  }, 50);
}

function applyIslandShape(rect) {
  lastShapeRect = rect;
  if (!islandWindow || islandWindow.isDestroyed()) return;
  try {
    if (rect.hidden) {
      // Normal mode, hidden: keep a single black pixel at the very top (an empty list would
      // make the window rectangular again).
      islandWindow.setShape([{ x: Math.round(islandWindow.getBounds().width / 2), y: 0, width: 1, height: 1 }]);
      return;
    }
    const rects = [
      ...buildRoundedBottomRects(rect.x, rect.y, rect.width, rect.height, rect.radius ?? 20),
      ...buildEarRects(rect.x, rect.width, rect.ears),
    ];
    islandWindow.setShape(rects);
  } catch {}
}

function getRendererUrl(routeHash) {
  if (isDev) {
    return `${DEV_URL}/#${routeHash}`;
  }
  const indexPath = path.join(__dirname, '..', 'dist', 'index.html');
  return `file://${indexPath.replace(/\\/g, '/')}#${routeHash}`;
}

/** Windows never receive the integrations' tokens: ShuStudio asks for their status instead. */
const forWindows = ({ integrations: _private, ...data }) => data;

function broadcastDesktop(channel, data) {
  const payload = channel === 'store-updated' && data ? forWindows(data) : data;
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
    // Windows clips the window to the pill with setShape; macOS needs a transparent window instead
    transparent: isMac,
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
    backgroundColor: isMac ? '#00000000' : '#000000',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  if (isMac) islandWindow.setIgnoreMouseEvents(true, { forward: true });
  islandWindow.setMenu(null);
  islandWindow.removeMenu();

  // Highest Windows Z-order layer so Dynamic Island stays above ALL apps like a native OS feature
  islandWindow.setAlwaysOnTop(true, 'screen-saver', 1);
  islandWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  if (!isMac) islandWindow.setIgnoreMouseEvents(false);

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

/** A yes or no the model cannot answer for the user. No answer in a minute means no. */
async function confirmAction({ message, detail, signal }) {
  if (signal?.aborted) return false;
  const focused = [studioWindow, chatWindow].find((w) => w && !w.isDestroyed() && w.isFocused());
  app.focus({ steal: true });
  const options = {
    type: 'question', title: 'Shu', message, detail, buttons: ['Não', 'Permitir'], defaultId: 0, cancelId: 0, noLink: true,
    signal: AbortSignal.any([AbortSignal.timeout(60000), ...(signal ? [signal] : [])]),
  };
  const { response } = await (focused ? dialog.showMessageBox(focused, options) : dialog.showMessageBox(options));
  return response === 1 && !signal?.aborted;
}

/** The Google client of this build, written by CI from repository secrets. Missing in local builds. */
function googleClient() {
  try {
    const { id, secret } = require('./integrations/google-client.json');
    return id ? { id, secret } : null;
  } catch {
    return null;
  }
}

/** Folders, MCP servers and Google (ShuStudio → Integrações). */
function startIntegrations() {
  const saved = () => store.getAll().integrations;
  integrations = createIntegrations({
    store,
    broadcast: broadcastDesktop,
    confirm: confirmAction,
    pickFolder: async () => (await dialog.showOpenDialog(studioWindow, { properties: ['openDirectory'] })).filePaths[0],
    hub: createMcpHub({ servers: () => saved().mcp, onChange: () => integrations.changed() }),
    google: createGoogle({
      client: googleClient(),
      get: () => saved().google,
      set: (google) => { saved().google = google; store.save(); },
      openExternal: (url) => shell.openExternal(url),
    }),
  });
  integrations.registerIpc(ipcMain);
  integrations.start();
}

function startBrain() {
  const totalRamGB = ramGBFromBytes(require('os').totalmem());
  llmEngine = createEngine({
    spawnWorker: () => utilityProcess.fork(path.join(__dirname, 'brain', 'llmWorker.mjs'), [], { serviceName: 'HeyShu LLM' }),
    totalRamGB,
    runTool: (name, args, ctx) => brain.runTool(name, args, ctx),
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
    integrations,
    fastPath: (text) => aiBrain.tryLocalCommand(text, store, getAiHooks()),
  });
  brain.registerIpc(ipcMain);
}

/** Normal mode: watch the cursor and tell the island when to appear (see revealZone.cjs). */
function startRevealWatcher() {
  let state = { revealed: false, lastInsideAt: 0 };
  let sent = null;
  let lastLook = null;
  setInterval(() => {
    if (!islandWindow || islandWindow.isDestroyed()) return;
    const shuCfg = store.getAll().shu;
    // Eyes follow the cursor anywhere on screen (spec §8: global cursor, ~20 Hz while visible)
    const tracking = shuCfg.eyeTrackingEnabled !== false && !islandExpanded && sent !== false;
    if (!tracking && lastLook) {
      lastLook = null;
      islandWindow.webContents.send('island-look', { x: 0, y: 0 }); // eyes back to the centre
    }
    if (tracking) {
      const p = screen.getCursorScreenPoint();
      const b = islandWindow.getBounds();
      const dx = p.x - (b.x + b.width / 2);
      const dy = p.y - (b.y + 27);
      const d = Math.hypot(dx, dy) || 1;
      const pull = Math.min(1, d / 420);
      const look = { x: +((dx / d) * pull).toFixed(2), y: +((dy / d) * pull).toFixed(2) };
      if (!lastLook || Math.abs(look.x - lastLook.x) > 0.03 || Math.abs(look.y - lastLook.y) > 0.03) {
        lastLook = look;
        islandWindow.webContents.send('island-look', look);
      }
    }
    const mode = shuCfg.islandMode || 'overlay';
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

/** Chromium opens the microphone by default: only with the user's consent, and never the camera. */
function guardMicrophone() {
  const allowed = (permission, types = []) => permission !== 'media' || (!!store.getAll().consent?.mic && !types.includes('video'));
  session.defaultSession.setPermissionRequestHandler((_wc, permission, done, details) => done(allowed(permission, details?.mediaTypes)));
  session.defaultSession.setPermissionCheckHandler((_wc, permission, _origin, details) => allowed(permission, [details?.mediaType]));
}

/** ShuStudio → Relatórios. */
function registerReportsIpc() {
  reports = createReports({
    dir: path.join(app.getPath('userData'), 'reports'),
    store,
    getStats: () => systemBridge.getSystemStats(),
    write: (request) => brain.write(request),
  });
  const failed = (err) => {
    console.error('[reports]', err);
    return { ok: false, error: 'O relatório não saiu desta vez. Tente de novo.' };
  };
  ipcMain.handle('reports:list', () => reports.list());
  ipcMain.handle('reports:read', (_e, id) => reports.read(id));
  ipcMain.handle('reports:remove', (_e, id) => reports.remove(id));
  ipcMain.handle('reports:create', (_e, type) => reports.create(String(type)).catch(failed));
  ipcMain.handle('reports:export', async (_e, { id, html } = {}) => {
    const report = reports.read(id);
    if (!report || typeof html !== 'string') return { ok: false };
    const { canceled, filePath } = await dialog.showSaveDialog(studioWindow, {
      title: 'Exportar relatório',
      defaultPath: path.join(app.getPath('documents'), `${report.id}.pdf`),
      filters: [{ name: 'PDF', extensions: ['pdf'] }, { name: 'Página HTML', extensions: ['html'] }, { name: 'Markdown', extensions: ['md'] }],
    });
    if (canceled || !filePath) return { ok: false, cancelled: true };
    try {
      const ext = path.extname(filePath).toLowerCase();
      const content = ext === '.md' ? report.markdown : ext === '.html' ? html : await htmlToPdf(html);
      fs.writeFileSync(filePath, content);
      return { ok: true, path: filePath };
    } catch (err) {
      return failed(err);
    }
  });
}

/** Prints a page in a hidden window that can run no scripts. */
async function htmlToPdf(html) {
  const offline = session.fromPartition('report-pdf');
  offline.webRequest.onBeforeRequest((d, done) => done({ cancel: !d.url.startsWith('data:') }));
  const win = new BrowserWindow({ show: false, webPreferences: { sandbox: true, javascript: false, session: offline } });
  try {
    await win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
    return await win.webContents.printToPDF({ pageSize: 'A4', printBackground: true });
  } finally {
    win.destroy();
  }
}

/** ShuStudio → Privacidade (PRIVACY.md section 7). */
function registerPrivacyIpc() {
  ipcMain.handle('privacy:export', async () => {
    const day = new Date().toISOString().slice(0, 10);
    const { canceled, filePath } = await dialog.showSaveDialog(studioWindow, {
      title: 'Exportar meus dados',
      defaultPath: path.join(app.getPath('documents'), `shu-meus-dados-${day}.json`),
      filters: [{ name: 'JSON', extensions: ['json'] }],
    });
    if (canceled || !filePath) return { ok: false, cancelled: true };
    try {
      fs.writeFileSync(filePath, JSON.stringify(buildExport(store.getAll(), new Date(), reports.list().map((r) => reports.read(r.id))), null, 2), 'utf-8');
      return { ok: true, path: filePath };
    } catch (err) {
      console.error('[privacy] export failed:', err);
      return { ok: false };
    }
  });

  ipcMain.handle('privacy:delete-all', async () => {
    const { response } = await dialog.showMessageBox(studioWindow, {
      type: 'warning',
      title: 'Apagar tudo',
      message: 'Apagar todos os seus dados da Shu?',
      detail: 'Conversas, memórias, tarefas, ajustes e celulares pareados serão apagados. Não dá para desfazer. Ficam só os arquivos em Downloads/ShuDrop e os prints em Imagens/ShuCaptures.',
      buttons: ['Cancelar', 'Apagar meus dados', 'Apagar dados e modelos baixados'],
      defaultId: 0,
      cancelId: 0,
      noLink: true,
    });
    if (response === 0) return { ok: false, cancelled: true };
    const dir = app.getPath('userData');
    try {
      const targets = wipeTargets(fs.readdirSync(dir), { includeModels: response === 2 });
      store.close(); // nothing may rewrite the file while we delete it
      llmEngine?.unload();
      voiceWorker?.kill();
      await integrations?.stop();
      await new Promise((r) => setTimeout(r, 800)); // the workers release the model files
      for (const name of targets) fs.rmSync(path.join(dir, name), { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
      await session.defaultSession.clearStorageData();
    } catch (err) {
      console.error('[privacy] delete failed:', err);
      store.reopen();
      return { ok: false };
    }
    app.relaunch();
    app.exit(0);
    return { ok: true };
  });
}

/** Voice: Right Ctrl dictation, double tap / Alt+V commands, wake word, spoken replies. */
function startVoice() {
  const root = path.join(app.getPath('userData'), 'voice');
  const ramGB = ramGBFromBytes(require('os').totalmem());
  const settings = () => {
    const s = store.getAll().shu;
    return { language: s.language, speakReplies: s.ttsEnabled !== false, wakeWord: !!s.wakeWordEnabled, voice: s.voice, micAllowed: !!store.getAll().consent?.mic };
  };
  const sendIsland = (ch, payload) => {
    if (islandWindow && !islandWindow.isDestroyed()) islandWindow.webContents.send(ch, payload);
  };
  voiceWorker = createVoiceWorkerClient({
    fork: () => utilityProcess.fork(path.join(__dirname, 'voice', 'voiceWorker.cjs'), [], { serviceName: 'HeyShu Voice' }),
    root,
    ramGB,
    settings,
    onListenDone: (text) => voice.onListenDone(text),
    onWake: (text) => voice.onWake(text),
    log: (...a) => console.log(...a),
  });
  let uiohook = null;
  try {
    uiohook = require('uiohook-napi');
  } catch (err) {
    console.error('[voice] global key hook unavailable:', err.message);
  }

  async function speakText(text) {
    const clean = String(text || '').replace(/[*_`#>]/g, '').slice(0, 600);
    if (voiceWorker.ready().tts) {
      try {
        const audio = await voiceWorker.tts(clean);
        return sendIsland('voice-play', { samples: audio.samples, sampleRate: audio.sampleRate });
      } catch (err) {
        console.error('[voice] tts failed, using the system voice:', err.message);
      }
    }
    sendIsland('voice-say', { text: clean, lang: settings().language });
  }

  voice = createVoiceService({
    worker: voiceWorker,
    mic: { start: () => sendIsland('voice-mic', { on: true }), stop: () => sendIsland('voice-mic', { on: false }) },
    paste: (text) =>
      pasteText(text, {
        clipboard,
        sendPaste: () => {
          if (!uiohook) throw new Error('no-hook');
          const { uIOhook, UiohookKey } = uiohook;
          uIOhook.keyTap(UiohookKey.V, [isMac ? UiohookKey.Meta : UiohookKey.Ctrl]);
        },
      }),
    ask: (text) => aiBrain.askShu(text, store, getAiHooks()),
    notify: (event) => {
      if (process.env.SHU_VOICE_DEBUG) console.log('[voice]', JSON.stringify(event));
      broadcastDesktop('voice-state', event);
    },
    speak: (text) => speakText(text),
    settings,
  });

  voiceWorker.reload();
  voice.setWake(settings().wakeWord);

  if (uiohook) {
    const { uIOhook, UiohookKey } = uiohook;
    const gesture = createCtrlGesture({ rightCtrl: UiohookKey.CtrlRight });
    gesture.on('dictation-start', () => voice.startDictation());
    gesture.on('dictation-stop', () => voice.stopDictation());
    gesture.on('dictation-cancel', () => voice.cancelDictation());
    gesture.on('command', () => voice.command());
    uIOhook.on('keydown', (e) => gesture.keyDown(e.keycode));
    uIOhook.on('keyup', (e) => gesture.keyUp(e.keycode));
    try {
      uIOhook.start();
    } catch (err) {
      console.error('[voice] could not start the key hook:', err.message);
    }
    app.on('will-quit', () => {
      try { uIOhook.stop(); } catch {}
    });
  }

  ipcMain.on('voice:pcm', (_e, samples) => {
    if (samples instanceof Float32Array) voice.onPcm(samples);
    else if (samples && samples.length) voice.onPcm(Float32Array.from(samples));
  });
  ipcMain.on('voice:mic-error', (_e, message) => voice.onMicError(String(message || '')));
  ipcMain.handle('voice:command', () => voice.command());
  ipcMain.handle('voice:speak', (_e, text) => speakText(String(text || '')));
  ipcMain.handle('voice:status', () => {
    const s = settings();
    const chosenVoice = s.voice || voiceFor(s.language);
    const ids = [asrForRam(ramGB), 'whisper-tiny', 'vad', chosenVoice];
    return {
      ramGB,
      asr: asrForRam(ramGB),
      voice: chosenVoice,
      voices: Object.entries(VOICE_MODELS)
        .filter(([id]) => id.startsWith('piper-'))
        .map(([id, m]) => ({ id, label: m.label, installed: voiceModels.isInstalled(id, root), bytes: m.files.reduce((n, f) => n + f.bytes, 0) })),
      models: Object.fromEntries(ids.map((id) => [id, voiceModels.isInstalled(id, root)])),
      sizes: Object.fromEntries(ids.map((id) => [id, VOICE_MODELS[id].files.reduce((n, f) => n + f.bytes, 0)])),
      ready: voiceWorker.ready(),
      downloading: !!voiceDownload,
      hook: !!uiohook,
    };
  });
  ipcMain.handle('voice:download', async (_e, ids) => {
    if (voiceDownload) return { ok: true, running: true };
    const list = (Array.isArray(ids) ? ids : []).filter((id) => VOICE_MODELS[id]);
    voiceDownload = new AbortController();
    broadcastDesktop('voice-progress', { state: 'downloading', received: 0, total: 1 });
    const res = await voiceModels.downloadModels(list, root, {
      signal: voiceDownload.signal,
      onProgress: (p) => broadcastDesktop('voice-progress', { state: 'downloading', ...p }),
    });
    voiceDownload = null;
    voiceWorker.reload();
    voice.setWake(settings().wakeWord);
    broadcastDesktop('voice-progress', res.ok ? { state: 'done' } : { state: res.error === 'aborted' ? 'cancelled' : 'error', error: res.error });
    return res;
  });
  ipcMain.handle('voice:cancel-download', () => {
    voiceDownload?.abort();
    return { ok: true };
  });
  ipcMain.handle('voice:apply-settings', () => {
    voiceWorker.reload();
    return { ok: true, wake: voice.setWake(settings().wakeWord) };
  });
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
  ipcMain.on('island:ignore-mouse', (_e, ignore) => {
    // With native Win32 setShape clipping, outside-pill clicks already pass through natively.
    // Keep pointer events active inside the clipped island shape.
    if (!islandWindow || islandWindow.isDestroyed()) return;
    if (ignore === false) {
      islandWindow.setIgnoreMouseEvents(false);
    } else if (isMac) {
      // forward: true keeps mouseenter events flowing so the island can take the mouse back
      islandWindow.setIgnoreMouseEvents(true, { forward: true });
    }
  });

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
  // Studio "Ver reações": play one on the island
  ipcMain.on('island:react', (_e, name) => {
    if (islandWindow && !islandWindow.isDestroyed()) islandWindow.webContents.send('island-react', String(name || ''));
  });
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
  ipcMain.handle('store:get', () => forWindows(store.getAll()));
  ipcMain.handle('store:update', (_e, { section, patch }) => {
    if (section === 'integrations' || !Object.hasOwn(store.getAll(), section)) return null; // its own channels ask the user first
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
  globalShortcut.register(store.getAll().shu?.hotkeyVoice || 'Alt+V', () => {
    if (islandWindow && !islandWindow.isDestroyed()) {
      islandWindow.show();
      islandWindow.setAlwaysOnTop(true, 'screen-saver', 1);
    }
    voice?.command();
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
  registerPrivacyIpc();
  registerReportsIpc();
  guardMicrophone();
  startIntegrations();
  startBrain();
  startVoice();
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
        data.tasks = data.tasks.map((t) => (t.id === payload.id ? { ...t, done: !t.done, completedAt: t.done ? undefined : new Date().toISOString() } : t));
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
  if (store.getAll().consent?.version !== CONSENT_VERSION) createStudioWindow('home'); // welcome screen
  startRevealWatcher();
  if (isMac) startMacHitTesting();
});
}

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
  llmEngine?.unload();
  voiceWorker?.kill();
  integrations?.stop();
});

app.on('window-all-closed', () => {
  if (isQuitting) app.quit();
});
