/**
 * Local speech models (official sherpa-onnx conversions on Hugging Face, Apache-2.0 / MIT).
 * Every file is pinned by size and SHA-256 and downloaded with brain/downloader.cjs.
 * Piper voices also need espeak-ng-data (355 files, 18 MB, shared by all voices): listed from the
 * repo tree and each file checked against the hash Hugging Face publishes for it (models.cjs).
 * sherpa-onnx-node stays on 1.13.x: 2.x dropped the eSpeak frontend, so Portuguese Piper voices
 * cannot be phonemized there.
 */
const path = require('path');

const TOKENS = { bytes: 816730, sha256: 'b34b360dbb493e781e479794586d661700670d65564001f23024971d1f2fa126' };

const VOICE_MODELS = {
  'whisper-tiny': {
    label: 'Whisper tiny (palavra de ativação)',
    repo: 'csukuangfj/sherpa-onnx-whisper-tiny',
    files: [
      { name: 'tiny-encoder.int8.onnx', bytes: 12937772, sha256: 'd24fb083ae3b1041fc24e97971d60e280c9342201fbb67b0ab428a8b4a51a434' },
      { name: 'tiny-decoder.int8.onnx', bytes: 89855401, sha256: 'd2fece8dd42771f1df975c6c0445770d0c292bf7547c2cae04a6c0cc57540925' },
      { name: 'tiny-tokens.txt', ...TOKENS },
    ],
  },
  'whisper-base': {
    label: 'Whisper base',
    repo: 'csukuangfj/sherpa-onnx-whisper-base',
    files: [
      { name: 'base-encoder.int8.onnx', bytes: 29120534, sha256: '0b8fb1304b6109976038efff5ace81720e00386f3ff6b54ee8c75291ca0a1e11' },
      { name: 'base-decoder.int8.onnx', bytes: 130672026, sha256: '9759d217388a01b3a4c7c15533201067b48ae819c4daafc8624e64b9409dc02d' },
      { name: 'base-tokens.txt', ...TOKENS },
    ],
  },
  'whisper-small': {
    label: 'Whisper small',
    repo: 'csukuangfj/sherpa-onnx-whisper-small',
    files: [
      { name: 'small-encoder.int8.onnx', bytes: 112442483, sha256: '4cbe7b22fa9026b843b60a68640c747de05bafb1a11b57edc0e66c232d9f33a9' },
      { name: 'small-decoder.int8.onnx', bytes: 262226114, sha256: 'acad50b5c782696e91b55914cc5ab4f756f1532f76e22aa6fc615f39fb69a8ee' },
      { name: 'small-tokens.txt', ...TOKENS },
    ],
  },
  vad: {
    label: 'Silero VAD',
    repo: 'csukuangfj/vad',
    files: [{ name: 'silero_vad.onnx', bytes: 1807522, sha256: 'a35ebf52fd3ce5f1469b2a36158dba761bc47b973ea3382b3186ca15b1f5af28' }],
  },
  // Female PT-BR voice (median pitch 195 Hz in scripts/voice-audition.cjs); the default for Portuguese.
  'piper-pt_BR-dii': {
    label: 'Dii (feminina, português)',
    repo: 'csukuangfj/vits-piper-pt_BR-dii-high',
    espeak: true,
    model: 'pt_BR-dii-high.onnx',
    files: [
      { name: 'pt_BR-dii-high.onnx', bytes: 63511201, sha256: '0238b83d2c6f4a6690a256303cccd34e35aa28f1ee08cb53af6addb70c0401a7' },
      { name: 'tokens.txt', bytes: 954, sha256: '620e1aecf1a68fea3ba5850d137b0138fa2037c9b372dad13b95a2a215d0849a' },
    ],
  },
  'piper-pt_BR-faber': {
    label: 'Faber (masculina, português)',
    repo: 'csukuangfj/vits-piper-pt_BR-faber-medium',
    espeak: true,
    model: 'pt_BR-faber-medium.onnx',
    files: [
      { name: 'pt_BR-faber-medium.onnx', bytes: 63201428, sha256: '39fb6b580d6d40a3230b7a9d0851d282074537b9694892b5b3cd90ff87c6cbb3' },
      { name: 'tokens.txt', bytes: 907, sha256: '2619c1a9de1bcf928162f40c583caf39368cfd6b2340c7bcad51dc634411ec36' },
    ],
  },
  // Deep male PT-BR voice (median pitch 97 Hz), for a more "movie AI butler" feel.
  'piper-pt_BR-miro': {
    label: 'Miro (masculina grave, português)',
    repo: 'csukuangfj/vits-piper-pt_BR-miro-high',
    espeak: true,
    model: 'pt_BR-miro-high.onnx',
    files: [
      { name: 'pt_BR-miro-high.onnx', bytes: 63511201, sha256: '8e5d0cc2b9f7b90256aeab20205771a42811f23bcba6bd2c7270a65c681996fa' },
      { name: 'tokens.txt', bytes: 954, sha256: '620e1aecf1a68fea3ba5850d137b0138fa2037c9b372dad13b95a2a215d0849a' },
    ],
  },
  'piper-en_US-amy': {
    label: 'Amy (female, English)',
    repo: 'csukuangfj/vits-piper-en_US-amy-medium',
    espeak: true,
    model: 'en_US-amy-medium.onnx',
    files: [
      { name: 'en_US-amy-medium.onnx', bytes: 63201425, sha256: 'fbaa8e36d8f26fe6f3ebb65cab461e629d8b37a5b7c5fb78fb64317db73e1c25' },
      { name: 'tokens.txt', bytes: 921, sha256: '87c8ef66eae5473ed0cc0366b3964c736ca6c5f676c979522ea31234e47430b9' },
    ],
  },
};

/** Dictation and commands use base under 16 GB of RAM, small from 16 GB (better Portuguese). */
function asrForRam(ramGB) {
  return ramGB >= 16 ? 'whisper-small' : 'whisper-base';
}

function voiceFor(lang) {
  return lang === 'en' ? 'piper-en_US-amy' : 'piper-pt_BR-dii';
}

function modelDir(id, root) {
  return path.join(root, id);
}

function modelFiles(id, root) {
  const m = VOICE_MODELS[id];
  if (!m) return [];
  return m.files.map((f) => ({
    ...f,
    url: `https://huggingface.co/${m.repo}/resolve/main/${f.name}`,
    dest: path.join(modelDir(id, root), f.name),
  }));
}

module.exports = { VOICE_MODELS, asrForRam, voiceFor, modelDir, modelFiles };
