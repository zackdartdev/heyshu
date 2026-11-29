import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { createPairing, redeemPairing, verifyKey, revokeDevice, sanitizeFileName, PAIRING_TTL_MS } = require('../electron/services/pairing.cjs');

const fresh = () => ({ pending: [], devices: [] });

describe('ShuDrop pairing', () => {
  it('issues long url-safe one-time codes', () => {
    const state = fresh();
    const { code, expiresAt } = createPairing(state, { now: 1000 });
    expect(code).toMatch(/^[A-Za-z0-9_-]{32,}$/);
    expect(expiresAt).toBe(1000 + PAIRING_TTL_MS);
    expect(PAIRING_TTL_MS).toBe(300000);
  });

  it('redeems a code exactly once', () => {
    const state = fresh();
    const { code } = createPairing(state, { now: 0 });
    const first = redeemPairing(state, code, 'Pixel 9', 10);
    expect(first).toMatchObject({ deviceId: expect.any(String), key: expect.any(String) });
    expect(redeemPairing(state, code, 'Outro', 20)).toBeNull();
  });

  it('rejects expired codes', () => {
    const state = fresh();
    const { code, expiresAt } = createPairing(state, { now: 0 });
    expect(redeemPairing(state, code, 'Pixel 9', expiresAt + 1)).toBeNull();
  });

  it('stores only a hash of the device key and verifies it', () => {
    const state = fresh();
    const { code } = createPairing(state, { now: 0 });
    const { key, deviceId } = redeemPairing(state, code, 'Pixel 9', 1);
    expect(JSON.stringify(state)).not.toContain(key);
    expect(verifyKey(state, key)?.id).toBe(deviceId);
    expect(verifyKey(state, 'x'.repeat(43))).toBeNull();
    expect(verifyKey(state, '')).toBeNull();
    expect(verifyKey(state, undefined)).toBeNull();
  });

  it('revokes a device', () => {
    const state = fresh();
    const { code } = createPairing(state, { now: 0 });
    const { key, deviceId } = redeemPairing(state, code, 'Pixel 9', 1);
    expect(revokeDevice(state, deviceId)).toBe(true);
    expect(verifyKey(state, key)).toBeNull();
    expect(revokeDevice(state, deviceId)).toBe(false);
  });
});

describe('sanitizeFileName', () => {
  it('keeps uploads inside the ShuDrop folder', () => {
    expect(sanitizeFileName('..\\..\\evil.exe')).toBe('evil.exe');
    expect(sanitizeFileName('../../etc/passwd')).toBe('passwd');
    expect(sanitizeFileName('a<b>.txt')).toBe('a_b_.txt');
    expect(sanitizeFileName('')).toBe('arquivo');
    expect(sanitizeFileName('...')).toBe('arquivo');
    expect(sanitizeFileName('foto do recibo.jpg')).toBe('foto do recibo.jpg');
    expect(sanitizeFileName('x'.repeat(300) + '.pdf').length).toBeLessThanOrEqual(180);
  });
});
