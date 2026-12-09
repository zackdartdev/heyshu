/**
 * Main-process side of the local LLM. Owns one utility process (llmWorker.mjs),
 * loads the chosen GGUF, streams replies, runs tool calls through the allowlist,
 * and unloads after idle on machines with less than 16 GB of RAM (spec §13.7).
 */
function createEngine({ spawnWorker, totalRamGB, runTool, idleMs = 5 * 60 * 1000 }) {
  let worker = null;
  let loadedPath = null;
  let loading = null; // Promise while a load is in flight
  let idleTimer = null;
  const pending = new Map(); // requestId -> { resolve, reject, onToken, onThought, onTool }
  let current = null; // requestId of the running chat

  function clearIdle() {
    if (idleTimer) clearTimeout(idleTimer);
    idleTimer = null;
  }

  function scheduleIdle() {
    clearIdle();
    if (totalRamGB >= 16) return;
    idleTimer = setTimeout(() => unload(), idleMs);
  }

  function failAll(err) {
    for (const [, p] of pending) p.reject(err);
    pending.clear();
    current = null;
  }

  function onMessage(msg) {
    if (!msg || typeof msg !== 'object') return;
    const p = pending.get(msg.requestId);
    switch (msg.type) {
      case 'probe':
        pending.get('probe')?.resolve({ gpu: msg.gpu, vramGB: msg.vramGB || 0 });
        pending.delete('probe');
        return;
      case 'loaded':
        pending.get('load')?.resolve();
        pending.delete('load');
        return;
      case 'token':
        return p?.onToken?.(msg.text);
      case 'thought':
        return p?.onThought?.(msg.text);
      case 'tool': {
        if (!p) return;
        Promise.resolve()
          .then(() => runTool(msg.name, msg.args, { signal: p.stop.signal }))
          .catch((e) => ({ ok: false, error: String(e?.message || e) }))
          .then((result) => {
            p.onTool?.({ name: msg.name, args: msg.args, result });
            worker?.postMessage({ type: 'tool-result', requestId: msg.requestId, callId: msg.callId, result });
          });
        return;
      }
      case 'done':
        if (!p) return;
        pending.delete(msg.requestId);
        if (current === msg.requestId) current = null;
        p.resolve({ text: msg.text || '', aborted: !!msg.aborted });
        if (!current) scheduleIdle();
        return;
      case 'error':
        if (!p) return;
        pending.delete(msg.requestId);
        if (current === msg.requestId) current = null;
        p.reject(new Error(msg.message || 'Erro no modelo local'));
        return;
    }
  }

  function ensureWorker() {
    if (worker) return worker;
    worker = spawnWorker();
    worker.on('message', onMessage);
    worker.on('exit', () => {
      worker = null;
      loadedPath = null;
      loading = null;
      clearIdle();
      failAll(new Error('O modelo local encerrou inesperadamente.'));
    });
    return worker;
  }

  async function ensureLoaded(modelPath, contextSize) {
    if (loadedPath === modelPath && worker) return;
    if (loading) await loading.catch(() => {});
    if (loadedPath === modelPath && worker) return;
    const w = ensureWorker();
    loading = new Promise((resolve, reject) => {
      pending.set('load', { resolve, reject });
      w.postMessage({ type: 'load', requestId: 'load', path: modelPath, contextSize });
    });
    try {
      await loading;
      loadedPath = modelPath;
    } finally {
      loading = null;
    }
  }

  function abort(requestId) {
    pending.get(requestId)?.stop?.abort(); // closes a permission question left open
    if (pending.has(requestId) && worker) worker.postMessage({ type: 'abort', requestId });
  }

  async function chat({ requestId, modelPath, contextSize, messages, systemPrompt, think, onToken, onThought, onTool, tools = true, extraTools = {} }) {
    clearIdle();
    if (current && current !== requestId) {
      const prev = current;
      const prevDone = new Promise((r) => {
        const p = pending.get(prev);
        if (!p) return r();
        const { resolve, reject } = p;
        p.resolve = (v) => { resolve(v); r(); };
        p.reject = (e) => { reject(e); r(); };
      });
      abort(prev);
      await prevDone;
    }
    await ensureLoaded(modelPath, contextSize);
    current = requestId;
    return new Promise((resolve, reject) => {
      pending.set(requestId, { resolve, reject, onToken, onThought, onTool, stop: new AbortController() });
      worker.postMessage({ type: 'chat', requestId, messages, systemPrompt, think: !!think, tools, extraTools });
    });
  }

  /** Asks the worker which GPU backend it found and how much dedicated VRAM there is. */
  function probe() {
    const w = ensureWorker();
    return new Promise((resolve, reject) => {
      pending.set('probe', { resolve, reject });
      w.postMessage({ type: 'probe', requestId: 'probe' });
    }).finally(() => { if (!current && !loadedPath) scheduleIdle(); });
  }

  function unload() {
    clearIdle();
    if (!worker) return;
    const w = worker;
    worker = null;
    loadedPath = null;
    failAll(new Error('Modelo descarregado.'));
    w.kill();
  }

  return {
    chat,
    probe,
    abort,
    unload,
    status: () => ({ loadedModel: loadedPath, busy: !!current }),
  };
}

module.exports = { createEngine };
