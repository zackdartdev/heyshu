import { describe, it, expect } from 'vitest';
import Module, { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

// electron is not available under vitest: stub it for the platform modules
const origLoad = (Module as any)._load;
(Module as any)._load = function (req: string, ...rest: unknown[]) {
  if (req === 'electron') return { shell: {}, desktopCapturer: {}, clipboard: {}, nativeImage: {} };
  return origLoad.call(this, req, ...rest);
};

const REQUIRED = [
  'getSystemStats', 'getNowPlaying', 'sendMediaKey', 'getSystemVolume', 'setSystemVolume',
  'openAppOrCommand', 'captureScreenshot', 'showDesktop', 'lockScreen', 'getActiveWindowInfo',
  'runPcDiagnostic', 'cleanTempFiles',
];

describe('platform bridge', () => {
  it('win32 and darwin expose the same functions', () => {
    const win = require('../electron/platform/win32.cjs');
    const mac = require('../electron/platform/darwin.cjs');
    for (const name of REQUIRED) {
      expect(typeof win[name], `win32.${name}`).toBe('function');
      expect(typeof mac[name], `darwin.${name}`).toBe('function');
    }
  });
});
