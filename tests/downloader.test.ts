import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createRequire } from 'node:module';
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { downloadFile } = require('../electron/brain/downloader.cjs');

const BODY = crypto.randomBytes(256 * 1024);
const SHA = crypto.createHash('sha256').update(BODY).digest('hex');
const ranges: string[] = [];
let slow = false;
let server: http.Server;
let base = '';

beforeAll(async () => {
  server = http.createServer((req, res) => {
    if (req.url === '/redirect') {
      res.writeHead(302, { Location: '/file' });
      return res.end();
    }
    const range = req.headers.range as string | undefined;
    ranges.push(range || '');
    let start = 0;
    if (range) start = Number(/bytes=(\d+)-/.exec(range)![1]);
    const chunk = BODY.subarray(start);
    res.writeHead(range ? 206 : 200, { 'Content-Length': chunk.length, ...(range ? { 'Content-Range': `bytes ${start}-${BODY.length - 1}/${BODY.length}` } : {}) });
    if (!slow) return res.end(chunk);
    let i = 0;
    const tick = setInterval(() => {
      if (i >= chunk.length || res.destroyed) { clearInterval(tick); return res.end(); }
      res.write(chunk.subarray(i, i + 8192));
      i += 8192;
    }, 5);
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
  base = `http://127.0.0.1:${(server.address() as any).port}`;
});
afterAll(() => server.close());

const tmp = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'shu-dl-')), 'model.gguf');

describe('downloadFile', () => {
  it('downloads and verifies (following a redirect)', async () => {
    const dest = tmp();
    const progress: number[] = [];
    const res = await downloadFile({ url: `${base}/redirect`, dest, sha256: SHA, bytes: BODY.length, onProgress: (p: any) => progress.push(p.received) });
    expect(res).toEqual({ ok: true, path: dest });
    expect(fs.readFileSync(dest).equals(BODY)).toBe(true);
    expect(fs.existsSync(dest + '.part')).toBe(false);
    expect(progress.at(-1)).toBe(BODY.length);
  });

  it('resumes a partial file', async () => {
    const dest = tmp();
    const half = BODY.length / 2;
    fs.writeFileSync(dest + '.part', BODY.subarray(0, half));
    ranges.length = 0;
    const res = await downloadFile({ url: `${base}/file`, dest, sha256: SHA, bytes: BODY.length });
    expect(res.ok).toBe(true);
    expect(ranges).toEqual([`bytes=${half}-`]);
    expect(fs.readFileSync(dest).equals(BODY)).toBe(true);
  });

  it('deletes on checksum mismatch', async () => {
    const dest = tmp();
    const res = await downloadFile({ url: `${base}/file`, dest, sha256: 'f'.repeat(64), bytes: BODY.length });
    expect(res).toEqual({ ok: false, error: 'checksum' });
    expect(fs.existsSync(dest)).toBe(false);
    expect(fs.existsSync(dest + '.part')).toBe(false);
  });

  it('aborts and keeps the part file for resume', async () => {
    const dest = tmp();
    slow = true;
    const ctrl = new AbortController();
    const p = downloadFile({ url: `${base}/file`, dest, sha256: SHA, bytes: BODY.length, signal: ctrl.signal });
    setTimeout(() => ctrl.abort(), 40);
    const res = await p;
    slow = false;
    expect(res).toEqual({ ok: false, error: 'aborted' });
    expect(fs.existsSync(dest)).toBe(false);
    const part = fs.statSync(dest + '.part').size;
    expect(part).toBeGreaterThan(0);
    expect(part).toBeLessThan(BODY.length);
  });

  it('reports network errors', async () => {
    const res = await downloadFile({ url: 'http://127.0.0.1:1/x', dest: tmp(), sha256: SHA, bytes: 1 });
    expect(res).toEqual({ ok: false, error: 'network' });
  });
});
