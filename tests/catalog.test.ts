import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { MODELS, getModel, recommendTier, fits, downloadUrl, ramGBFromBytes } = require('../electron/brain/catalog.cjs');

describe('model catalog', () => {
  it('has the six Qwen3 tiers with real checksums', () => {
    expect(MODELS.map((m: any) => m.id)).toEqual([
      'qwen3-0.6b', 'qwen3-1.7b', 'qwen3-4b', 'qwen3-8b', 'qwen3-14b', 'qwen3-30b-a3b',
    ]);
    for (const m of MODELS) {
      expect(m.sha256).toMatch(/^[0-9a-f]{64}$/);
      expect(m.bytes).toBeGreaterThan(100_000_000);
    }
    expect(getModel('qwen3-4b').sha256).toBe('7485fe6f11af29433bc51cab58009521f205840f5b4ae3a32fa7f92e8534fdf5');
    expect(getModel('nope')).toBeNull();
  });

  it('builds official Hugging Face URLs', () => {
    expect(downloadUrl(getModel('qwen3-4b'))).toBe('https://huggingface.co/Qwen/Qwen3-4B-GGUF/resolve/main/Qwen3-4B-Q4_K_M.gguf');
    expect(downloadUrl(getModel('qwen3-30b-a3b'))).toBe('https://huggingface.co/Qwen/Qwen3-30B-A3B-GGUF/resolve/main/Qwen3-30B-A3B-Q4_K_M.gguf');
  });

  it('recommends a tier for the hardware', () => {
    expect(recommendTier({ ramGB: 4 })).toBe('qwen3-0.6b');
    expect(recommendTier({ ramGB: 8 })).toBe('qwen3-1.7b');
    expect(recommendTier({ ramGB: 16 })).toBe('qwen3-4b');
    expect(recommendTier({ ramGB: 16, vramGB: 8 })).toBe('qwen3-8b');
    expect(recommendTier({ ramGB: 32 })).toBe('qwen3-4b');
    expect(recommendTier({ ramGB: 32, vramGB: 12 })).toBe('qwen3-14b');
    expect(recommendTier({ ramGB: 64 })).toBe('qwen3-30b-a3b');
    expect(recommendTier({ ramGB: 2 })).toBe('qwen3-0.6b');
  });

  it('fits: warns but never blocks', () => {
    expect(fits(getModel('qwen3-14b'), { ramGB: 8 })).toBe('too-big');
    expect(fits(getModel('qwen3-4b'), { ramGB: 8 })).toBe('tight');
    expect(fits(getModel('qwen3-4b'), { ramGB: 16 })).toBe('ok');
    expect(fits(getModel('qwen3-14b'), { ramGB: 16, vramGB: 12 })).toBe('ok');
  });

  it('reads OS RAM as the marketed size', () => {
    expect(ramGBFromBytes(31.37 * 1024 ** 3)).toBe(32);
    expect(ramGBFromBytes(15.7 * 1024 ** 3)).toBe(16);
    expect(ramGBFromBytes(7.8 * 1024 ** 3)).toBe(8);
  });
});
