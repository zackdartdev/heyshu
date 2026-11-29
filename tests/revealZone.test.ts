import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { nextReveal, HOT_HALF_WIDTH, HOT_DEPTH, HIDE_DELAY_MS } = require('../electron/services/revealZone.cjs');

// island window: 920 wide, centred on a 1920 screen → x 500..1420, notch centre at x=960
const bounds = { x: 500, y: 0, width: 920, height: 560 };
const notch = { x: 353, y: 0, width: 214, height: 54 }; // window coordinates, as sent by the renderer
const base = { bounds, shape: notch, revealed: false, lastInsideAt: 0 };

describe('normal mode: reveal when the mouse approaches the notch', () => {
  it('reveals when the cursor reaches the top centre of the screen', () => {
    expect(nextReveal({ ...base, cursor: { x: 960, y: 2 }, now: 1000 }).revealed).toBe(true);
    expect(nextReveal({ ...base, cursor: { x: 960 + HOT_HALF_WIDTH - 1, y: HOT_DEPTH - 1 }, now: 1000 }).revealed).toBe(true);
  });

  it('stays hidden elsewhere on the screen and on the far top corners', () => {
    expect(nextReveal({ ...base, cursor: { x: 960, y: 300 }, now: 1000 }).revealed).toBe(false);
    expect(nextReveal({ ...base, cursor: { x: 40, y: 0 }, now: 1000 }).revealed).toBe(false);
    expect(nextReveal({ ...base, cursor: { x: 960 + HOT_HALF_WIDTH + 30, y: 0 }, now: 1000 }).revealed).toBe(false);
  });

  it('stays open while the cursor is over the open notch, then hides after a short delay', () => {
    const open = { ...base, revealed: true, lastInsideAt: 1000 };
    const expanded = { x: 195, y: 0, width: 530, height: 236 };
    // over the expanded notch (lower than the hot zone): still open
    expect(nextReveal({ ...open, shape: expanded, cursor: { x: 960, y: 200 }, now: 1200 }).revealed).toBe(true);
    // left the notch: still open until the delay passes, so a quick wobble does not flicker
    const left = nextReveal({ ...open, cursor: { x: 960, y: 400 }, now: 1000 + HIDE_DELAY_MS - 1 });
    expect(left.revealed).toBe(true);
    expect(nextReveal({ ...open, cursor: { x: 960, y: 400 }, now: 1000 + HIDE_DELAY_MS + 1 }).revealed).toBe(false);
  });

  it('works on a second monitor to the left (negative coordinates)', () => {
    const b2 = { x: -1420, y: 0, width: 920, height: 560 };
    expect(nextReveal({ ...base, bounds: b2, cursor: { x: -960, y: 1 }, now: 5 }).revealed).toBe(true);
  });
});
