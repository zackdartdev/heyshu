/**
 * Utility process that runs the local Qwen3 model with node-llama-cpp.
 * Protocol (see engine.cjs):
 *   in : load{path,contextSize} | chat{requestId,messages,systemPrompt,think} | abort{requestId} | tool-result{callId,result}
 *   out: loaded | token | thought | tool{callId,name,args} | done{text,aborted} | error{requestId,message}
 */
import { createRequire } from 'node:module';
import { getLlama, LlamaChatSession, QwenChatWrapper, defineChatSessionFunction } from 'node-llama-cpp';

const require = createRequire(import.meta.url);
const { TOOL_SPECS } = require('./tools.cjs');

const port = process.parentPort;
const send = (msg) => port.postMessage(msg);

let llama = null;
let model = null;
let context = null;
let queue = Promise.resolve();
const controllers = new Map(); // requestId -> AbortController
const toolWaiters = new Map(); // callId -> resolve
const abortedEarly = new Set(); // aborts that arrived while the chat was still queued
let callSeq = 0;

function toSchema(params) {
  const props = params?.properties || {};
  if (!Object.keys(props).length) return undefined;
  const properties = {};
  for (const [k, v] of Object.entries(props)) {
    const { description, ...rest } = v;
    properties[k] = description ? { ...rest, description } : rest;
  }
  return { type: 'object', properties };
}

function buildFunctions(requestId, extraTools = {}) {
  const fns = {};
  for (const [name, spec] of Object.entries({ ...extraTools, ...TOOL_SPECS })) {
    fns[name] = defineChatSessionFunction({
      description: spec.description,
      params: spec.schema || toSchema(spec.params),
      handler: (args) => new Promise((resolve) => {
        const callId = `k${++callSeq}`;
        toolWaiters.set(callId, { requestId, resolve });
        send({ type: 'tool', requestId, callId, name, args: args ?? {} });
      }),
    });
  }
  return fns;
}

/** GPU backend and dedicated VRAM (shared/unified memory on integrated GPUs is not counted). */
async function probe() {
  try {
    llama = llama || (await getLlama());
    const v = await llama.getVramState();
    const dedicated = Math.max(0, (v.total || 0) - (v.unifiedSize || 0));
    send({ type: 'probe', requestId: 'probe', gpu: llama.gpu || null, vramGB: Math.round((dedicated / 1024 ** 3) * 10) / 10 });
  } catch (err) {
    send({ type: 'probe', requestId: 'probe', gpu: null, vramGB: 0, error: String(err?.message || err) });
  }
}

async function load({ path, contextSize }) {
  try {
    if (context) await context.dispose();
    if (model) await model.dispose();
    context = null;
    model = null;
    llama = llama || (await getLlama());
    model = await llama.loadModel({ modelPath: path });
    context = await model.createContext({ contextSize: { max: contextSize || 8192 } });
    send({ type: 'loaded', path, gpu: llama.gpu });
  } catch (err) {
    send({ type: 'error', requestId: 'load', message: `Não consegui carregar o modelo: ${err?.message || err}` });
  }
}

async function chat({ requestId, messages, systemPrompt, think, tools, extraTools }) {
  if (abortedEarly.delete(requestId)) return send({ type: 'done', requestId, text: '', aborted: true });
  if (!context) return send({ type: 'error', requestId, message: 'Nenhum modelo carregado.' });
  const ctrl = new AbortController();
  controllers.set(requestId, ctrl);
  const sequence = context.getSequence();
  const session = new LlamaChatSession({
    contextSequence: sequence,
    autoDisposeSequence: false,
    chatWrapper: new QwenChatWrapper({ thoughts: think ? 'auto' : 'discourage' }),
  });
  try {
    const history = [{ type: 'system', text: systemPrompt || '' }];
    const turns = messages.slice(0, -1);
    for (const m of turns) {
      if (m.role === 'user') history.push({ type: 'user', text: m.text });
      else if (m.role === 'assistant') history.push({ type: 'model', response: [m.text] });
    }
    session.setChatHistory(history);
    const last = messages[messages.length - 1]?.text || '';
    const text = await session.prompt(last, {
      functions: tools === false ? undefined : buildFunctions(requestId, extraTools),
      signal: ctrl.signal,
      stopOnAbortSignal: true,
      temperature: think ? 0.6 : 0.7,
      topP: think ? 0.95 : 0.8,
      topK: 20,
      budgets: think ? undefined : { thoughtTokens: 0 },
      onResponseChunk(chunk) {
        if (!chunk.text) return;
        if (chunk.type === 'segment' && chunk.segmentType === 'thought') send({ type: 'thought', requestId, text: chunk.text });
        else if (chunk.type === undefined) send({ type: 'token', requestId, text: chunk.text });
      },
    });
    send({ type: 'done', requestId, text, aborted: ctrl.signal.aborted });
  } catch (err) {
    if (ctrl.signal.aborted) send({ type: 'done', requestId, text: '', aborted: true });
    else send({ type: 'error', requestId, message: String(err?.message || err) });
  } finally {
    controllers.delete(requestId);
    session.dispose({ disposeSequence: false });
    await sequence.clearHistory().catch(() => {});
    sequence.dispose();
  }
}

port.on('message', (event) => {
  const msg = event.data;
  if (!msg || typeof msg !== 'object') return;
  if (msg.type === 'abort') {
    // Nothing may keep a stopped reply waiting: not a permission question, not a slow tool
    for (const [callId, w] of toolWaiters) {
      if (w.requestId !== msg.requestId) continue;
      toolWaiters.delete(callId);
      w.resolve({ ok: false, error: 'Interrompido.' });
    }
    const ctrl = controllers.get(msg.requestId);
    if (ctrl) ctrl.abort();
    else abortedEarly.add(msg.requestId);
    return;
  }
  if (msg.type === 'tool-result') {
    const waiter = toolWaiters.get(msg.callId);
    toolWaiters.delete(msg.callId);
    return waiter?.resolve(msg.result);
  }
  if (msg.type === 'probe') queue = queue.then(() => probe());
  if (msg.type === 'load') queue = queue.then(() => load(msg));
  if (msg.type === 'chat') queue = queue.then(() => chat(msg));
});
