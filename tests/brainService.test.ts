import { describe, it, expect, vi } from 'vitest';
import Module, { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const require = createRequire(import.meta.url);
const origLoad = (Module as any)._load;
(Module as any)._load = function (req: string, ...rest: unknown[]) {
  if (req === 'electron') return { shell: {}, desktopCapturer: {}, clipboard: {}, nativeImage: {}, app: { getPath: () => os.tmpdir() } };
  return origLoad.call(this, req, ...rest);
};

const { createBrainService, splitMood, withAttachments } = require('../electron/brain/service.cjs');
const { getModel } = require('../electron/brain/catalog.cjs');
const { askShu } = require('../electron/services/aiBrain.cjs');

function setup({ installed = ['qwen3-0.6b'], active = 'qwen3-0.6b' } = {}) {
  const modelsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'shu-models-'));
  for (const id of installed) fs.writeFileSync(path.join(modelsDir, getModel(id).file), 'x');
  const data: any = {
    brain: { activeModel: active }, chats: [], memories: [], tasks: [], chatHistory: [], customFunctions: [],
    profile: { userName: 'Zack' }, shu: { personality: 'Você é a Shu.', language: 'pt-BR' }, ai: { mode: 'auto', providers: {} },
  };
  const store = { getAll: () => data, save: vi.fn(), addXp: vi.fn() };
  const events: any[] = [];
  const engine = {
    chat: vi.fn(async (req: any) => {
      req.onToken?.('Oi');
      req.onToken?.('!');
      return { text: 'Oi! [mood:feliz]', aborted: false };
    }),
    abort: vi.fn(),
    unload: vi.fn(),
    probe: vi.fn(async () => ({ gpu: 'vulkan', vramGB: 0 })),
    status: () => ({ loadedModel: null, busy: false }),
  };
  const svc = createBrainService({ store, engine, modelsDir, broadcast: (ch: string, p: any) => events.push([ch, p]), bridge: {}, totalRamGB: 32 });
  return { svc, data, engine, events, modelsDir, store };
}

describe('brain service', () => {
  it('lists the catalog with install state and a recommendation', async () => {
    const { svc } = setup();
    const c = await svc.catalog();
    expect(c).toMatchObject({ ramGB: 32, vramGB: 0, gpu: 'vulkan', activeModel: 'qwen3-0.6b', recommended: 'qwen3-4b' });
    expect(c.models.find((m: any) => m.id === 'qwen3-0.6b').installed).toBe(true);
    expect(c.models.find((m: any) => m.id === 'qwen3-4b').installed).toBe(false);
  });

  it('sends a chat turn, streams it and stores the reply without the mood tag', async () => {
    const { svc, data, events, engine } = setup();
    const chatId = require('../electron/brain/conversations.cjs').createChat(data, { model: 'qwen3-0.6b' }).id;
    const res = await svc.sendChat({ chatId, text: 'oi', think: false, attachments: [{ name: 'nota.txt', text: 'conteúdo' }] });
    expect(res.ok).toBe(true);
    const chat = data.chats[0];
    expect(chat.messages.map((m: any) => m.role)).toEqual(['user', 'assistant']);
    expect(chat.messages[0].text).toContain('nota.txt');
    expect(chat.messages[1]).toMatchObject({ text: 'Oi!', mood: 'feliz', model: 'qwen3-0.6b' });
    expect(events.filter(([c]) => c === 'chat-stream').map(([, p]) => p.kind)).toEqual(['start', 'token', 'token', 'done']);
    expect(engine.chat.mock.calls[0][0].systemPrompt).toContain('Zack');
  });

  it('flags replies that claim an action no tool performed', async () => {
    const { svc, data, engine } = setup({ installed: ['qwen3-4b'], active: 'qwen3-4b' });
    engine.chat.mockResolvedValueOnce({ text: 'Abri o Spotify!', aborted: false });
    const chatId = require('../electron/brain/conversations.cjs').createChat(data, {}).id;
    await svc.sendChat({ chatId, text: 'abre o spotify' });
    expect(data.chats[0].messages[1]).toMatchObject({ text: 'Abri o Spotify!', unverified: true });
  });

  it('small tiers run direct commands without the model; 4B+ use the model', async () => {
    const fastPath = vi.fn(async () => ({ handled: true, reply: 'Timer iniciado: 5 min.', action: { type: 'timer' } }));
    const small = setup();
    const svc = require('../electron/brain/service.cjs').createBrainService({ store: small.store, engine: small.engine, modelsDir: small.modelsDir, broadcast: () => {}, bridge: {}, totalRamGB: 32, fastPath });
    const chatId = require('../electron/brain/conversations.cjs').createChat(small.data, {}).id;
    await svc.sendChat({ chatId, text: 'timer de 5 min' });
    expect(small.engine.chat).not.toHaveBeenCalled();
    expect(small.data.chats[0].messages[1]).toMatchObject({ text: 'Timer iniciado: 5 min.', tools: [{ name: 'timer' }] });

    const big = setup({ installed: ['qwen3-4b'], active: 'qwen3-4b' });
    const svc4 = require('../electron/brain/service.cjs').createBrainService({ store: big.store, engine: big.engine, modelsDir: big.modelsDir, broadcast: () => {}, bridge: {}, totalRamGB: 32, fastPath });
    const id4 = require('../electron/brain/conversations.cjs').createChat(big.data, {}).id;
    fastPath.mockClear();
    await svc4.sendChat({ chatId: id4, text: 'timer de 5 min' });
    expect(fastPath).not.toHaveBeenCalled();
    expect(big.engine.chat).toHaveBeenCalled();
  });

  it('says no-model when nothing is installed', async () => {
    const { svc, data } = setup({ installed: [], active: null as any });
    const chatId = require('../electron/brain/conversations.cjs').createChat(data, {}).id;
    expect(await svc.sendChat({ chatId, text: 'oi' })).toEqual({ ok: false, error: 'no-model' });
    expect(await svc.ask('oi')).toBeNull();
  });

  it('falls back to an installed model when none is marked active', async () => {
    const { svc } = setup({ installed: ['qwen3-1.7b'], active: null as any });
    expect(svc.activeModel()?.id).toBe('qwen3-1.7b');
    expect((await svc.catalog()).activeModel).toBe('qwen3-1.7b');
  });

  it('with nothing chosen, prefers a model that uses tools reliably over the smallest one', async () => {
    const { svc } = setup({ installed: ['qwen3-0.6b', 'qwen3-4b'], active: null as any });
    expect(svc.activeModel()?.id).toBe('qwen3-4b');
  });

  it('deleting the active model switches to another installed one', async () => {
    const { svc, data, modelsDir } = setup({ installed: ['qwen3-0.6b', 'qwen3-4b'], active: 'qwen3-4b' });
    expect(svc.deleteModel('qwen3-4b')).toEqual({ ok: true });
    expect(fs.existsSync(path.join(modelsDir, getModel('qwen3-4b').file))).toBe(false);
    expect(data.brain.activeModel).toBe('qwen3-0.6b');
    expect(svc.setActive('qwen3-4b').ok).toBe(false);
  });
});

describe('askShu prefers the local model', () => {
  it('answers with the local brain and never calls a cloud provider', async () => {
    const { svc, store } = setup();
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const r = await askShu('me conta uma curiosidade', store, { localBrain: svc });
    expect(r.text).toBe('Oi!');
    expect(r.provider).toBe('Qwen3 0.6B');
    expect(r.mood).toBe('happy');
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });
});

describe('helpers', () => {
  it('splitMood keeps only allowed moods', () => {
    expect(splitMood('Pronto. [mood:rindo]')).toEqual({ text: 'Pronto.', mood: 'rindo' });
    expect(splitMood('Pronto. [mood:hackeada]')).toEqual({ text: 'Pronto.', mood: null });
    expect(splitMood('Sem tag')).toEqual({ text: 'Sem tag', mood: null });
    expect(splitMood('Pronto!\n[função: open_app] [mood:feliz]')).toEqual({ text: 'Pronto!', mood: 'feliz' });
  });

  it('withAttachments caps the size', () => {
    const out = withAttachments('olha', [{ name: 'big.txt', text: 'a'.repeat(300 * 1024) }]);
    expect(out.length).toBeLessThan(205 * 1024);
  });
});
