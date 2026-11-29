/**
 * Voice model downloads: Whisper, VAD, Piper voices (catalog.cjs) and the shared espeak-ng-data.
 * Big files go through the resumable, SHA-256 verified downloader; espeak-ng-data files are listed
 * from the Hugging Face tree and each one is checked against the hash the tree publishes.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { VOICE_MODELS, modelFiles, modelDir } = require('./catalog.cjs');
const { downloadFile } = require('../brain/downloader.cjs');

const ESPEAK_REPO = 'csukuangfj/vits-piper-pt_BR-faber-medium';

function espeakDir(root) {
  return path.join(root, 'espeak-ng-data');
}

function espeakReady(root) {
  return fs.existsSync(path.join(espeakDir(root), 'phontab')) && fs.existsSync(path.join(espeakDir(root), 'pt_dict'));
}

function isInstalled(id, root) {
  const m = VOICE_MODELS[id];
  if (!m) return false;
  const files = modelFiles(id, root).every((f) => fs.existsSync(f.dest));
  return files && (!m.espeak || espeakReady(root));
}

function gitBlobSha1(buf) {
  return crypto.createHash('sha1').update(`blob ${buf.length}\0`).update(buf).digest('hex');
}

async function downloadEspeak(root, { fetchImpl = fetch, signal } = {}) {
  if (espeakReady(root)) return { ok: true };
  const res = await fetchImpl(`https://huggingface.co/api/models/${ESPEAK_REPO}/tree/main/espeak-ng-data?recursive=true`, { signal });
  if (!res.ok) return { ok: false, error: 'network' };
  const files = (await res.json()).filter((f) => f.type === 'file');
  let next = 0;
  let failure = null;
  await Promise.all(
    Array.from({ length: 8 }, async () => {
      while (next < files.length && !failure) {
        const f = files[next++];
        try {
          const r = await fetchImpl(`https://huggingface.co/${ESPEAK_REPO}/resolve/main/${f.path}`, { signal });
          if (!r.ok) throw new Error('network');
          const buf = Buffer.from(await r.arrayBuffer());
          const ok = f.lfs ? crypto.createHash('sha256').update(buf).digest('hex') === f.lfs.oid : gitBlobSha1(buf) === f.oid;
          if (!ok) throw new Error('checksum');
          const dest = path.join(root, f.path);
          if (!dest.startsWith(espeakDir(root))) throw new Error('checksum'); // never write outside the folder
          fs.mkdirSync(path.dirname(dest), { recursive: true });
          fs.writeFileSync(dest, buf);
        } catch (err) {
          failure = signal?.aborted ? 'aborted' : err.message === 'checksum' ? 'checksum' : 'network';
        }
      }
    }),
  );
  return failure ? { ok: false, error: failure } : { ok: true };
}

/** Downloads every missing file of the given models, reporting overall progress. */
async function downloadModels(ids, root, { onProgress, signal, download = downloadFile, fetchImpl } = {}) {
  const jobs = ids.flatMap((id) => modelFiles(id, root)).filter((f) => !fs.existsSync(f.dest));
  const needEspeak = ids.some((id) => VOICE_MODELS[id]?.espeak) && !espeakReady(root);
  const total = jobs.reduce((n, f) => n + f.bytes, 0) + (needEspeak ? 18_000_000 : 0);
  let done = 0;
  for (const f of jobs) {
    const r = await download({
      url: f.url, dest: f.dest, sha256: f.sha256, bytes: f.bytes, signal,
      onProgress: ({ received }) => onProgress?.({ received: done + received, total }),
    });
    if (!r.ok) return r;
    done += f.bytes;
    onProgress?.({ received: done, total });
  }
  if (needEspeak) {
    const r = await downloadEspeak(root, { fetchImpl, signal });
    if (!r.ok) return r;
  }
  onProgress?.({ received: total, total });
  return { ok: true };
}

function removeModel(id, root) {
  fs.rmSync(modelDir(id, root), { recursive: true, force: true });
}

module.exports = { isInstalled, downloadModels, downloadEspeak, espeakDir, espeakReady, removeModel, gitBlobSha1 };
