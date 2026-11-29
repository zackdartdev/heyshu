/**
 * Main-process client for voiceWorker.cjs: spawns the utility process, configures it from the
 * installed models, and turns its messages into promises (transcribe, tts) and callbacks
 * (listen-done, wake). Respawns on the next request if the worker dies.
 */
const path = require('path');
const { modelDir, asrForRam, voiceFor, VOICE_MODELS } = require('./catalog.cjs');
const { isInstalled, espeakDir } = require('./models.cjs');

function createVoiceWorkerClient({ fork, root, ramGB, settings, onListenDone, onWake, log = () => {} }) {
  let worker = null;
  let ready = { asr: false, wake: false, vad: false, tts: false };
  let seq = 0;
  const pending = new Map();

  function config() {
    const s = settings();
    const asrId = [asrForRam(ramGB), 'whisper-base', 'whisper-small'].find((id) => isInstalled(id, root));
    const voiceId = [s.voice, voiceFor(s.language)].find((id) => id && VOICE_MODELS[id] && isInstalled(id, root));
    const vad = isInstalled('vad', root) ? path.join(modelDir('vad', root), 'silero_vad.onnx') : null;
    return {
      type: 'config',
      lang: s.language || 'pt-BR',
      asr: asrId && vad ? { dir: modelDir(asrId, root), size: asrId.replace('whisper-', '') } : null,
      wake: s.wakeWord && vad && isInstalled('whisper-tiny', root) ? { dir: modelDir('whisper-tiny', root) } : null,
      vad,
      tts: voiceId
        ? { model: path.join(modelDir(voiceId, root), VOICE_MODELS[voiceId].model), tokens: path.join(modelDir(voiceId, root), 'tokens.txt'), espeak: espeakDir(root) }
        : null,
    };
  }

  function spawn() {
    worker = fork();
    worker.on('message', (m) => {
      if (m.type === 'ready') { ready = { asr: m.asr, wake: m.wake, vad: m.vad, tts: m.tts }; return; }
      if (m.type === 'listen-done') return onListenDone(m.text);
      if (m.type === 'wake') return onWake(m.text);
      const p = pending.get(m.reqId);
      if (!p) { if (m.type === 'error') log('[voice]', m.message); return; }
      pending.delete(m.reqId);
      if (m.type === 'error') p.reject(new Error(m.message));
      else p.resolve(m);
    });
    worker.on('exit', () => {
      worker = null;
      const c = config();
      ready = { asr: !!c.asr, wake: !!c.wake, vad: !!c.vad, tts: !!c.tts };
      for (const [, p] of pending) p.reject(new Error('worker-exit'));
      pending.clear();
    });
    worker.postMessage(config());
  }

  /** (Re)loads the models, e.g. after a download or a settings change. */
  function reload() {
    const c = config();
    // optimistic until the worker confirms, so the UI does not flicker
    ready = { asr: !!c.asr, wake: !!c.wake, vad: !!c.vad, tts: !!c.tts };
    // Models load on first use (spec §13.7: Whisper loads on demand), unless the wake word needs them now.
    if (worker) worker.postMessage(c);
    else if (c.wake) spawn();
    return ready;
  }

  const post = (m) => { if (!worker) spawn(); worker.postMessage(m); };
  const request = (m) => new Promise((resolve, reject) => {
    const reqId = ++seq;
    pending.set(reqId, { resolve, reject });
    post({ ...m, reqId });
  });

  return {
    reload,
    ready: () => ready,
    transcribe: async (samples) => (await request({ type: 'transcribe', samples })).text,
    tts: (text) => request({ type: 'tts', text }),
    listenStart: () => post({ type: 'listen-start' }),
    listenFeed: (samples) => post({ type: 'listen-feed', samples }),
    listenStop: () => post({ type: 'listen-stop' }),
    wakeFeed: (samples) => post({ type: 'wake-feed', samples }),
    kill: () => worker?.kill(),
  };
}

module.exports = { createVoiceWorkerClient };
