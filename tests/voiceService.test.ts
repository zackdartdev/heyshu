import { describe, it, expect, vi } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { createVoiceService, COMMAND_TIMEOUT_MS } = require('../electron/voice/service.cjs');

function setup({ asr = true, wake = true, transcript = 'é então vírgula tudo certo ponto final', reply = { text: 'Abri o Spotify.', mood: 'happy' }, micAllowed = true } = {}) {
  const events: any[] = [];
  let micOn = false;
  const mic = { start: vi.fn(() => { micOn = true; }), stop: vi.fn(() => { micOn = false; }) };
  const worker = {
    ready: () => ({ asr, wake }),
    transcribe: vi.fn(async () => transcript),
    listenStart: vi.fn(),
    listenFeed: vi.fn(),
    listenStop: vi.fn(),
    wakeFeed: vi.fn(),
  };
  const paste = vi.fn(async () => ({ ok: true }));
  const ask = vi.fn(async () => reply);
  const speak = vi.fn();
  const timers = { setTimeout: vi.fn((fn: any, ms: number) => ({ fn, ms })), clearTimeout: vi.fn() };
  const svc = createVoiceService({ worker, mic, paste, ask, speak, notify: (e: any) => events.push(e), settings: () => ({ language: 'pt-BR', speakReplies: true, micAllowed }), timers });
  const second = new Float32Array(16000).fill(0.1);
  return { svc, events, mic, worker, paste, ask, speak, timers, second, micOn: () => micOn };
}

describe('voice service', () => {
  it('dictation: records, transcribes, cleans and pastes; the mic is open only while dictating', async () => {
    const { svc, events, paste, second, micOn } = setup();
    expect(svc.startDictation()).toBe(true);
    expect(micOn()).toBe(true);
    svc.onPcm(second);
    await svc.stopDictation();
    expect(micOn()).toBe(false);
    expect(paste).toHaveBeenCalledWith('Então, tudo certo.');
    expect(events.map((e) => e.state)).toEqual(['dictating', 'transcribing', 'idle']);
    expect(events.at(-1).text).toBe('Então, tudo certo.');
  });

  it('a too-short dictation is dropped without transcribing', async () => {
    const { svc, worker, paste } = setup();
    svc.startDictation();
    svc.onPcm(new Float32Array(800));
    await svc.stopDictation();
    expect(worker.transcribe).not.toHaveBeenCalled();
    expect(paste).not.toHaveBeenCalled();
  });

  it('cancelled dictation (Ctrl+C) pastes nothing', async () => {
    const { svc, paste, second, micOn } = setup();
    svc.startDictation();
    svc.onPcm(second);
    svc.cancelDictation();
    await svc.stopDictation();
    expect(paste).not.toHaveBeenCalled();
    expect(micOn()).toBe(false);
  });

  it('command: listens, asks Shu and speaks the reply', async () => {
    const { svc, events, worker, ask, speak, second } = setup();
    expect(svc.command()).toBe(true);
    svc.onPcm(second);
    expect(worker.listenFeed).toHaveBeenCalledWith(second);
    svc.onListenDone('abre o spotify');
    await vi.waitFor(() => expect(speak).toHaveBeenCalledWith('Abri o Spotify.'));
    expect(ask).toHaveBeenCalledWith('abre o spotify');
    expect(events.map((e) => e.state)).toEqual(['listening', 'thinking', 'idle']);
    expect(events.at(-1)).toMatchObject({ reply: 'Abri o Spotify.', mood: 'happy' });
  });

  it('a command stops listening after the timeout', () => {
    const { svc, worker, timers } = setup();
    svc.command();
    const [{ fn, ms }] = timers.setTimeout.mock.results.map((r: any) => r.value);
    expect(ms).toBe(COMMAND_TIMEOUT_MS);
    fn();
    expect(worker.listenStop).toHaveBeenCalled();
  });

  it('ignores presses while busy', async () => {
    const { svc, worker, second } = setup();
    svc.startDictation();
    expect(svc.command()).toBe(false);
    expect(svc.startDictation()).toBe(false);
    svc.onPcm(second);
    const p = svc.stopDictation();
    expect(svc.startDictation()).toBe(false); // still transcribing
    await p;
    expect(worker.transcribe).toHaveBeenCalledTimes(1);
  });

  it('mic error resets to idle, closes the mic and turns the wake word off', () => {
    const { svc, events, mic } = setup();
    svc.setWake(true);
    svc.startDictation();
    svc.onMicError('NotAllowedError');
    expect(svc.state()).toBe('idle');
    expect(mic.stop).toHaveBeenCalled();
    expect(events.at(-1)).toMatchObject({ state: 'idle', error: 'mic' });
    svc.onPcm(new Float32Array(10));
  });

  it('wake word with a command runs it directly; alone it starts listening', async () => {
    const { svc, ask, worker, events } = setup();
    expect(svc.setWake(true)).toBe(true);
    svc.onPcm(new Float32Array(160));
    expect(worker.wakeFeed).toHaveBeenCalled();
    svc.onWake('Ei Shu, abre o Spotify');
    await vi.waitFor(() => expect(ask).toHaveBeenCalledWith('abre o Spotify'));
    await vi.waitFor(() => expect(svc.state()).toBe('idle'));
    svc.onWake('Eixo.');
    expect(svc.state()).toBe('listening');
    expect(events.some((e) => e.state === 'woke')).toBe(true);
  });

  it('without consent the microphone never opens', () => {
    const { svc, events, mic } = setup({ micAllowed: false });
    expect(svc.startDictation()).toBe(false);
    expect(svc.command()).toBe(false);
    expect(svc.setWake(true)).toBe(false);
    expect(mic.start).not.toHaveBeenCalled();
    expect(events[0]).toMatchObject({ error: 'no-consent' });
  });

  it('without models it explains instead of opening the mic', () => {
    const { svc, events, mic } = setup({ asr: false, wake: false });
    expect(svc.startDictation()).toBe(false);
    expect(svc.command()).toBe(false);
    expect(svc.setWake(true)).toBe(false);
    expect(mic.start).not.toHaveBeenCalled();
    expect(events[0]).toMatchObject({ error: 'no-model' });
  });
});
