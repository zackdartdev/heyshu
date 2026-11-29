const os = require('os');
const fs = require('fs');
const path = require('path');
const http = require('http');
const express = require('express');
const cors = require('cors');
const multer = require('multer');
const QRCode = require('qrcode');
const { WebSocketServer } = require('ws');
const { clipboard } = require('electron');

function getLocalIPv4() {
  const nets = os.networkInterfaces();
  const candidates = [];
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      if (net.family === 'IPv4' && !net.internal) {
        const score = /wi-?fi|wlan|wireless/i.test(name)
          ? 3
          : /ethernet/i.test(name)
          ? 2
          : /vethernet|wsl|docker|virtual/i.test(name)
          ? 0
          : 1;
        candidates.push({ address: net.address, name, score });
      }
    }
  }
  candidates.sort((a, b) => b.score - a.score);
  return candidates[0]?.address || '127.0.0.1';
}

class MobileServer {
  constructor() {
    this.server = null;
    this.wss = null;
    this.clients = new Set();
    this.port = 47821;
    this.ip = '127.0.0.1';
    this.qrDataUrl = '';
    this.store = null;
    this.hooks = null;
  }

  async start(store, hooks) {
    this.store = store;
    this.hooks = hooks;
    this.port = store.getAll().mobile?.port || 47821;
    this.ip = getLocalIPv4();

    const app = express();
    app.use(cors());
    app.use(express.json({ limit: '25mb' }));

    const transfersDir = store.getTransfersDir();
    const storage = multer.diskStorage({
      destination: (_req, _file, cb) => cb(null, transfersDir),
      filename: (_req, file, cb) => {
        const safeName = Buffer.from(file.originalname, 'latin1').toString('utf8').replace(/[<>:"/\\|?*]/g, '_');
        const finalName = `${Date.now()}_${safeName}`;
        cb(null, finalName);
      },
    });
    const upload = multer({ storage, limits: { fileSize: 500 * 1024 * 1024 } }); // 500 MB

    // Serve the installable Mobile Companion PWA
    const mobileDir = path.join(__dirname, '..', '..', 'mobile');
    app.use('/mobile', express.static(mobileDir));
    app.get('/', (_req, res) => res.redirect('/mobile'));

    // Status & Full State for phone
    app.get('/api/status', async (_req, res) => {
      const data = store.getAll();
      const stats = await hooks.getSystemStats();
      const media = await hooks.getNowPlaying();
      const volume = await hooks.getSystemVolume();
      res.json({
        ok: true,
        device: data.profile.deviceLabel,
        shuName: data.shu.name,
        accentColor: data.shu.accentColor,
        stats,
        media,
        volume,
        tasks: data.tasks,
        schedule: data.schedule,
        chatHistory: data.chatHistory.slice(-25),
        transfers: this.listTransfers(),
        clipboard: data.clipboardHistory.slice(0, 10),
        routines: data.routines,
      });
    });

    // Talk to Shu from phone
    app.post('/api/chat', async (req, res) => {
      try {
        const { text } = req.body || {};
        if (!text) return res.status(400).json({ ok: false, error: 'Mensagem vazia' });
        const reply = await hooks.askShu(text);
        res.json({ ok: true, reply });
      } catch (err) {
        res.status(500).json({ ok: false, error: err.message });
      }
    });

    // Execute remote PC actions from phone
    app.post('/api/action', async (req, res) => {
      try {
        const { type, payload } = req.body || {};
        const result = await hooks.executeRemoteAction(type, payload);
        res.json({ ok: true, result });
      } catch (err) {
        res.status(500).json({ ok: false, error: err.message });
      }
    });

    // Sync clipboard phone -> PC
    app.post('/api/clipboard', (req, res) => {
      const { text } = req.body || {};
      if (text) {
        clipboard.writeText(String(text));
        hooks.notifyIsland({
          title: 'Clipboard do Celular',
          subtitle: String(text).slice(0, 60),
          type: 'clipboard',
        });
      }
      res.json({ ok: true });
    });

    // Upload file(s) Phone -> Galaxy Book (.exe)
    app.post('/api/files/upload', upload.array('files', 20), (req, res) => {
      const uploaded = (req.files || []).map((f) => {
        const cleanName = f.filename.replace(/^\d+_/, '');
        const entry = {
          id: `tr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          fileName: cleanName,
          storedName: f.filename,
          filePath: f.path,
          size: f.size,
          mime: f.mimetype,
          direction: 'phone-to-pc',
          timestamp: new Date().toISOString(),
        };
        const data = store.getAll();
        data.transfers.unshift(entry);
        data.transfers = data.transfers.slice(0, 60);
        store.save();
        return entry;
      });

      if (uploaded.length) {
        hooks.notifyIsland({
          title: uploaded.length === 1 ? 'Arquivo recebido do celular!' : `${uploaded.length} arquivos recebidos!`,
          subtitle: uploaded[0].fileName,
          type: 'file',
          filePath: uploaded[0].filePath,
        });
        this.broadcastAll({ type: 'transfers-updated', transfers: this.listTransfers() });
        hooks.broadcastDesktop('store-updated', store.getAll());
      }

      res.json({ ok: true, files: uploaded });
    });

    // List shared files (both PC -> Phone and Phone -> PC)
    app.get('/api/files', (_req, res) => {
      res.json({ ok: true, files: this.listTransfers() });
    });

    // Download file from PC -> Phone
    app.get('/api/files/download/:storedName', (req, res) => {
      const storedName = path.basename(req.params.storedName);
      const fullPath = path.join(transfersDir, storedName);
      if (!fs.existsSync(fullPath)) {
        return res.status(404).json({ ok: false, error: 'Arquivo não encontrado' });
      }
      const cleanName = storedName.replace(/^\d+_/, '');
      res.download(fullPath, cleanName);
    });

    this.server = http.createServer(app);
    this.wss = new WebSocketServer({ noServer: true });

    this.server.on('upgrade', (request, socket, head) => {
      this.wss.handleUpgrade(request, socket, head, (ws) => {
        this.wss.emit('connection', ws, request);
      });
    });

    this.wss.on('connection', (ws) => {
      this.clients.add(ws);
      hooks.broadcastDesktop('mobile-clients', this.clients.size);

      ws.on('close', () => {
        this.clients.delete(ws);
        hooks.broadcastDesktop('mobile-clients', this.clients.size);
      });
    });

    // Bind port with graceful EADDRINUSE fallback so the app never crashes
    await new Promise((resolve) => {
      const tryListen = (candidatePort, attemptsLeft) => {
        const onError = (err) => {
          this.server.removeListener('listening', onListening);
          if (err.code === 'EADDRINUSE' && attemptsLeft > 0) {
            tryListen(candidatePort + 1, attemptsLeft - 1);
          } else {
            console.error('[MobileServer] Failed to bind port:', err.message);
            resolve();
          }
        };
        const onListening = () => {
          this.server.removeListener('error', onError);
          this.port = candidatePort;
          resolve();
        };
        this.server.once('error', onError);
        this.server.once('listening', onListening);
        this.server.listen(candidatePort, '0.0.0.0');
      };
      tryListen(this.port, 15);
    });

    const url = this.getUrl();
    this.qrDataUrl = await QRCode.toDataURL(url, {
      margin: 2,
      width: 260,
      color: { dark: '#FFFFFF', light: '#00000000' },
    });

    return this.getConnectionInfo();
  }

  addPcFileForPhone(sourcePath) {
    if (!fs.existsSync(sourcePath)) throw new Error('Arquivo de origem não encontrado');
    const transfersDir = this.store.getTransfersDir();
    const base = path.basename(sourcePath);
    const storedName = `${Date.now()}_${base}`;
    const destPath = path.join(transfersDir, storedName);
    fs.copyFileSync(sourcePath, destPath);
    const st = fs.statSync(destPath);
    const entry = {
      id: `tr_${Date.now()}`,
      fileName: base,
      storedName,
      filePath: destPath,
      size: st.size,
      direction: 'pc-to-phone',
      timestamp: new Date().toISOString(),
    };
    const data = this.store.getAll();
    data.transfers.unshift(entry);
    data.transfers = data.transfers.slice(0, 60);
    this.store.save();

    this.broadcastAll({ type: 'new-pc-file', file: entry, transfers: this.listTransfers() });
    this.hooks.broadcastDesktop('store-updated', data);
    return entry;
  }

  listTransfers() {
    const transfersDir = this.store.getTransfersDir();
    const data = this.store.getAll();
    return (data.transfers || []).filter((t) => fs.existsSync(path.join(transfersDir, t.storedName)));
  }

  broadcastAll(payload) {
    const msg = JSON.stringify(payload);
    for (const ws of this.clients) {
      if (ws.readyState === 1) ws.send(msg);
    }
  }

  getUrl() {
    const remote = this.store?.getAll()?.mobile?.remoteUrl;
    if (remote && /^https?:\/\//i.test(remote)) return remote;
    return `http://${this.ip}:${this.port}/mobile`;
  }

  getConnectionInfo() {
    return {
      ip: this.ip,
      port: this.port,
      url: `http://${this.ip}:${this.port}/mobile`,
      remoteUrl: this.store?.getAll()?.mobile?.remoteUrl || '',
      qrDataUrl: this.qrDataUrl,
      connectedClients: this.clients.size,
      transfersDir: this.store?.getTransfersDir() || '',
    };
  }
}

module.exports = new MobileServer();
