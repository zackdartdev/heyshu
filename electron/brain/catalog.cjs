/**
 * Qwen3 local model ladder (Apache-2.0). Files and SHA-256 come from the official
 * Qwen GGUF repositories on Hugging Face (LFS oid = sha256 of the file).
 */
const GB = 1024 ** 3;

const MODELS = [
  { id: 'qwen3-0.6b', tier: 'Mínimo', label: 'Qwen3 0.6B', file: 'Qwen3-0.6B-Q8_0.gguf', bytes: 639446688, sha256: '9465e63a22add5354d9bb4b99e90117043c7124007664907259bd16d043bb031', minRamGB: 4, contextSize: 8192 },
  { id: 'qwen3-1.7b', tier: 'Leve', label: 'Qwen3 1.7B', file: 'Qwen3-1.7B-Q8_0.gguf', bytes: 1834426016, sha256: '061b54daade076b5d3362dac252678d17da8c68f07560be70818cace6590cb1a', minRamGB: 6, contextSize: 8192 },
  { id: 'qwen3-4b', tier: 'Padrão', label: 'Qwen3 4B', file: 'Qwen3-4B-Q4_K_M.gguf', bytes: 2497280256, sha256: '7485fe6f11af29433bc51cab58009521f205840f5b4ae3a32fa7f92e8534fdf5', minRamGB: 8, contextSize: 8192 },
  { id: 'qwen3-8b', tier: 'Forte', label: 'Qwen3 8B', file: 'Qwen3-8B-Q4_K_M.gguf', bytes: 5027783488, sha256: 'd98cdcbd03e17ce47681435b5150e34c1417f50b5c0019dd560e4882c5745785', minRamGB: 16, minVramGB: 6, contextSize: 8192 },
  { id: 'qwen3-14b', tier: 'Avançado', label: 'Qwen3 14B', file: 'Qwen3-14B-Q4_K_M.gguf', bytes: 9001752960, sha256: '500a8806e85ee9c83f3ae08420295592451379b4f8cf2d0f41c15dffeb6b81f0', minRamGB: 32, minVramGB: 12, contextSize: 8192 },
  { id: 'qwen3-30b-a3b', tier: 'Máximo', label: 'Qwen3 30B-A3B', file: 'Qwen3-30B-A3B-Q4_K_M.gguf', bytes: 18556685824, sha256: '0d003f6662faee786ed5da3e31b29c978de5ae5d275c8794c606a7f3c01aa8f5', minRamGB: 48, contextSize: 8192 },
].map((m) => ({
  ...m,
  repo: `Qwen/${m.file.replace(/-Q\d.*$/, '')}-GGUF`,
  // brain-eval (scripts/brain-eval.cjs): 0.6B scored 1-6/8 depending on the prompt, 4B 8/8.
  reliableTools: !['qwen3-0.6b', 'qwen3-1.7b'].includes(m.id),
}));

function getModel(id) {
  return MODELS.find((m) => m.id === id) || null;
}

function downloadUrl(model) {
  return `https://huggingface.co/${model.repo}/resolve/main/${model.file}`;
}

/** RAM the model needs to run comfortably, in GB: weights + ~2 GB for context and the OS headroom. */
function needGB(model) {
  return model.bytes / GB + 2;
}

function fits(model, { ramGB = 0, vramGB = 0 } = {}) {
  const need = needGB(model);
  if (vramGB >= need || ramGB - 6 >= need) return 'ok';
  if (ramGB >= need || vramGB + ramGB / 2 >= need) return 'tight';
  return 'too-big';
}

function recommendTier({ ramGB = 0, vramGB = 0 } = {}) {
  if (ramGB >= 48) return 'qwen3-30b-a3b';
  if (vramGB >= 12 || ramGB >= 48) return 'qwen3-14b';
  // Without a dedicated GPU, 8B is too slow for a snappy assistant: stay on 4B (the default).
  if (ramGB >= 16 && vramGB >= 6) return 'qwen3-8b';
  if (ramGB > 8) return 'qwen3-4b';
  if (ramGB >= 6) return 'qwen3-1.7b';
  return 'qwen3-0.6b';
}

/** OS-reported RAM (e.g. 31.37 GB on a 32 GB laptop) → marketed size, rounded up to an even GB. */
function ramGBFromBytes(bytes) {
  return Math.ceil(bytes / GB / 2) * 2;
}

module.exports = { MODELS, getModel, downloadUrl, fits, recommendTier, ramGBFromBytes };
