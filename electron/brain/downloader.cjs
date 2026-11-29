/**
 * Resumable, SHA-256 verified file download for local models.
 * Writes <dest>.part, resumes with a Range request, renames only after size + hash match.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const http = require('http');
const https = require('https');

const MAX_REDIRECTS = 5;

function hashExisting(file, hash) {
  return new Promise((resolve, reject) => {
    if (!fs.existsSync(file)) return resolve(0);
    let size = 0;
    fs.createReadStream(file)
      .on('data', (c) => { hash.update(c); size += c.length; })
      .on('end', () => resolve(size))
      .on('error', reject);
  });
}

function request(url, headers, signal, redirects = 0) {
  return new Promise((resolve, reject) => {
    const lib = url.startsWith('https:') ? https : http;
    const req = lib.get(url, { headers: { 'User-Agent': 'HeyShu-model-downloader', ...headers }, signal }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume();
        if (redirects >= MAX_REDIRECTS) return reject(Object.assign(new Error('too many redirects'), { kind: 'network' }));
        return resolve(request(new URL(res.headers.location, url).toString(), headers, signal, redirects + 1));
      }
      resolve(res);
    });
    req.on('error', reject);
  });
}

async function downloadFile({ url, dest, sha256, bytes, onProgress, signal }) {
  const part = `${dest}.part`;
  try {
    fs.mkdirSync(path.dirname(dest), { recursive: true });
  } catch {
    return { ok: false, error: 'disk' };
  }

  const hash = crypto.createHash('sha256');
  let received = await hashExisting(part, hash);
  if (bytes && received > bytes) {
    fs.rmSync(part, { force: true });
    return downloadFile({ url, dest, sha256, bytes, onProgress, signal });
  }

  let lastEmit = 0;
  const emit = (force) => {
    const now = Date.now();
    if (!onProgress || (!force && now - lastEmit < 250)) return;
    lastEmit = now;
    onProgress({ received, total: bytes });
  };

  if (!bytes || received < bytes) {
    let res;
    try {
      res = await request(url, received ? { Range: `bytes=${received}-` } : {}, signal);
    } catch (err) {
      return { ok: false, error: signal?.aborted ? 'aborted' : 'network' };
    }
    if (received && res.statusCode === 200) {
      // Server ignored the Range header: start over.
      res.resume();
      fs.rmSync(part, { force: true });
      return downloadFile({ url, dest, sha256, bytes, onProgress, signal });
    }
    if (res.statusCode !== 200 && res.statusCode !== 206) {
      res.resume();
      return { ok: false, error: 'network' };
    }

    const out = fs.createWriteStream(part, { flags: 'a' });
    const outcome = await new Promise((resolve) => {
      let done = false;
      const finish = (v) => { if (!done) { done = true; resolve(v); } };
      res.on('data', (c) => {
        hash.update(c);
        received += c.length;
        if (!out.write(c)) { res.pause(); out.once('drain', () => res.resume()); }
        emit(false);
      });
      res.on('end', () => out.end(() => finish('ok')));
      res.on('error', () => out.end(() => finish(signal?.aborted ? 'aborted' : 'network')));
      res.on('aborted', () => out.end(() => finish(signal?.aborted ? 'aborted' : 'network')));
      out.on('error', () => { res.destroy(); finish('disk'); });
      signal?.addEventListener('abort', () => { res.destroy(); out.end(() => finish('aborted')); }, { once: true });
    });
    if (outcome !== 'ok') return { ok: false, error: outcome };
  }

  emit(true);
  if ((bytes && received !== bytes) || hash.digest('hex') !== sha256) {
    fs.rmSync(part, { force: true });
    return { ok: false, error: 'checksum' };
  }
  try {
    fs.renameSync(part, dest);
  } catch {
    return { ok: false, error: 'disk' };
  }
  return { ok: true, path: dest };
}

module.exports = { downloadFile };
