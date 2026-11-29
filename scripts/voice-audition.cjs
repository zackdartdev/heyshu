/**
 * Manual voice audition (not CI): synthesises the same sentence with each PT-BR Piper voice,
 * writes WAVs next to <outDir> and prints duration and median pitch (F0) to tell voices apart.
 *   npx electron scripts/voice-audition.cjs <outDir>
 */
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { app } = require('electron');
const { downloadFile } = require('../electron/brain/downloader.cjs');

app.setName('HeyShu');

const VOICES = {
  faber: { repo: 'csukuangfj/vits-piper-pt_BR-faber-medium', model: 'pt_BR-faber-medium.onnx', sha: '39fb6b580d6d40a3230b7a9d0851d282074537b9694892b5b3cd90ff87c6cbb3', bytes: 63201428 },
  dii: { repo: 'csukuangfj/vits-piper-pt_BR-dii-high', model: 'pt_BR-dii-high.onnx', sha: '0238b83d2c6f4a6690a256303cccd34e35aa28f1ee08cb53af6addb70c0401a7', bytes: 63511201 },
  miro: { repo: 'csukuangfj/vits-piper-pt_BR-miro-high', model: 'pt_BR-miro-high.onnx', sha: '8e5d0cc2b9f7b90256aeab20205771a42811f23bcba6bd2c7270a65c681996fa', bytes: 63511201 },
};
const TEXT = 'Bom dia. Seus três compromissos de hoje estão na agenda, e o primeiro começa às dez. Quer que eu abra o Spotify enquanto isso?';

const gitSha1 = (buf) => crypto.createHash('sha1').update(`blob ${buf.length}\0`).update(buf).digest('hex');

async function fetchBuf(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  return Buffer.from(await r.arrayBuffer());
}

/** espeak-ng-data: listed from the repo tree, each file checked against its git blob hash. */
async function ensureEspeak(root) {
  const dir = path.join(root, 'espeak-ng-data');
  if (fs.existsSync(path.join(dir, 'phontab'))) return dir;
  const list = await (await fetch('https://huggingface.co/api/models/csukuangfj/vits-piper-pt_BR-faber-medium/tree/main/espeak-ng-data?recursive=true')).json();
  const files = list.filter((f) => f.type === 'file');
  let i = 0;
  await Promise.all(Array.from({ length: 8 }, async () => {
    while (i < files.length) {
      const f = files[i++];
      const buf = await fetchBuf(`https://huggingface.co/csukuangfj/vits-piper-pt_BR-faber-medium/resolve/main/${f.path}`);
      const ok = f.lfs ? crypto.createHash('sha256').update(buf).digest('hex') === f.lfs.oid : gitSha1(buf) === f.oid;
      if (!ok) throw new Error(`hash mismatch ${f.path}`);
      const dest = path.join(root, f.path);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.writeFileSync(dest, buf);
    }
  }));
  console.log('espeak-ng-data', files.length, 'files');
  return dir;
}

/** Median F0 by autocorrelation over voiced 40 ms frames. */
function medianPitch(samples, sr) {
  const frame = Math.round(sr * 0.04);
  const minLag = Math.round(sr / 400), maxLag = Math.round(sr / 70);
  const f0s = [];
  for (let s = 0; s + frame + maxLag < samples.length; s += frame) {
    let energy = 0;
    for (let i = 0; i < frame; i++) energy += samples[s + i] ** 2;
    if (energy / frame < 1e-4) continue;
    let best = 0, bestLag = 0;
    for (let lag = minLag; lag <= maxLag; lag++) {
      let c = 0;
      for (let i = 0; i < frame; i++) c += samples[s + i] * samples[s + i + lag];
      if (c > best) { best = c; bestLag = lag; }
    }
    if (bestLag && best / energy > 0.5) f0s.push(sr / bestLag);
  }
  f0s.sort((a, b) => a - b);
  return Math.round(f0s[Math.floor(f0s.length / 2)] || 0);
}

app.whenReady().then(async () => {
  try {
    const outDir = process.argv[2];
    const root = path.join(app.getPath('userData'), 'voice');
    const espeak = await ensureEspeak(root);
    const sherpa = require('sherpa-onnx-node');
    for (const [name, v] of Object.entries(VOICES)) {
      const dir = path.join(root, `piper-pt_BR-${name}`);
      const model = path.join(dir, v.model);
      if (!fs.existsSync(model)) {
        const r = await downloadFile({ url: `https://huggingface.co/${v.repo}/resolve/main/${v.model}`, dest: model, sha256: v.sha, bytes: v.bytes });
        if (!r.ok) throw new Error(`download ${v.model}: ${r.error}`);
      }
      const tokens = path.join(dir, 'tokens.txt');
      if (!fs.existsSync(tokens)) {
        const buf = await fetchBuf(`https://huggingface.co/${v.repo}/resolve/main/tokens.txt`);
        fs.writeFileSync(tokens, buf);
        console.log('pin', name, 'tokens.txt', buf.length, crypto.createHash('sha256').update(buf).digest('hex'));
      }
      const tts = new sherpa.OfflineTts({
        model: { vits: { model, tokens, dataDir: espeak, noiseScale: 0.667, noiseScaleW: 0.8, lengthScale: 1 }, numThreads: 2, provider: 'cpu', debug: 0 },
        maxNumSentences: 2,
      });
      const t0 = Date.now();
      const audio = tts.generate({ text: TEXT, sid: 0, speed: 1, enableExternalBuffer: false });
      const ms = Date.now() - t0;
      const wav = path.join(outDir, `voz-${name}.wav`);
      sherpa.writeWave(wav, { samples: audio.samples, sampleRate: audio.sampleRate });
      console.log(JSON.stringify({ name, ms, seconds: +(audio.samples.length / audio.sampleRate).toFixed(1), f0: medianPitch(audio.samples, audio.sampleRate), wav }));
    }
  } catch (err) {
    console.log('ERROR', err?.message || err);
  }
  app.exit(0);
});
