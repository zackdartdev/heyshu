import { describe, it, expect, vi } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { TOOL_SPECS, runTool } = require('../electron/brain/tools.cjs');

function makeCtx() {
  const calls: any[] = [];
  const data: any = { tasks: [], memories: [] };
  const bridge = {
    openAppOrCommand: (t: string, extra: any) => { calls.push(['open', t, extra]); return { ok: true }; },
    sendMediaKey: async (a: string) => { calls.push(['media', a]); return true; },
    setSystemVolume: async (l: number) => { calls.push(['volume', l]); return true; },
    captureScreenshot: async () => { calls.push(['shot']); return { ok: true, fileName: 'a.png' }; },
    lockScreen: async () => { calls.push(['lock']); },
    showDesktop: async () => { calls.push(['desktop']); },
  };
  const store = { getAll: () => data, save: vi.fn() };
  const hooks = { startTimer: vi.fn(), broadcast: vi.fn() };
  return { calls, data, ctx: { bridge, store, hooks, userApps: { 'meu app': 'C:\\Apps\\x.exe' } } };
}

describe('tool allowlist', () => {
  it('exposes exactly the spec tools', () => {
    expect(Object.keys(TOOL_SPECS).sort()).toEqual([
      'add_memory', 'add_task', 'get_time', 'lock_screen', 'media', 'open_app', 'open_url',
      'screenshot', 'set_volume', 'show_desktop', 'start_timer',
    ]);
  });

  it('runs allowed tools', async () => {
    const { calls, data, ctx } = makeCtx();
    expect((await runTool('open_app', { name: 'spotify' }, ctx)).ok).toBe(true);
    expect(calls[0][0]).toBe('open');
    expect((await runTool('open_url', { url: 'https://youtube.com' }, ctx)).ok).toBe(true);
    expect(await runTool('add_task', { title: 'Comprar pão' }, ctx)).toMatchObject({ ok: true });
    expect(data.tasks[0]).toMatchObject({ title: 'Comprar pão', done: false, source: 'shu' });
    await runTool('add_memory', { text: 'Gosta de lofi' }, ctx);
    expect(data.memories[0].text).toBe('Gosta de lofi');
    await runTool('start_timer', { seconds: 300, label: 'Chá' }, ctx);
    expect(ctx.hooks.startTimer).toHaveBeenCalledWith({ seconds: 300, label: 'Chá' });
    await runTool('set_volume', { level: 300 }, ctx);
    expect(calls.at(-1)).toEqual(['volume', 100]);
    expect((await runTool('get_time', {}, ctx)).result).toMatch(/\d{2}:\d{2}/);
  });

  it('rejects anything outside the allowlist without touching the PC', async () => {
    const { calls, ctx } = makeCtx();
    const bad: [string, any][] = [
      ['run_shell', { cmd: 'calc' }],
      ['open_app', { name: 'cmd /c calc' }],
      ['open_app', { name: 'powershell' }],
      ['open_url', { url: 'javascript:alert(1)' }],
      ['open_url', { url: 'spotify:' }],
      ['open_url', { url: 'file:///C:/Windows' }],
      ['media', { action: 'shutdown' }],
      ['start_timer', { seconds: 0 }],
      ['start_timer', { seconds: 'x' }],
      ['add_task', { title: '' }],
      ['add_task', { title: 'x'.repeat(201) }],
      ['open_app', null],
    ];
    for (const [name, args] of bad) {
      const res = await runTool(name, args, ctx);
      expect(res.ok, `${name} ${JSON.stringify(args)}`).toBe(false);
      expect(typeof res.error).toBe('string');
    }
    expect(calls).toEqual([]);
    expect(ctx.hooks.startTimer).not.toHaveBeenCalled();
  });
});
