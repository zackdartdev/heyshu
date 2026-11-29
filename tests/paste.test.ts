import { describe, it, expect, vi } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { pasteText } = require('../electron/voice/paste.cjs');

function fakeClipboard(initial = 'texto do usuário') {
  let value = initial;
  return { readText: () => value, writeText: (v: string) => { value = v; }, get value() { return value; } };
}

describe('pasteText', () => {
  it('pastes the text and restores the clipboard afterwards', async () => {
    const clipboard = fakeClipboard();
    const seen: string[] = [];
    const res = await pasteText('Olá, mundo.', { clipboard, sendPaste: () => seen.push(clipboard.readText()), wait: async () => {} });
    expect(res).toEqual({ ok: true });
    expect(seen).toEqual(['Olá, mundo.']);
    expect(clipboard.value).toBe('texto do usuário');
  });

  it('restores clipboard even when sending the paste fails', async () => {
    const clipboard = fakeClipboard();
    const res = await pasteText('x', { clipboard, sendPaste: () => { throw new Error('sem foco'); }, wait: async () => {} });
    expect(res.ok).toBe(false);
    expect(clipboard.value).toBe('texto do usuário');
  });

  it('does nothing for empty text', async () => {
    const clipboard = fakeClipboard();
    const sendPaste = vi.fn();
    expect(await pasteText('  ', { clipboard, sendPaste, wait: async () => {} })).toEqual({ ok: false, empty: true });
    expect(sendPaste).not.toHaveBeenCalled();
    expect(clipboard.value).toBe('texto do usuário');
  });
});
