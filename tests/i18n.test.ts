import { describe, it, expect, afterEach } from 'vitest';
import Module, { createRequire } from 'node:module';
import { ptBR } from '../src/i18n/pt-BR';
import { en } from '../src/i18n/en';
import { t, setLang } from '../src/i18n';

afterEach(() => setLang('pt-BR'));

describe('i18n', () => {
  it('EN and PT-BR have the same keys', () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(ptBR).sort());
  });

  it('fills placeholders in both languages', () => {
    expect(t('island.timer.started', { min: 5 })).toBe('Timer de 5 min iniciado.');
    setLang('en');
    expect(t('island.timer.started', { min: 5 })).toBe('5 min timer started.');
  });

  it('returns the key for unknown messages and falls back to PT-BR for unknown languages', () => {
    expect(t('nao.existe')).toBe('nao.existe');
    setLang('fr');
    expect(t('common.continue')).toBe('Continuar');
  });
});

describe('defaults for public distribution', () => {
  const require = createRequire(import.meta.url);
  const origLoad = (Module as any)._load;
  (Module as any)._load = function (req: string, ...rest: unknown[]) {
    if (req === 'electron') return { app: { getPath: () => require('node:os').tmpdir() } };
    return origLoad.call(this, req, ...rest);
  };
  const { DEFAULT_DATA } = require('../electron/services/store.cjs');

  it('do not carry the developer machine', () => {
    expect(JSON.stringify(DEFAULT_DATA)).not.toMatch(/Galaxy Book|Core Ultra/);
  });

  it('migrates v1.0 users off Alt+Space and the laptop-specific texts', () => {
    const { migrateV10 } = require('../electron/services/store.cjs');
    const old = { shu: { hotkeyToggle: 'Alt+Space', personality: 'Você vive num Galaxy Book 6 Pro' }, profile: { deviceLabel: 'Galaxy Book 6 Pro 16"' } };
    expect(migrateV10(old)).toBe(true);
    expect(old.shu.hotkeyToggle).toBe('Ctrl+Alt+Space');
    expect(JSON.stringify(old)).not.toMatch(/Galaxy Book/);
    expect(migrateV10(old)).toBe(false);
  });

  it('use the v1.2 hotkey, AMOLED theme and PT-BR', () => {
    expect(DEFAULT_DATA.shu.hotkeyToggle).toBe('Ctrl+Alt+Space');
    expect(DEFAULT_DATA.shu.theme).toBe('amoled');
    expect(DEFAULT_DATA.shu.language).toBe('pt-BR');
    expect(DEFAULT_DATA.mobile.devices).toEqual([]);
  });
});
