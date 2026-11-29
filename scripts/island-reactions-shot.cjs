/**
 * Manual visual check (not CI): renders the island and captures reactions mid-animation.
 *   npx electron scripts/island-reactions-shot.cjs <outDir> [name ...]
 */
const path = require('path');
const fs = require('fs');
const os = require('os');
const { app, BrowserWindow, ipcMain } = require('electron');
app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'shu-react-')));
const ROOT = path.join(__dirname, '..');

app.whenReady().then(async () => {
  const [outDir, ...names] = process.argv.slice(2);
  const store = require(path.join(ROOT, 'electron/services/store.cjs'));
  store.init();
  ipcMain.handle('store:get', () => store.getAll());
  ipcMain.handle('system:stats', () => null);
  ipcMain.handle('media:now-playing', () => ({ hasMedia: false, isPlaying: false, title: '', artist: '', album: '', app: '' }));
  ipcMain.handle('media:get-volume', () => 50);
  ipcMain.handle('mobile:info', () => ({ url: '', qrDataUrl: '', connectedClients: 0, devices: [] }));
  for (const ch of ['island:set-shape', 'island:expanded-state', 'island:ignore-mouse']) ipcMain.on(ch, () => {});
  const win = new BrowserWindow({ width: 920, height: 300, frame: false, backgroundColor: '#000', show: true, webPreferences: { preload: path.join(ROOT, 'electron/preload.cjs'), contextIsolation: true, sandbox: false } });
  win.webContents.on('console-message', (e) => { if (e.level === 'error') console.log('[renderer]', e.message); });
  await win.loadURL('file:///' + path.join(ROOT, 'dist/index.html').split(path.sep).join('/') + '#/island');
  await win.webContents.insertCSS('html,body{background:linear-gradient(180deg,#dbe6ff,#7aa2f7)!important}');
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  await wait(4500); // let the daily "Olá" finish
  if (process.env.SHOT_DEBUG) {
    fs.writeFileSync(path.join(outDir, 'react-debug-before.png'), (await win.webContents.capturePage()).toPNG());
    console.log('state', JSON.stringify(await win.webContents.executeJavaScript("({ expanded: !!document.querySelector('.shu-notch.expanded'), idle: !!document.querySelector('.r-stage') })")));
  }
  const list = names.length ? names : ['Pensando', 'Feito', 'Apaixonada', 'Erro', 'Ouvindo', 'Conseguiu!'];
  for (const n of list) {
    win.webContents.send('island-react', n);
    await wait(n === 'Feito' ? 900 : n === 'Ouvindo' ? 1100 : 700);
    const img = await win.webContents.capturePage({ x: 300, y: 0, width: 320, height: 90 });
    fs.writeFileSync(path.join(outDir, `react-${n.replace(/[^a-z]/gi, '')}.png`), img.toPNG());
    await wait(3600);
  }
  console.log('done', list.length);
  app.exit(0);
});
