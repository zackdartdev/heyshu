const crypto = require('crypto');

/**
 * ShuDrop phone pairing.
 * The QR code carries a one-time code (valid 5 minutes). The phone redeems it for a
 * long-lived device key; only a SHA-256 hash of that key is stored on the PC.
 * `state` = { pending: [{ codeHash, expiresAt }], devices: [{ id, name, keyHash, createdAt, lastSeen }] }
 */
const PAIRING_TTL_MS = 5 * 60 * 1000;

const sha256 = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
const token = (bytes) => crypto.randomBytes(bytes).toString('base64url');

function safeEqualHex(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  return crypto.timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));
}

function createPairing(state, { now = Date.now() } = {}) {
  state.pending = (state.pending || []).filter((p) => p.expiresAt > now);
  const code = token(24);
  const expiresAt = now + PAIRING_TTL_MS;
  state.pending.push({ codeHash: sha256(code), expiresAt });
  return { code, expiresAt };
}

function redeemPairing(state, code, deviceName, now = Date.now()) {
  if (typeof code !== 'string' || !code) return null;
  const h = sha256(code);
  const idx = (state.pending || []).findIndex((p) => safeEqualHex(p.codeHash, h));
  if (idx === -1) return null;
  const [entry] = state.pending.splice(idx, 1);
  if (entry.expiresAt < now) return null;
  const key = token(32);
  const device = {
    id: `dev_${token(6)}`,
    name: String(deviceName || 'Celular').slice(0, 60),
    keyHash: sha256(key),
    createdAt: new Date(now).toISOString(),
    lastSeen: new Date(now).toISOString(),
  };
  state.devices = [...(state.devices || []), device];
  return { deviceId: device.id, key };
}

function verifyKey(state, key) {
  if (typeof key !== 'string' || key.length < 20) return null;
  const h = sha256(key);
  return (state.devices || []).find((d) => safeEqualHex(d.keyHash, h)) || null;
}

function revokeDevice(state, deviceId) {
  const before = (state.devices || []).length;
  state.devices = (state.devices || []).filter((d) => d.id !== deviceId);
  return state.devices.length < before;
}

function sanitizeFileName(name) {
  const base = String(name || '').split(/[\\/]/).pop() || '';
  let clean = base.replace(/[<>:"|?*\u0000-\u001f]/g, '_').replace(/^\.+/, '').trim();
  if (!clean) return 'arquivo';
  if (clean.length > 180) {
    const dot = clean.lastIndexOf('.');
    const ext = dot > 0 && clean.length - dot <= 10 ? clean.slice(dot) : '';
    clean = clean.slice(0, 180 - ext.length) + ext;
  }
  return clean;
}

module.exports = { createPairing, redeemPairing, verifyKey, revokeDevice, sanitizeFileName, PAIRING_TTL_MS };
