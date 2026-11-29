import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { resolveLaunchTarget } = require('../electron/services/safeLaunch.cjs');

describe('resolveLaunchTarget', () => {
  it('accepts http(s) URLs and bare domains', () => {
    expect(resolveLaunchTarget('https://youtube.com', {}, 'win32')).toEqual({ kind: 'url', value: 'https://youtube.com/' });
    expect(resolveLaunchTarget('github.com/zackdartdev', {}, 'win32')).toEqual({ kind: 'url', value: 'https://github.com/zackdartdev' });
  });

  it('maps known apps per platform', () => {
    expect(resolveLaunchTarget('spotify', {}, 'win32')).toEqual({ kind: 'uri', value: 'spotify:' });
    expect(resolveLaunchTarget('Notepad', {}, 'win32')).toEqual({ kind: 'app', value: 'notepad' });
    expect(resolveLaunchTarget('notepad', {}, 'darwin')).toEqual({ kind: 'app', value: 'TextEdit' });
    expect(resolveLaunchTarget('configurações', {}, 'win32')).toEqual({ kind: 'uri', value: 'ms-settings:' });
    expect(resolveLaunchTarget('downloads', {}, 'win32')).toEqual({ kind: 'path', value: path.join(os.homedir(), 'Downloads') });
  });

  it('uses apps the user taught', () => {
    expect(resolveLaunchTarget('meu app', { 'meu app': 'C:\\Apps\\x.exe' }, 'win32')).toEqual({ kind: 'path', value: 'C:\\Apps\\x.exe' });
  });

  it('taught targets that are known apps, URIs or URLs still resolve normally (routines, custom functions)', () => {
    expect(resolveLaunchTarget('spotify', { spotify: 'spotify' }, 'win32')).toEqual({ kind: 'uri', value: 'spotify:' });
    expect(resolveLaunchTarget('explorer', { explorer: 'explorer' }, 'win32')).toEqual({ kind: 'app', value: 'explorer' });
    expect(resolveLaunchTarget('discord:', { 'discord:': 'discord:' }, 'win32')).toEqual({ kind: 'uri', value: 'discord:' });
  });

  it('keeps real-world URLs with query strings', () => {
    expect(resolveLaunchTarget('https://www.youtube.com/watch?v=x&t=10', {}, 'win32')?.value).toBe('https://www.youtube.com/watch?v=x&t=10');
    expect(resolveLaunchTarget('https://google.com/search?q=lofi%20beats', {}, 'win32')?.kind).toBe('url');
  });

  it('rejects anything that could reach a shell or a dangerous scheme', () => {
    for (const bad of ['notepad & del C:\\x', 'javascript:alert(1)', 'file:///C:/Windows', 'cmd /c calc', 'calc | whoami', '$(rm -rf ~)', 'powershell', '', '   ']) {
      expect(resolveLaunchTarget(bad, {}, 'win32')).toBeNull();
    }
  });
});
