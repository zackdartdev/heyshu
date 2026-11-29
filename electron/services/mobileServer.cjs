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
const pairing = require('./pairing.cjs');

const MAX_UPLOAD_BYTES = 512 * 1024 * 1024;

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
    this.pairing = { pending: [], devices: [] };
    this.pairingCode = '';
    this.pairingExpiresAt = 0;
  }

  async start(store, hooks) {
    this.store = store;
    this.hooks = hooks;
    this.port = store.getAll().mobile?.port || 47821;
    this.ip = getLocalIPv4();
    this.pairing = { pending: [], devices: store.getAll().mobile?.devices || [] };

    const app = express();
    app.use(cors());
    app.use(express.json({ limit: '25mb' }));

    const transfersDir = store.getTransfersDir();
    const storage = multer.diskStorage({
      destination: (_req, _file, cb) => cb(null, transfersDir),
      filename: (_req, file, cb) => {
        const safeName = pairing.sanitizeFileName(Buffer.from(file.originalname, 'latin1').toString('utf8'));
        const finalName = `${Date.now()}_${safeName}`;
        cb(null, finalName);
      },
    });
    const upload = multer({ storage, limits: { fileSize: MAX_UPLOAD_BYTES, files: 20 } });

    // Serve the installable Mobile Companion PWA
    const mobileDir = path.join(__dirname, '..', '..', 'mobile');
    app.use('/mobile', express.static(mobileDir));
    app.get('/', (_req, res) => res.redirect('/mobile'));

    // Pairing: the only API route that works without a device key
    app.post('/api/pair', (req, res) => {
      const { code, name } = req.body || {};
      const result = pairing.redeemPairing(this.pairing, code, name);
      if (!result) return res.status(401).json({ ok: false, error: 'Código expirado ou já usado. Abra o ShuDrop no PC e escaneie o QR de novo.' });
      this.persistDevices();
      hooks.notifyIsland({ title: 'Celular pareado', subtitle: String(name || 'Celular').slice(0, 40), type: 'mobile' });
      // the QR just used is spent; show a fresh one
      this.refreshPairing().catch(() => {});
      res.json({ ok: true, key: result.key, deviceId: result.deviceId });
    });

    // Every other API call needs a paired device key
    app.use('/api', (req, res, next) => {
      const device = this.authenticate(req);
      if (!device) return res.status(401).json({ ok: false, error: 'Celular não pareado' });
      req.device = device;
      next();
    });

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

    // Upload file(s) phone -> PC
    app.post('/api/files/upload', (req, res, next) => {
      upload.array('files', 20)(req, res, (err) => {
        if (!err) return next();
        if (err.code === 'LIMIT_FILE_SIZE') return res.status(413).json({ ok: false, error: 'Arquivo maior que 512 MB' });
        return res.status(400).json({ ok: false, error: err.message });
      });
    }, (req, res) => {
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
      if (!this.authenticate(request)) {
        socket.write('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n');
        socket.destroy();
        return;
      }
      this.wss.handleUpgrade(request, socket, head, (ws) => {
        this.wss.emit('connection', ws, request);
      });
    });

    this.wss.on('connection', (ws, request) => {
      ws.deviceId = this.authenticate(request)?.id;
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
          // keep the same port next launch so paired phones (key stored per address) keep working
          const data = store.getAll();
          if (data.mobile && data.mobile.port !== candidatePort) {
            data.mobile.port = candidatePort;
            store.save();
          }
          resolve();
        };
        this.server.once('error', onError);
        this.server.once('listening', onListening);
        this.server.listen(candidatePort, '0.0.0.0');
      };
      tryListen(this.port, 15);
    });

    await this.refreshPairing();
    return this.getConnectionInfo();
  }

  /** Reads the device key from `Authorization: Bearer` or `?k=` (downloads and WebSocket). */
  authenticate(req) {
    const header = req.headers?.authorization || '';
    let key = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    if (!key) {
      try {
        key = new URL(req.url, 'http://local').searchParams.get('k') || '';
      } catch {}
    }
    const device = pairing.verifyKey(this.pairing, key);
    if (device) device.lastSeen = new Date().toISOString();
    return device;
  }

  persistDevices() {
    const data = this.store.getAll();
    data.mobile = { ...(data.mobile || {}), devices: this.pairing.devices };
    this.store.save();
  }

  /** New one-time QR code (valid 5 min). Called on start, after each pairing and when Studio opens ShuDrop. */
  async refreshPairing() {
    const { code, expiresAt } = pairing.createPairing(this.pairing);
    this.pairingCode = code;
    this.pairingExpiresAt = expiresAt;
    this.qrDataUrl = await QRCode.toDataURL(`${this.getUrl()}#k=${code}`, {
      margin: 2,
      width: 260,
      color: { dark: '#FFFFFF', light: '#00000000' },
    });
    const info = this.getConnectionInfo();
    this.hooks?.broadcastDesktop?.('mobile-qr-updated', info);
    return info;
  }

  async getFreshConnectionInfo() {
    if (Date.now() > this.pairingExpiresAt - 30 * 1000) await this.refreshPairing();
    return this.getConnectionInfo();
  }

  listDevices() {
    return this.pairing.devices.map(({ id, name, createdAt, lastSeen }) => ({ id, name, createdAt, lastSeen }));
  }

  revokeDevice(deviceId) {
    const ok = pairing.revokeDevice(this.pairing, deviceId);
    if (ok) {
      this.persistDevices();
      // drop open sockets so the revoked phone loses live updates immediately
      for (const ws of this.clients) {
        if (ws.deviceId === deviceId) ws.close();
      }
    }
    return ok;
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
      pairingExpiresAt: this.pairingExpiresAt,
      devices: this.listDevices(),
      connectedClients: this.clients.size,
      transfersDir: this.store?.getTransfersDir() || '',
    };
  }
}

module.exports = new MobileServer();
