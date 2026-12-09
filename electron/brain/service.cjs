/**
 * Local brain service: catalog with install state, downloads, Shu Chat sends and
 * island questions. Electron pieces (ipcMain, utilityProcess) are injected by main.cjs.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { MODELS, getModel, downloadUrl, fits, recommendTier, ramGBFromBytes } = require('./catalog.cjs');
const { downloadFile } = require('./downloader.cjs');
const { runTool } = require('./tools.cjs');
const conv = require('./conversations.cjs');

const MAX_ATTACHMENT_CHARS = 200 * 1024;
const HISTORY_TURNS = 20;

/**
 * Splits the optional trailing "[mood:x]" tag the model may add, and drops
 * "[função: open_app]"-style narration that small models write instead of calling a function.
 */
function splitMood(raw) {
  const text = (raw || '').replace(/\[(?:função|funcao|function|ferramenta|tool)\s*:[^\]]*\]/gi, '').trim();
  const m = /\s*\[mood:([a-zà-ú]+)\]\s*$/i.exec(text);
  if (!m) return { text, mood: null };
  const mood = conv.MOODS.includes(m[1].toLowerCase()) ? m[1].toLowerCase() : null;
  return { text: text.slice(0, m.index).trim(), mood };
}

/** True when a reply says it did something on the PC ("abri", "criei", "opened"…). */
const CLAIM = /\b(abri|abrindo|criei|iniciei|coloquei|pausei|guardei|anotei|bloqueei|ajustei|lembrarei|opened|created|started|paused|saved|locked)\b/i;
function claimsAction(text) {
  return CLAIM.test(text || '');
}

function withAttachments(text, attachments) {
  const parts = [text || ''];
  for (const a of (attachments || []).slice(0, 5)) {
    if (!a || typeof a.text !== 'string' || typeof a.name !== 'string') continue;
    parts.push(`\n\nArquivo anexado: ${a.name.slice(0, 120)}\n\`\`\`\n${a.text.slice(0, MAX_ATTACHMENT_CHARS)}\n\`\`\``);
  }
  return parts.join('');
}

function createBrainService({ store, engine, modelsDir, broadcast, bridge, hooks = {}, userApps = () => ({}), totalRamGB = ramGBFromBytes(os.totalmem()), download = downloadFile, fastPath = null, integrations = null }) {
  const downloads = new Map(); // id -> AbortController
  let hw = { ramGB: totalRamGB, vramGB: 0, gpu: null, probed: false };

  const modelPath = (m) => path.join(modelsDir, m.file);
  const isInstalled = (m) => fs.existsSync(modelPath(m));

  async function hardware() {
    if (!hw.probed && engine.probe) {
      try {
        const p = await engine.probe();
        hw = { ...hw, vramGB: p.vramGB || 0, gpu: p.gpu || null, probed: true };
      } catch {
        hw.probed = true;
      }
    }
    return hw;
  }

  async function catalog() {
    const h = await hardware();
    const data = store.getAll();
    const recommended = recommendTier(h);
    return {
      ...h,
      activeModel: activeModel()?.id || null,
      recommended,
      models: MODELS.map((m) => {
        let partial = 0;
        try { partial = fs.statSync(`${modelPath(m)}.part`).size; } catch {}
        return { id: m.id, tier: m.tier, label: m.label, bytes: m.bytes, installed: isInstalled(m), partialBytes: partial, downloading: downloads.has(m.id), fits: fits(m, h), recommended: m.id === recommended };
      }),
    };
  }

  /** The chosen model, or the smallest installed one if the choice is missing (e.g. store reset). */
  function activeModel() {
    const m = getModel(store.getAll().brain?.activeModel);
    if (m && isInstalled(m)) return m;
    // Nothing chosen (or the choice was deleted): prefer the recommended tier, then the biggest
    // installed model that calls tools reliably, and only then a small one.
    const rec = getModel(recommendTier(hw));
    if (rec && isInstalled(rec)) return rec;
    const reliable = MODELS.filter((x) => x.reliableTools && isInstalled(x));
    if (reliable.length) return reliable[reliable.length - 1];
    return MODELS.find(isInstalled) || null;
  }

  function setActive(id) {
    const m = getModel(id);
    if (!m || !isInstalled(m)) return { ok: false, error: 'Modelo não instalado.' };
    const data = store.getAll();
    data.brain = { ...(data.brain || {}), activeModel: id };
    store.save();
    broadcast('store-updated', data);
    return { ok: true };
  }

  async function startDownload(id) {
    const m = getModel(id);
    if (!m) return { ok: false, error: 'Modelo desconhecido.' };
    if (isInstalled(m)) return { ok: true, already: true };
    if (downloads.has(id)) return { ok: true, running: true };
    const ctrl = new AbortController();
    downloads.set(id, ctrl);
    broadcast('brain-progress', { id, received: 0, total: m.bytes, state: 'downloading' });
    const res = await download({
      url: downloadUrl(m), dest: modelPath(m), sha256: m.sha256, bytes: m.bytes, signal: ctrl.signal,
      onProgress: ({ received, total }) => broadcast('brain-progress', { id, received, total, state: 'downloading' }),
    });
    downloads.delete(id);
    if (res.ok) {
      if (!activeModel()) setActive(id);
      broadcast('brain-progress', { id, received: m.bytes, total: m.bytes, state: 'done' });
    } else {
      broadcast('brain-progress', { id, state: res.error === 'aborted' ? 'cancelled' : 'error', error: res.error });
    }
    return res;
  }

  function cancelDownload(id) {
    downloads.get(id)?.abort();
    return { ok: true };
  }

  function deleteModel(id) {
    const m = getModel(id);
    if (!m) return { ok: false, error: 'Modelo desconhecido.' };
    const running = downloads.get(id);
    cancelDownload(id);
    if (engine.status().loadedModel === modelPath(m)) engine.unload();
    const removeFiles = () => {
      for (const f of [modelPath(m), `${modelPath(m)}.part`]) {
        try { fs.rmSync(f, { force: true }); } catch { /* still open (Windows EBUSY): retried below */ }
      }
    };
    removeFiles();
    // A cancelled download closes its .part a moment later; remove it again once it is closed.
    if (running) setTimeout(removeFiles, 500);
    const data = store.getAll();
    if (data.brain?.activeModel === id) {
      const next = MODELS.find((x) => x.id !== id && isInstalled(x));
      data.brain.activeModel = next ? next.id : null;
      store.save();
      broadcast('store-updated', data);
    }
    return { ok: true };
  }

  const toolCtx = () => ({ bridge, store, hooks, userApps: userApps(store.getAll()) });

  /** Integration tools first, then Shu's own. */
  async function useTool(name, args, ctx) {
    const external = await integrations?.run(name, args, ctx);
    if (external) return external;
    if (integrations && !(await integrations.allows(name, args, ctx))) return { ok: false, error: 'A pessoa não autorizou esta ação.' };
    return runTool(name, args, toolCtx());
  }

  /** Runs one model turn. Used by Shu Chat and by the island (askShu). */
  async function generate({ requestId, model, messages, think, onToken, onThought, onTool }) {
    const data = store.getAll();
    return engine.chat({
      requestId, modelPath: modelPath(model), contextSize: model.contextSize, think,
      systemPrompt: conv.buildSystemPrompt(data),
      messages,
      extraTools: integrations?.specs() || {},
      onToken, onThought, onTool,
    });
  }

  async function sendChat({ chatId, text, think, attachments }) {
    const data = store.getAll();
    const chat = conv.getChat(data, chatId);
    if (!chat) return { ok: false, error: 'Conversa não encontrada.' };
    const model = getModel(chat.model) && isInstalled(getModel(chat.model)) ? getModel(chat.model) : activeModel();
    if (!model) return { ok: false, error: 'no-model' };
    const content = withAttachments(String(text || '').slice(0, 20000), attachments);
    if (!content.trim()) return { ok: false, error: 'Mensagem vazia.' };

    chat.think = !!think;
    const userMsg = conv.appendMessage(data, chatId, { role: 'user', text: content });
    store.save();
    const requestId = `r_${crypto.randomBytes(6).toString('hex')}`;
    const emit = (kind, extra) => broadcast('chat-stream', { chatId, requestId, kind, ...extra });
    emit('start', { userMessage: userMsg, model: model.id });

    const started = Date.now();
    const tools = [];
    let thought = '';
    try {
      // Small tiers cannot call functions reliably (brain-eval): use the island's direct commands first.
      if (!model.reliableTools && !attachments?.length && fastPath) {
        const fp = await fastPath(String(text || ''));
        if (fp?.handled) {
          const call = { name: fp.action?.type || 'comando', args: {}, result: { ok: true, result: fp.reply } };
          emit('tool', { tool: call });
          const msg = conv.appendMessage(store.getAll(), chatId, { role: 'assistant', text: fp.reply, tools: [call], model: model.id, latencyMs: Date.now() - started });
          store.save();
          emit('done', { message: msg });
          return { ok: true, requestId, message: msg };
        }
      }
      const turns = chat.messages.slice(-HISTORY_TURNS).map((m) => ({ role: m.role, text: m.text }));
      const r = await generate({
        requestId, model, messages: turns, think: !!think,
        onToken: (t) => emit('token', { text: t }),
        onThought: (t) => { thought += t; emit('thought', { text: t }); },
        onTool: (call) => { tools.push(call); emit('tool', { tool: call }); },
      });
      const { text: reply, mood } = splitMood(r.text);
      const msg = conv.appendMessage(store.getAll(), chatId, {
        role: 'assistant', text: reply || (r.aborted ? '' : '…'), thought: thought || undefined, tools: tools.length ? tools : undefined,
        model: model.id, mood: mood || undefined, aborted: r.aborted || undefined, latencyMs: Date.now() - started,
        unverified: !tools.length && claimsAction(reply) ? true : undefined,
      });
      store.save();
      emit('done', { message: msg });
      return { ok: true, requestId, message: msg };
    } catch (err) {
      emit('error', { text: String(err?.message || err) });
      return { ok: false, error: String(err?.message || err) };
    }
  }

  /** Plain writing (reports): no tools, no personality. Null when no model is installed. */
  async function write({ system, prompt }) {
    const model = activeModel();
    if (!model) return null;
    if (engine.status().busy) return { text: '', aborted: true }; // never cut off a reply being written
    const r = await engine.chat({
      requestId: `w_${crypto.randomBytes(6).toString('hex')}`, modelPath: modelPath(model), contextSize: model.contextSize,
      think: false, tools: false, systemPrompt: system, messages: [{ role: 'user', text: prompt }],
    });
    return { text: splitMood(r.text).text, aborted: r.aborted };
  }

  /** Island / phone question: one-shot answer grounded in the recent island history. */
  async function ask(text, history = []) {
    const model = activeModel();
    if (!model) return null;
    const turns = [...history.slice(-8).map((m) => ({ role: m.role, text: m.text })), { role: 'user', text }];
    const r = await generate({ requestId: `i_${crypto.randomBytes(6).toString('hex')}`, model, messages: turns, think: false,
      // Shu Chat streams its own tool events; this tells the island to react to voice/island ones
      onTool: (tool) => broadcast('chat-stream', { chatId: null, requestId: null, kind: 'tool', tool }),
    });
    const { text: reply, mood } = splitMood(r.text);
    return { text: reply, mood, provider: model.label };
  }

  function registerIpc(ipcMain) {
    ipcMain.handle('brain:catalog', () => catalog());
    ipcMain.handle('brain:download', (_e, id) => startDownload(String(id)));
    ipcMain.handle('brain:cancel-download', (_e, id) => cancelDownload(String(id)));
    ipcMain.handle('brain:delete-model', (_e, id) => deleteModel(String(id)));
    ipcMain.handle('brain:set-active', (_e, id) => setActive(String(id)));
    ipcMain.handle('chat:list', () => conv.listChats(store.getAll()));
    ipcMain.handle('chat:get', (_e, id) => conv.getChat(store.getAll(), String(id)));
    ipcMain.handle('chat:create', (_e, opts = {}) => {
      const data = store.getAll();
      const chat = conv.createChat(data, { model: opts.model || data.brain?.activeModel, think: !!opts.think });
      store.save();
      return chat;
    });
    ipcMain.handle('chat:delete', (_e, id) => {
      const ok = conv.deleteChat(store.getAll(), String(id));
      store.save();
      return { ok };
    });
    ipcMain.handle('chat:set-model', (_e, { chatId, model } = {}) => {
      const chat = conv.getChat(store.getAll(), String(chatId));
      if (!chat || !getModel(model)) return { ok: false };
      chat.model = model;
      store.save();
      return { ok: true };
    });
    ipcMain.handle('chat:send', (_e, payload = {}) => sendChat(payload));
    ipcMain.handle('chat:abort', (_e, requestId) => { engine.abort(String(requestId)); return { ok: true }; });
  }

  return { catalog, startDownload, cancelDownload, deleteModel, setActive, sendChat, ask, write, activeModel, registerIpc, runTool: useTool };
}

module.exports = { createBrainService, splitMood, withAttachments, claimsAction };
