/**
 * Manual smoke test of the voice worker in a real utility process (not CI).
 *   npx electron scripts/voice-smoke.cjs <sample.wav> [out.wav]
 * Downloads any missing voice models, then: transcribe, end-of-speech, wake word, TTS.
 */
const path = require('path');
const fs = require('fs');
const { app, utilityProcess } = require('electron');
const { downloadFile } = require('../electron/brain/downloader.cjs');
const { modelFiles, modelDir } = require('../electron/voice/catalog.cjs');

app.setName('HeyShu');

app.whenReady().then(async () => {
  try {
    const [wav, out] = process.argv.slice(2);
    const root = path.join(app.getPath('userData'), 'voice');
    for (const id of ['whisper-base', 'whisper-tiny', 'vad', 'piper-pt_BR-dii']) {
      for (const f of modelFiles(id, root)) {
        if (fs.existsSync(f.dest)) continue;
        const r = await downloadFile({ url: f.url, dest: f.dest, sha256: f.sha256, bytes: f.bytes });
        if (!r.ok) throw new Error(`download ${f.name}: ${r.error}`);
      }
    }
    const sherpa = require('sherpa-onnx-node');
    const samples = sherpa.readWave(wav, false).samples;
    const w = utilityProcess.fork(path.join(__dirname, '../electron/voice/voiceWorker.cjs'), [], { stdio: 'pipe' });
    w.stdout.on('data', (d) => console.log('[worker]', String(d).trim()));
    w.stderr.on('data', (d) => console.log('[worker:err]', String(d).trim()));
    let exited = null;
    w.on('exit', (code) => { exited = code; console.log('worker exit', code); });
    const next = (type) => new Promise((res) => {
      const h = (m) => { if (m.type === type || m.type === 'error') { w.off('message', h); clearInterval(iv); res(m); } };
      const iv = setInterval(() => { if (exited !== null) { clearInterval(iv); res({ type: 'exit', code: exited }); } }, 200);
      w.on('message', h);
    });
    const voice = modelDir('piper-pt_BR-dii', root);
    w.postMessage({
      type: 'config', lang: 'pt-BR',
      asr: { dir: modelDir('whisper-base', root), size: 'base' },
      wake: { dir: modelDir('whisper-tiny', root) },
      vad: path.join(modelDir('vad', root), 'silero_vad.onnx'),
      tts: { model: path.join(voice, 'pt_BR-dii-high.onnx'), tokens: path.join(voice, 'tokens.txt'), espeak: path.join(root, 'espeak-ng-data') },
    });
    console.log('ready', JSON.stringify(await next('ready')));

    let t = Date.now();
    w.postMessage({ type: 'transcribe', reqId: 1, samples });
    console.log('transcribe', Date.now() - t, 'ms', JSON.stringify((await next('text')).text));

    // stream like the mic does: 100 ms chunks, then 1.2 s of silence
    t = Date.now();
    const done = next('listen-done');
    w.postMessage({ type: 'listen-start' });
    for (let i = 0; i < samples.length; i += 1600) w.postMessage({ type: 'listen-feed', samples: samples.slice(i, i + 1600) });
    for (let i = 0; i < 12; i++) w.postMessage({ type: 'listen-feed', samples: new Float32Array(1600) });
    console.log('listen', Date.now() - t, 'ms', JSON.stringify((await done).text));

    t = Date.now();
    const wake = Promise.race([next('wake'), new Promise((r) => setTimeout(() => r({ type: 'timeout' }), 20000))]);
    const firstWords = samples.slice(0, 16000 * 3.2);
    for (let i = 0; i < firstWords.length; i += 1600) w.postMessage({ type: 'wake-feed', samples: firstWords.slice(i, i + 1600) });
    for (let i = 0; i < 12; i++) w.postMessage({ type: 'wake-feed', samples: new Float32Array(1600) });
    console.log('wake', Date.now() - t, 'ms', JSON.stringify(await wake));

    t = Date.now();
    w.postMessage({ type: 'tts', reqId: 2, text: 'Pronto! Abri o Spotify e o timer de cinco minutos já está contando.' });
    const a = await next('audio');
    console.log('tts', Date.now() - t, 'ms', a.type, a.samples ? `${(a.samples.length / a.sampleRate).toFixed(1)}s @${a.sampleRate}` : a.message);
    if (out && a.samples) sherpa.writeWave(out, { samples: a.samples, sampleRate: a.sampleRate });
    w.kill();
  } catch (err) {
    console.log('ERROR', err?.message || err);
  }
  app.exit(0);
});
