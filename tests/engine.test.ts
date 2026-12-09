import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRequire } from 'node:module';
import { EventEmitter } from 'node:events';

const require = createRequire(import.meta.url);
const { createEngine } = require('../electron/brain/engine.cjs');

/** Fake utility process that behaves like llmWorker.mjs. */
function fakeWorker(script: (msg: any, w: any) => void) {
  const w: any = new EventEmitter();
  w.sent = [] as any[];
  w.killed = false;
  w.postMessage = (msg: any) => { w.sent.push(msg); queueMicrotask(() => script(msg, w)); };
  w.reply = (msg: any) => w.emit('message', msg);
  w.kill = () => { w.killed = true; w.emit('exit', 0); };
  return w;
}

const defaultScript = (msg: any, w: any) => {
  if (msg.type === 'load') w.reply({ type: 'loaded', path: msg.path });
  if (msg.type === 'chat') {
    w.reply({ type: 'token', requestId: msg.requestId, text: 'Oi' });
    w.reply({ type: 'token', requestId: msg.requestId, text: ' Zack' });
    w.reply({ type: 'done', requestId: msg.requestId, text: 'Oi Zack' });
  }
};

const req = (id: string, extra: any = {}) => ({ requestId: id, modelPath: '/m/a.gguf', contextSize: 4096, messages: [{ role: 'user', text: 'oi' }], systemPrompt: 's', think: false, ...extra });

afterEach(() => vi.useRealTimers());

describe('LLM engine', () => {
  it('loads the model once and streams tokens in order', async () => {
    const workers: any[] = [];
    const engine = createEngine({ spawnWorker: () => { const w = fakeWorker(defaultScript); workers.push(w); return w; }, totalRamGB: 32, runTool: vi.fn() });
    const tokens: string[] = [];
    const r = await engine.chat(req('r1', { onToken: (t: string) => tokens.push(t) }));
    expect(r).toEqual({ text: 'Oi Zack', aborted: false });
    expect(tokens).toEqual(['Oi', ' Zack']);
    await engine.chat(req('r2'));
    expect(workers).toHaveLength(1);
    expect(workers[0].sent.filter((m: any) => m.type === 'load')).toHaveLength(1);
    expect(engine.status()).toEqual({ loadedModel: '/m/a.gguf', busy: false });
  });

  it('round-trips a tool call through runTool', async () => {
    const runTool = vi.fn(async () => ({ ok: true, result: 'Abri spotify.' }));
    const script = (msg: any, w: any) => {
      if (msg.type === 'load') w.reply({ type: 'loaded' });
      if (msg.type === 'chat') w.reply({ type: 'tool', requestId: msg.requestId, callId: 'k1', name: 'open_app', args: { name: 'spotify' } });
      if (msg.type === 'tool-result') w.reply({ type: 'done', requestId: 'r1', text: `ok:${msg.result.result}` });
    };
    const onTool = vi.fn();
    const engine = createEngine({ spawnWorker: () => fakeWorker(script), totalRamGB: 32, runTool });
    const r = await engine.chat(req('r1', { onTool }));
    expect(runTool).toHaveBeenCalledWith('open_app', { name: 'spotify' }, { signal: expect.any(AbortSignal) });
    expect(onTool).toHaveBeenCalledWith({ name: 'open_app', args: { name: 'spotify' }, result: { ok: true, result: 'Abri spotify.' } });
    expect(r.text).toBe('ok:Abri spotify.');
  });

  it('aborts the previous request when a new chat starts', async () => {
    let w: any;
    const script = (msg: any, worker: any) => {
      if (msg.type === 'load') worker.reply({ type: 'loaded' });
      if (msg.type === 'chat' && msg.requestId === 'slow') worker.reply({ type: 'token', requestId: 'slow', text: 'meio' });
      if (msg.type === 'abort') worker.reply({ type: 'done', requestId: msg.requestId, text: 'meio', aborted: true });
      if (msg.type === 'chat' && msg.requestId === 'fast') worker.reply({ type: 'done', requestId: 'fast', text: 'novo' });
    };
    const engine = createEngine({ spawnWorker: () => (w = fakeWorker(script)), totalRamGB: 32, runTool: vi.fn() });
    const slowTokens: string[] = [];
    const slow = engine.chat(req('slow', { onToken: (t: string) => slowTokens.push(t) }));
    await new Promise((r) => setTimeout(r, 5));
    const fast = engine.chat(req('fast'));
    expect(await slow).toEqual({ text: 'meio', aborted: true });
    expect(await fast).toEqual({ text: 'novo', aborted: false });
    const types = w.sent.map((m: any) => `${m.type}:${m.requestId ?? ''}`);
    expect(types.indexOf('abort:slow')).toBeLessThan(types.indexOf('chat:fast'));
    expect(slowTokens).toEqual(['meio']);
  });

  it('unloads after idle on machines under 16 GB, never on 16 GB+', async () => {
    vi.useFakeTimers();
    let small: any;
    const e8 = createEngine({ spawnWorker: () => (small = fakeWorker(defaultScript)), totalRamGB: 8, runTool: vi.fn(), idleMs: 1000 });
    const p = e8.chat(req('a'));
    await vi.runAllTicks();
    await p;
    await vi.advanceTimersByTimeAsync(1001);
    expect(small.killed).toBe(true);
    expect(e8.status().loadedModel).toBeNull();

    let big: any;
    const e16 = createEngine({ spawnWorker: () => (big = fakeWorker(defaultScript)), totalRamGB: 16, runTool: vi.fn(), idleMs: 1000 });
    await e16.chat(req('b'));
    await vi.advanceTimersByTimeAsync(60_000);
    expect(big.killed).toBe(false);
  });

  it('a worker crash rejects the pending chat and the next chat respawns', async () => {
    let n = 0;
    const engine = createEngine({
      spawnWorker: () => {
        n++;
        return fakeWorker(n === 1
          ? (msg: any, w: any) => { if (msg.type === 'load') w.reply({ type: 'loaded' }); if (msg.type === 'chat') w.emit('exit', 1); }
          : defaultScript);
      },
      totalRamGB: 32,
      runTool: vi.fn(),
    });
    await expect(engine.chat(req('x'))).rejects.toThrow(/encerrou/);
    expect(engine.status().loadedModel).toBeNull();
    expect((await engine.chat(req('y'))).text).toBe('Oi Zack');
    expect(n).toBe(2);
  });

  it('surfaces load errors', async () => {
    const engine = createEngine({
      spawnWorker: () => fakeWorker((msg: any, w: any) => { if (msg.type === 'load') w.reply({ type: 'error', requestId: 'load', message: 'arquivo corrompido' }); }),
      totalRamGB: 32,
      runTool: vi.fn(),
    });
    await expect(engine.chat(req('x'))).rejects.toThrow('arquivo corrompido');
  });
});
