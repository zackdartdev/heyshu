/**
 * Utility process for local speech (sherpa-onnx): Whisper ASR, Silero VAD, Piper TTS.
 * Electron forbids external ArrayBuffers in native addons, so every sherpa call that returns
 * samples is asked for a copied buffer (enableExternalBuffer = false).
 *
 * in : config{asr,wake,vad,tts,lang} | transcribe{reqId,samples} | listen-start | listen-feed{samples}
 *      | listen-stop | wake-feed{samples} | tts{reqId,text} | ping{reqId}
 * out: ready | text{reqId,text} | listen-done{text} | wake{text} | audio{reqId,samples,sampleRate}
 *      | error{reqId?,message}
 */
const path = require('path');
const sherpa = require('sherpa-onnx-node');
const { matchesWake } = require('./wake.cjs');

const port = process.parentPort;
const send = (m) => port.postMessage(m);
const SR = 16000;
const WINDOW = 512;

let cfg = null;
let asr = null; // main recognizer (base/small)
let tiny = null; // wake recognizer
let tts = null;
let listenVad = null;
let wakeVad = null;
let listenRest = new Float32Array(0);
let wakeRest = new Float32Array(0);

function whisper(dir, size, lang) {
  return new sherpa.OfflineRecognizer({
    featConfig: { sampleRate: SR, featureDim: 80 },
    modelConfig: {
      whisper: {
        encoder: path.join(dir, `${size}-encoder.int8.onnx`),
        decoder: path.join(dir, `${size}-decoder.int8.onnx`),
        language: lang === 'en' ? 'en' : 'pt',
        task: 'transcribe',
      },
      tokens: path.join(dir, `${size}-tokens.txt`),
      numThreads: 4,
      provider: 'cpu',
      debug: 0,
    },
  });
}

function vad(file, minSilence) {
  return new sherpa.Vad(
    {
      sileroVad: { model: file, threshold: 0.5, minSilenceDuration: minSilence, minSpeechDuration: 0.25, windowSize: WINDOW, maxSpeechDuration: 15 },
      sampleRate: SR,
      numThreads: 1,
      provider: 'cpu',
      debug: 0,
    },
    30,
  );
}

function decode(rec, samples) {
  const stream = rec.createStream();
  stream.acceptWaveform({ sampleRate: SR, samples });
  rec.decode(stream);
  return (rec.getResult(stream).text || '').trim();
}

/** Feeds VAD in WINDOW-sized frames, carrying the remainder over; returns finished segments. */
function feed(v, rest, samples) {
  const all = new Float32Array(rest.length + samples.length);
  all.set(rest);
  all.set(samples, rest.length);
  let i = 0;
  for (; i + WINDOW <= all.length; i += WINDOW) v.acceptWaveform(all.subarray(i, i + WINDOW));
  const segments = [];
  while (!v.isEmpty()) {
    segments.push(v.front(false).samples);
    v.pop();
  }
  return { rest: all.slice(i), segments };
}

function configure(c) {
  cfg = c;
  asr = c.asr ? whisper(c.asr.dir, c.asr.size, c.lang) : null;
  tiny = c.wake ? whisper(c.wake.dir, 'tiny', c.lang) : null;
  listenVad = c.vad ? vad(c.vad, 0.8) : null;
  wakeVad = c.vad && c.wake ? vad(c.vad, 0.4) : null;
  tts = c.tts
    ? new sherpa.OfflineTts({
        model: { vits: { model: c.tts.model, tokens: c.tts.tokens, dataDir: c.tts.espeak, noiseScale: 0.667, noiseScaleW: 0.8, lengthScale: 1 }, numThreads: 2, provider: 'cpu', debug: 0 },
        maxNumSentences: 2,
        numThreads: 2,
      })
    : null;
  send({ type: 'ready', asr: !!asr, wake: !!tiny, vad: !!listenVad, tts: !!tts });
}

port.on('message', (e) => {
  const m = e.data;
  try {
    switch (m.type) {
      case 'config':
        return configure(m);
      case 'transcribe':
        if (!asr) return send({ type: 'error', reqId: m.reqId, message: 'no-asr' });
        return send({ type: 'text', reqId: m.reqId, text: decode(asr, m.samples) });
      case 'listen-start':
        listenRest = new Float32Array(0);
        listenVad?.reset();
        return;
      case 'listen-feed': {
        if (!listenVad || !asr) return;
        const r = feed(listenVad, listenRest, m.samples);
        listenRest = r.rest;
        if (r.segments.length) {
          const text = r.segments.map((s) => decode(asr, s)).join(' ').trim();
          listenVad.reset();
          send({ type: 'listen-done', text });
        }
        return;
      }
      case 'listen-stop': {
        if (!listenVad || !asr) return send({ type: 'listen-done', text: '' });
        listenVad.flush();
        const segs = [];
        while (!listenVad.isEmpty()) { segs.push(listenVad.front(false).samples); listenVad.pop(); }
        listenVad.reset();
        return send({ type: 'listen-done', text: segs.map((s) => decode(asr, s)).join(' ').trim() });
      }
      case 'wake-feed': {
        if (!wakeVad || !tiny) return;
        const r = feed(wakeVad, wakeRest, m.samples);
        wakeRest = r.rest;
        for (const seg of r.segments) {
          if (seg.length > SR * 4) continue; // the wake phrase is short
          const text = decode(tiny, seg);
          if (matchesWake(text).matched) {
            // re-decode with the better model so the command after the phrase is accurate
            send({ type: 'wake', text: asr ? decode(asr, seg) : text });
          }
        }
        return;
      }
      case 'tts': {
        if (!tts) return send({ type: 'error', reqId: m.reqId, message: 'no-tts' });
        const audio = tts.generate({ text: m.text, sid: 0, speed: 1.05, enableExternalBuffer: false });
        return send({ type: 'audio', reqId: m.reqId, samples: audio.samples, sampleRate: audio.sampleRate });
      }
      case 'ping':
        return send({ type: 'pong', reqId: m.reqId });
    }
  } catch (err) {
    send({ type: 'error', reqId: m.reqId, message: String(err?.message || err) });
  }
});
