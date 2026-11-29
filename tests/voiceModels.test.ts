import { describe, it, expect, vi } from 'vitest';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';

const require = createRequire(import.meta.url);
const { isInstalled, downloadModels, downloadEspeak, gitBlobSha1 } = require('../electron/voice/models.cjs');
const { modelFiles } = require('../electron/voice/catalog.cjs');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'shu-voice-'));

function fakeTree(files: Record<string, Buffer>, { corrupt = '' } = {}) {
  return vi.fn(async (url: string) => {
    if (url.includes('/api/models/')) {
      return new Response(JSON.stringify(Object.entries(files).map(([p, b]) => ({ type: 'file', path: `espeak-ng-data/${p}`, oid: gitBlobSha1(b) }))), { status: 200 });
    }
    const name = url.split('espeak-ng-data/')[1];
    const body = name === corrupt ? Buffer.from('tampered') : files[name];
    return new Response(body, { status: 200 });
  });
}

describe('voice models', () => {
  it('git blob sha1 matches git', () => {
    expect(gitBlobSha1(Buffer.from('hello\n'))).toBe('ce013625030ba8dba906f756967f9e9ca394464a');
  });

  it('downloads espeak-ng-data and verifies every file', async () => {
    const root = tmp();
    const files = { phontab: Buffer.from('p'), pt_dict: Buffer.from('dict'), 'voices/x': Buffer.from('v') };
    expect(await downloadEspeak(root, { fetchImpl: fakeTree(files) })).toEqual({ ok: true });
    expect(fs.readFileSync(path.join(root, 'espeak-ng-data', 'voices', 'x'), 'utf8')).toBe('v');
  });

  it('rejects a tampered espeak file', async () => {
    const root = tmp();
    const files = { phontab: Buffer.from('p'), pt_dict: Buffer.from('dict') };
    expect(await downloadEspeak(root, { fetchImpl: fakeTree(files, { corrupt: 'pt_dict' }) })).toEqual({ ok: false, error: 'checksum' });
  });

  it('a Piper voice counts as installed only with espeak-ng-data', async () => {
    const root = tmp();
    for (const f of modelFiles('piper-pt_BR-dii', root)) {
      fs.mkdirSync(path.dirname(f.dest), { recursive: true });
      fs.writeFileSync(f.dest, 'x');
    }
    expect(isInstalled('piper-pt_BR-dii', root)).toBe(false);
    await downloadEspeak(root, { fetchImpl: fakeTree({ phontab: Buffer.from('p'), pt_dict: Buffer.from('d') }) });
    expect(isInstalled('piper-pt_BR-dii', root)).toBe(true);
  });

  it('downloads missing model files with overall progress and stops on the first failure', async () => {
    const root = tmp();
    const seen: number[] = [];
    const download = vi.fn(async ({ dest }: any) => { fs.mkdirSync(path.dirname(dest), { recursive: true }); fs.writeFileSync(dest, 'x'); return { ok: true, path: dest }; });
    expect(await downloadModels(['vad', 'whisper-base'], root, { download, onProgress: (p: any) => seen.push(p.received) })).toEqual({ ok: true });
    expect(download).toHaveBeenCalledTimes(4);
    expect(isInstalled('whisper-base', root)).toBe(true);
    expect(seen.at(-1)).toBeGreaterThan(0);

    const failing = vi.fn(async () => ({ ok: false, error: 'network' }));
    expect(await downloadModels(['whisper-small'], tmp(), { download: failing })).toEqual({ ok: false, error: 'network' });
    expect(failing).toHaveBeenCalledTimes(1);
    void crypto;
  });
});
