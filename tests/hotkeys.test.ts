import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { createCtrlGesture } = require('../electron/voice/hotkeys.cjs');

const CTRL_R = 3613;
const KEY_C = 46;

afterEach(() => vi.useRealTimers());

function setup() {
  vi.useFakeTimers();
  const g = createCtrlGesture({ rightCtrl: CTRL_R });
  const events: string[] = [];
  for (const e of ['dictation-start', 'dictation-stop', 'dictation-cancel', 'command']) g.on(e, () => events.push(e));
  return { g, events };
}

describe('Right Ctrl gestures', () => {
  it('hold starts dictation, release stops it', () => {
    const { g, events } = setup();
    g.keyDown(CTRL_R);
    vi.advanceTimersByTime(300);
    expect(events).toEqual(['dictation-start']);
    g.keyUp(CTRL_R);
    expect(events).toEqual(['dictation-start', 'dictation-stop']);
  });

  it('key repeat while holding does not restart dictation', () => {
    const { g, events } = setup();
    g.keyDown(CTRL_R);
    vi.advanceTimersByTime(300);
    g.keyDown(CTRL_R);
    g.keyDown(CTRL_R);
    g.keyUp(CTRL_R);
    expect(events).toEqual(['dictation-start', 'dictation-stop']);
  });

  it('a double tap is a voice command', () => {
    const { g, events } = setup();
    g.keyDown(CTRL_R); vi.advanceTimersByTime(80); g.keyUp(CTRL_R);
    vi.advanceTimersByTime(120);
    g.keyDown(CTRL_R); vi.advanceTimersByTime(80); g.keyUp(CTRL_R);
    vi.advanceTimersByTime(500);
    expect(events).toEqual(['command']);
  });

  it('a single short tap does nothing; two slow taps do nothing', () => {
    const { g, events } = setup();
    g.keyDown(CTRL_R); vi.advanceTimersByTime(80); g.keyUp(CTRL_R);
    vi.advanceTimersByTime(600);
    g.keyDown(CTRL_R); vi.advanceTimersByTime(80); g.keyUp(CTRL_R);
    vi.advanceTimersByTime(600);
    expect(events).toEqual([]);
  });

  it('other key cancels: Ctrl+C never dictates, and an ongoing dictation is cancelled', () => {
    const { g, events } = setup();
    g.keyDown(CTRL_R); vi.advanceTimersByTime(60); g.keyDown(KEY_C); vi.advanceTimersByTime(400); g.keyUp(KEY_C); g.keyUp(CTRL_R);
    vi.advanceTimersByTime(600);
    expect(events).toEqual([]);

    g.keyDown(CTRL_R); vi.advanceTimersByTime(300); g.keyDown(KEY_C); g.keyUp(KEY_C); g.keyUp(CTRL_R);
    expect(events).toEqual(['dictation-start', 'dictation-cancel']);
  });

  it('a shortcut tap after Ctrl does not count towards a double tap', () => {
    const { g, events } = setup();
    g.keyDown(CTRL_R); vi.advanceTimersByTime(50); g.keyUp(CTRL_R);
    vi.advanceTimersByTime(100);
    g.keyDown(CTRL_R); g.keyDown(KEY_C); g.keyUp(KEY_C); g.keyUp(CTRL_R);
    vi.advanceTimersByTime(600);
    expect(events).toEqual([]);
  });
});
