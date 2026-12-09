/**
 * Voice orchestration in the main process: dictation (Right Ctrl hold), voice command
 * (double tap / Alt+V / wake word) and spoken replies. Hardware and models are injected so the
 * flow is testable: `worker` (voiceWorker client), `mic` (island capture), `paste`, `ask` (askShu).
 */
const { cleanDictation } = require('./cleanup.cjs');
const { matchesWake } = require('./wake.cjs');

const SR = 16000;
const MIN_DICTATION_S = 0.3;
const COMMAND_TIMEOUT_MS = 12000;

function createVoiceService({ worker, mic, paste, ask, notify, speak, settings, timers = { setTimeout, clearTimeout } }) {
  let state = 'idle'; // idle | dictating | listening | transcribing | thinking
  let chunks = [];
  let commandTimer = null;
  let wakeOn = false;

  const lang = () => settings().language || 'pt-BR';
  const set = (s, extra = {}) => {
    state = s;
    notify({ state: s, ...extra });
  };
  const micNeeded = () => wakeOn || state === 'dictating' || state === 'listening';
  const syncMic = () => (micNeeded() ? mic.start() : mic.stop());

  function concat(list) {
    const n = list.reduce((a, c) => a + c.length, 0);
    const out = new Float32Array(n);
    let o = 0;
    for (const c of list) { out.set(c, o); o += c.length; }
    return out;
  }

  /** The user decides about the microphone in the welcome screen (PRIVACY.md section 6). */
  function micRefused() {
    if (settings().micAllowed !== false) return false;
    notify({ state: 'idle', error: 'no-consent' });
    return true;
  }

  function startDictation() {
    if (state !== 'idle' || micRefused()) return false;
    if (!worker.ready().asr) { notify({ state: 'idle', error: 'no-model' }); return false; }
    chunks = [];
    set('dictating');
    syncMic();
    return true;
  }

  function cancelDictation() {
    if (state !== 'dictating') return;
    chunks = [];
    set('idle');
    syncMic();
  }

  async function stopDictation() {
    if (state !== 'dictating') return;
    const samples = concat(chunks);
    chunks = [];
    set('transcribing');
    syncMic();
    try {
      if (samples.length < SR * MIN_DICTATION_S) return set('idle');
      const raw = await worker.transcribe(samples);
      const text = cleanDictation(raw, lang());
      if (text) {
        const res = await paste(text);
        return set('idle', res?.ok === false ? { error: 'paste', text } : { text });
      }
      set('idle', { error: 'empty' });
    } catch (err) {
      set('idle', { error: String(err?.message || err) });
    }
  }

  async function handleCommand(text) {
    const clean = String(text || '').trim();
    if (!clean) return set('idle', { error: 'empty' });
    set('thinking', { text: clean });
    try {
      const reply = await ask(clean);
      set('idle', { text: clean, reply: reply?.text, mood: reply?.mood });
      if (reply?.text && settings().speakReplies) speak(reply.text);
    } catch (err) {
      set('idle', { error: String(err?.message || err) });
    }
  }

  function command() {
    if (state !== 'idle' || micRefused()) return false;
    if (!worker.ready().asr) { notify({ state: 'idle', error: 'no-model' }); return false; }
    set('listening');
    worker.listenStart();
    syncMic();
    commandTimer = timers.setTimeout(() => {
      commandTimer = null;
      if (state === 'listening') worker.listenStop();
    }, COMMAND_TIMEOUT_MS);
    return true;
  }

  /** Worker finished a listening segment (end of speech or timeout). */
  function onListenDone(text) {
    if (state !== 'listening') return;
    if (commandTimer) { timers.clearTimeout(commandTimer); commandTimer = null; }
    state = 'transcribing';
    syncMic();
    handleCommand(text);
  }

  /** Worker heard the wake phrase; `text` is the whole segment ("Ei Shu, abre o Spotify"). */
  function onWake(text) {
    if (state !== 'idle' || !wakeOn) return;
    const m = matchesWake(text);
    const rest = m.matched ? m.rest : '';
    if (rest.replace(/[^\p{L}\p{N}]/gu, '').length >= 3) {
      state = 'transcribing';
      notify({ state: 'woke' });
      handleCommand(rest);
    } else {
      notify({ state: 'woke' });
      command();
    }
  }

  function onPcm(samples) {
    if (state === 'dictating') chunks.push(samples);
    else if (state === 'listening') worker.listenFeed(samples);
    else if (state === 'idle' && wakeOn) worker.wakeFeed(samples);
  }

  function onMicError(message) {
    if (commandTimer) { timers.clearTimeout(commandTimer); commandTimer = null; }
    chunks = [];
    wakeOn = false;
    mic.stop();
    set('idle', { error: 'mic', detail: message });
  }

  function setWake(on) {
    if (settings().micAllowed === false) cancelDictation(); // permission withdrawn: close it now
    wakeOn = !!on && !!worker.ready().wake && settings().micAllowed !== false;
    syncMic();
    return wakeOn;
  }

  return { startDictation, stopDictation, cancelDictation, command, onListenDone, onWake, onPcm, onMicError, setWake, state: () => state, handleCommand };
}

module.exports = { createVoiceService, COMMAND_TIMEOUT_MS };
