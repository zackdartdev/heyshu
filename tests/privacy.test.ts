import { describe, it, expect, beforeEach } from 'vitest';
import Module, { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const require = createRequire(import.meta.url);
let userData = '';
// Reversible stand-in for the OS keychain
const safeStorage = {
  isEncryptionAvailable: () => true,
  encryptString: (s: string) => Buffer.from(s.split('').reverse().join(''), 'utf8'),
  decryptString: (b: Buffer) => b.toString('utf8').split('').reverse().join(''),
};
const origLoad = (Module as any)._load;
(Module as any)._load = function (req: string, ...rest: unknown[]) {
  if (req === 'electron') return { app: { getPath: () => userData }, safeStorage };
  return origLoad.call(this, req, ...rest);
};
const { sealSecrets, openSecrets } = require('../electron/services/secrets.cjs');
const { buildExport, wipeTargets } = require('../electron/services/dataControl.cjs');
const store = require('../electron/services/store.cjs');

const sample = () => ({
  notion: { token: 'ntn_secret', connected: true },
  ai: { providers: { groq: { apiKey: 'gsk_secret', model: 'x' }, ollama: { endpoint: 'http://127.0.0.1' } } },
  mobile: { devices: [{ id: 'd1', name: 'Celular', keyHash: 'abc123' }] },
  tasks: [{ title: 'Comprar pão' }],
});

describe('secrets at rest', () => {
  it('encrypts tokens and API keys, and only those, without touching the live data', () => {
    const live = sample();
    const sealed = sealSecrets(live, safeStorage);
    expect(JSON.stringify(sealed)).not.toMatch(/ntn_secret|gsk_secret/);
    expect(sealed.tasks).toEqual(live.tasks);
    expect(live.notion.token).toBe('ntn_secret');
    expect(openSecrets(sealed, safeStorage)).toEqual(live);
  });

  it('never writes plain text when the system cannot encrypt', () => {
    const sealed = sealSecrets(sample(), { isEncryptionAvailable: () => false });
    expect(JSON.stringify(sealed)).not.toMatch(/ntn_secret|gsk_secret/);
  });

  it('reads old plaintext, and drops a secret this computer cannot decrypt', () => {
    expect(openSecrets(sample(), safeStorage).notion.token).toBe('ntn_secret');
    const broken = { ...safeStorage, decryptString: () => { throw new Error('other PC'); } };
    expect(openSecrets(sealSecrets(sample(), safeStorage), broken).notion.token).toBe('');
  });
});

describe('store file', () => {
  beforeEach(() => {
    userData = fs.mkdtempSync(path.join(os.tmpdir(), 'shu-store-'));
  });
  const file = () => path.join(userData, 'shu-island-store.json');

  it('writes secrets encrypted and reads them back', () => {
    store.init();
    store.updateSection('notion', { token: 'ntn_secret' });
    expect(fs.readFileSync(file(), 'utf8')).not.toContain('ntn_secret');
    store.init();
    expect(store.getAll().notion.token).toBe('ntn_secret');
  });

  it('encrypts a plaintext file left by an older version', () => {
    fs.writeFileSync(file(), JSON.stringify({ notion: { token: 'ntn_old' } }));
    store.init();
    expect(fs.readFileSync(file(), 'utf8')).not.toContain('ntn_old');
    expect(store.getAll().notion.token).toBe('ntn_old');
  });

  it('keeps a copy of a corrupt file instead of destroying it', () => {
    fs.writeFileSync(file(), '{ "memories": [ broken');
    store.init();
    const copy = fs.readdirSync(userData).find((f) => f.includes('.corrupt-'));
    expect(fs.readFileSync(path.join(userData, copy!), 'utf8')).toBe('{ "memories": [ broken');
    expect(store.getAll().shu.name).toBe('Shu');
  });

  it('leaves no half-written file behind', () => {
    store.init();
    expect(fs.readdirSync(userData).filter((f) => f.endsWith('.tmp'))).toEqual([]);
  });

  it('after close(), nothing is written again', () => {
    store.init();
    fs.rmSync(file());
    store.close();
    store.save();
    expect(fs.existsSync(file())).toBe(false);
    store.reopen();
    expect(fs.existsSync(file())).toBe(true);
  });

  it('strips plain secrets from the copy of a corrupt file', () => {
    fs.writeFileSync(file(), '{ "notion": { "token": "ntn_old" }, broken');
    store.init();
    const copy = fs.readdirSync(userData).find((f) => f.includes('.corrupt-'));
    expect(fs.readFileSync(path.join(userData, copy!), 'utf8')).not.toContain('ntn_old');
  });

  it('keeps encrypted keys aside when this session cannot open them', () => {
    fs.writeFileSync(file(), JSON.stringify({ notion: { token: 'enc:v1:AAAA' } }));
    const original = safeStorage.decryptString;
    safeStorage.decryptString = () => { throw new Error('keychain refused'); };
    store.init();
    store.save();
    safeStorage.decryptString = original;
    const copy = fs.readdirSync(userData).find((f) => f.includes('.locked-'));
    expect(fs.readFileSync(path.join(userData, copy!), 'utf8')).toContain('enc:v1:AAAA');
  });
});

describe('export and delete', () => {
  it('exports everything the user made, without keys or paired-phone hashes', () => {
    const out = buildExport({ ...sample(), clipboardHistory: [{ text: 'senha123' }] }, new Date('2026-12-09T10:00:00Z'));
    const text = JSON.stringify(out);
    expect(text).toContain('Comprar pão');
    expect(text).toContain('Celular');
    expect(text).not.toMatch(/ntn_secret|gsk_secret|abc123|senha123/);
    expect(out.exportedAt).toBe('2026-12-09T10:00:00.000Z');
  });

  it('deletes the store and its copies; models only when asked; nothing else', () => {
    const entries = ['shu-island-store.json', 'shu-island-store.json.bak-voicetest', 'shu-island-store.json.corrupt-1', 'reports', 'models', 'voice', 'GPUCache', 'Preferences'];
    expect(wipeTargets(entries, { includeModels: false })).toEqual(entries.slice(0, 4));
    expect(wipeTargets(entries, { includeModels: true })).toEqual(entries.slice(0, 6));
  });
});
