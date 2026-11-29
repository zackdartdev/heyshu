/**
 * Manual spike for local speech (not CI).
 *   npx electron scripts/voice-spike.cjs <sample.wav>
 * Downloads Whisper base + small (int8) and Silero VAD into <userData>/voice (same folders the
 * app uses), then transcribes the sample with both and prints text + timing.
 */
const path = require('path');
const fs = require('fs');
const { app } = require('electron');
const { downloadFile } = require('../electron/brain/downloader.cjs');
const { modelFiles, modelDir } = require('../electron/voice/catalog.cjs');

app.setName('HeyShu');

app.whenReady().then(async () => {
  try {
    const wav = process.argv[2];
    const root = path.join(app.getPath('userData'), 'voice');
    for (const id of ['whisper-base', 'whisper-small', 'vad']) {
      for (const f of modelFiles(id, root)) {
        if (fs.existsSync(f.dest)) continue;
        const r = await downloadFile({ url: f.url, dest: f.dest, sha256: f.sha256, bytes: f.bytes });
        console.log('download', f.name, JSON.stringify(r));
        if (!r.ok) throw new Error(`download failed: ${f.name}`);
      }
    }
    const sherpa = require('sherpa-onnx-node');
    const wave = sherpa.readWave(wav, false);
    console.log('wave', wave.sampleRate, (wave.samples.length / wave.sampleRate).toFixed(1) + 's');
    for (const size of ['base', 'small']) {
      const d = modelDir(`whisper-${size}`, root);
      const t0 = Date.now();
      const rec = new sherpa.OfflineRecognizer({
        featConfig: { sampleRate: 16000, featureDim: 80 },
        modelConfig: {
          whisper: { encoder: path.join(d, `${size}-encoder.int8.onnx`), decoder: path.join(d, `${size}-decoder.int8.onnx`), language: 'pt', task: 'transcribe' },
          tokens: path.join(d, `${size}-tokens.txt`),
          numThreads: 4,
          provider: 'cpu',
          debug: 0,
        },
      });
      const loadMs = Date.now() - t0;
      const t1 = Date.now();
      const stream = rec.createStream();
      stream.acceptWaveform({ sampleRate: wave.sampleRate, samples: wave.samples });
      rec.decode(stream);
      console.log(JSON.stringify({ size, loadMs, decodeMs: Date.now() - t1, text: rec.getResult(stream).text }));
    }
  } catch (err) {
    console.log('ERROR', err?.message || err);
  }
  app.exit(0);
});
