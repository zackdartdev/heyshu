import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { createChat, appendMessage, listChats, deleteChat, getChat, buildSystemPrompt, MAX_CHATS, MAX_MESSAGES } = require('../electron/brain/conversations.cjs');
const { TOOL_SPECS } = require('../electron/brain/tools.cjs');

const base = () => ({
  chats: [] as any[],
  profile: { userName: 'Zack', deviceLabel: 'PC' },
  shu: { personality: 'Você é a Shu.', language: 'pt-BR' },
  memories: Array.from({ length: 30 }, (_, i) => ({ id: `m${i}`, text: `memória ${i}`, category: 'geral' })),
  tasks: [{ title: 'Aberta', done: false }, { title: 'Feita', done: true }],
});

describe('conversations', () => {
  it('titles a chat from the first user message and lists newest first', () => {
    const data = base();
    const a = createChat(data, { model: 'qwen3-4b', think: false }, 1000);
    appendMessage(data, a.id, { role: 'user', text: 'Me ajuda a planejar uma viagem para o Japão em abril com pouco dinheiro' }, 1001);
    appendMessage(data, a.id, { role: 'assistant', text: 'Claro!' }, 1002);
    const b = createChat(data, { model: 'qwen3-4b' }, 2000);
    expect(getChat(data, a.id).title.length).toBeLessThanOrEqual(48);
    expect(getChat(data, a.id).title.startsWith('Me ajuda a planejar')).toBe(true);
    expect(listChats(data).map((c: any) => c.id)).toEqual([b.id, a.id]);
    appendMessage(data, a.id, { role: 'user', text: 'e no verão?' }, 3000);
    expect(listChats(data)[0].id).toBe(a.id);
    expect(getChat(data, a.id).title.startsWith('Me ajuda')).toBe(true);
    expect(deleteChat(data, a.id)).toBe(true);
    expect(deleteChat(data, a.id)).toBe(false);
    expect(appendMessage(data, 'nope', { role: 'user', text: 'x' })).toBeNull();
  });

  it('caps chats and messages', () => {
    const data = base();
    for (let i = 0; i < MAX_CHATS + 5; i++) createChat(data, { model: 'x' }, i);
    expect(data.chats.length).toBe(MAX_CHATS);
    expect(data.chats.some((c: any) => c.createdAt === new Date(0).toISOString())).toBe(false);
    const c = createChat(data, { model: 'x' }, 99999);
    for (let i = 0; i < MAX_MESSAGES + 10; i++) appendMessage(data, c.id, { role: 'user', text: `m${i}` }, 100000 + i);
    expect(getChat(data, c.id).messages.length).toBe(MAX_MESSAGES);
    expect(getChat(data, c.id).messages[0].text).toBe('m10');
  });
});

describe('buildSystemPrompt', () => {
  it('grounds the model in the 20 newest memories and open tasks', () => {
    const p = buildSystemPrompt(base(), { now: new Date('2026-11-29T10:00:00') });
    expect(p).toContain('Zack');
    expect(p).toContain('memória 29');
    expect(p).toContain('memória 10');
    expect(p).not.toContain('memória 9\n');
    expect(p).toContain('Aberta');
    expect(p).not.toContain('Feita');
    expect(p).toMatch(/português do Brasil/);
    // node-llama-cpp documents the functions natively; a second listing made small models narrate them.
    for (const name of Object.keys(TOOL_SPECS)) expect(p).not.toContain(name);
    expect(p).toMatch(/Nunca diga que fez algo sem chamar a função/);
  });

  it('answers in English when the user chose English', () => {
    const data = base();
    data.shu.language = 'en';
    expect(buildSystemPrompt(data, { now: new Date() })).toMatch(/Reply in English/);
  });
});
