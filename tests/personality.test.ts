import { describe, it, expect } from 'vitest';
import Module, { createRequire } from 'node:module';
import { PERSONALITIES, personalityId } from '../src/studio/personalities';

const require = createRequire(import.meta.url);
const origLoad = (Module as any)._load;
(Module as any)._load = function (req: string, ...rest: unknown[]) {
  if (req === 'electron') return { app: { getPath: () => require('node:os').tmpdir() } };
  return origLoad.call(this, req, ...rest);
};
const store = require('../electron/services/store.cjs');

describe('personalities', () => {
  it('the default personality is the elegant preset', () => {
    expect(store.DEFAULT_DATA.shu.personality).toBe(PERSONALITIES.find((p) => p.id === 'elegante')!.text);
    expect(personalityId(store.DEFAULT_DATA.shu.personality)).toBe('elegante');
    expect(PERSONALITIES[0].text).toMatch(/humor seco/);
  });

  it('upgrades the untouched old default, but never a personality the user wrote', () => {
    const untouched = { shu: { personality: store.PREVIOUS_DEFAULT_PERSONALITY }, profile: { deviceLabel: 'PC' } };
    expect(store.migrateV10(untouched)).toBe(true);
    expect(untouched.shu.personality).toBe(store.ELEGANT_PERSONALITY);

    const custom = { shu: { personality: 'Fale como um pirata.' }, profile: { deviceLabel: 'PC' } };
    expect(store.migrateV10(custom)).toBe(false);
    expect(custom.shu.personality).toBe('Fale como um pirata.');
  });
});
