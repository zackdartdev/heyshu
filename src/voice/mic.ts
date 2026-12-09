/**
 * Microphone capture for local speech. Opened only when main asks (dictation, command, wake word):
 * 16 kHz mono Float32 in 100 ms chunks, sent to main over IPC. Audio never touches the disk.
 */
const WORKLET = `
class ShuPcm extends AudioWorkletProcessor {
  constructor() { super(); this.buf = new Float32Array(1600); this.n = 0; }
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (ch) {
      for (let i = 0; i < ch.length; i++) {
        this.buf[this.n++] = ch[i];
        if (this.n === this.buf.length) { this.port.postMessage(this.buf.slice(0)); this.n = 0; }
      }
    }
    return true;
  }
}
registerProcessor('shu-pcm', ShuPcm);
`;

/** Smoothed RMS of the latest mic chunk (0..~0.3), read by the island's live waveform. */
export const micLevel = { value: 0 };

let ctx: AudioContext | null = null;
let stream: MediaStream | null = null;
let node: AudioWorkletNode | null = null;
let starting: Promise<void> | null = null;

export async function startMic(onChunk: (samples: Float32Array) => void): Promise<void> {
  if (ctx || starting) return starting ?? undefined;
  starting = (async () => {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
    ctx = new AudioContext({ sampleRate: 16000 });
    const url = URL.createObjectURL(new Blob([WORKLET], { type: 'application/javascript' }));
    await ctx.audioWorklet.addModule(url);
    URL.revokeObjectURL(url);
    const source = ctx.createMediaStreamSource(stream);
    node = new AudioWorkletNode(ctx, 'shu-pcm');
    node.port.onmessage = (e) => {
      const chunk = e.data as Float32Array;
      let sum = 0;
      for (let i = 0; i < chunk.length; i += 4) sum += chunk[i] * chunk[i];
      micLevel.value = Math.sqrt(sum / (chunk.length / 4));
      onChunk(chunk);
    };
    source.connect(node);
  })();
  try {
    await starting;
  } catch (err) {
    stopMic();
    throw err;
  } finally {
    starting = null;
  }
}

export function stopMic() {
  micLevel.value = 0;
  node?.port.close();
  node?.disconnect();
  stream?.getTracks().forEach((t) => t.stop());
  ctx?.close().catch(() => {});
  node = null;
  stream = null;
  ctx = null;
}

let playCtx: AudioContext | null = null;

/** Plays Piper audio sent by main. Resolves when playback ends. */
export function playSamples(samples: Float32Array, sampleRate: number): Promise<void> {
  playCtx = playCtx || new AudioContext();
  const buffer = playCtx.createBuffer(1, samples.length, sampleRate);
  buffer.copyToChannel(new Float32Array(samples), 0);
  const src = playCtx.createBufferSource();
  src.buffer = buffer;
  src.connect(playCtx.destination);
  return new Promise((resolve) => {
    src.onended = () => resolve();
    src.start();
  });
}

/** System voice fallback, preferring a female voice for the language (e.g. Microsoft Maria). */
export function saySystem(text: string, lang = 'pt-BR'): Promise<void> {
  return new Promise((resolve) => {
    if (!('speechSynthesis' in window)) return resolve();
    const voices = window.speechSynthesis.getVoices();
    const want = lang === 'en' ? 'en' : 'pt';
    const voice =
      voices.find((v) => v.lang.toLowerCase().startsWith(want) && /maria|francisca|zira|aria|jenny|female|feminina/i.test(v.name)) ||
      voices.find((v) => v.lang.toLowerCase().startsWith(want));
    const u = new SpeechSynthesisUtterance(text);
    u.lang = lang === 'en' ? 'en-US' : 'pt-BR';
    if (voice) u.voice = voice;
    u.rate = 1.05;
    u.onend = () => resolve();
    u.onerror = () => resolve();
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(u);
  });
}
