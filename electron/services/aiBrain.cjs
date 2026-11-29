const systemBridge = require('./systemBridge.cjs');
const notionBridge = require('./notionBridge.cjs');

/**
 * Local fast-path intent engine so Shu responds instantaneously (<50ms)
 * to direct PC/media/timer/task/memory commands even without an API key,
 * and enhances LLM responses with real tool execution!
 */
/** Apps the user taught in Studio → Funções, by name → path/URL. */
function userApps(data) {
  const map = {};
  for (const fn of data.customFunctions || []) {
    if (fn.name && fn.target) map[fn.name] = fn.target;
  }
  return map;
}

async function tryLocalCommand(text, store, hooks = {}) {
  const lower = text.toLowerCase().trim();
  const data = store.getAll();

  // Check user-taught custom functions first
  for (const fn of data.customFunctions || []) {
    if (fn.trigger && lower.includes(fn.trigger.toLowerCase())) {
      const res = systemBridge.openAppOrCommand(fn.target, { [fn.target]: fn.target });
      return {
        handled: true,
        reply: res.ok ? `Pronto! Executei o comando "${fn.name}" abrindo ${fn.target}.` : res.error,
        provider: 'Shu Local Action',
        mood: 'happy',
        action: { type: 'custom', target: fn.target },
      };
    }
  }

  // Time and date: answered instantly, never by a model that might guess
  if (/^(?:shu[,\s]+)?(?:que horas s[aã]o|que horas|me (?:diz|fala) (?:as|que) horas|horas s[aã]o)\b/i.test(lower)) {
    const now = new Date();
    return {
      handled: true,
      reply: `São ${now.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}.`,
      provider: 'Shu Local',
      mood: 'happy',
    };
  }
  if (/^(?:shu[,\s]+)?(?:que dia [eé] hoje|qual (?:[eé] )?a data de hoje|que dia (?:da semana )?[eé] hoje)\b/i.test(lower)) {
    const today = new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
    return { handled: true, reply: `Hoje é ${today}.`, provider: 'Shu Local', mood: 'happy' };
  }

  // Remember / Memory command
  const rememberMatch = text.match(/^(?:shu[,\s]+)?(?:lembra|lembre|guarda|salva|anota na mem[óo]ria)\s+(?:que\s+)?(.+)/i);
  if (rememberMatch && rememberMatch[1]) {
    const content = rememberMatch[1].trim();
    const category = /trabalho|projeto|notion|reuni[aã]o|c[oó]digo/i.test(content)
      ? 'projetos'
      : /namorad|m[aã]e|pai|amigo|irm[aã]|pessoa/i.test(content)
      ? 'pessoas'
      : 'rotina';
    const mem = {
      id: `m_${Date.now()}`,
      text: content,
      category,
      createdAt: new Date().toISOString(),
    };
    data.memories.push(mem);
    store.save();
    hooks.broadcast?.('store-updated', store.getAll());
    return {
      handled: true,
      reply: `Guardado na minha memória em grafo (${category}): "${content}". Não vou esquecer! 🧠`,
      provider: 'Shu Memory',
      mood: 'happy',
      action: { type: 'memory_added', mem },
    };
  }

  // Timer command
  const timerMatch = lower.match(/(?:timer|cron[ôo]metro|alarme|avisa|me avise|conta)\s+(?:de\s+)?(\d+)\s*(min|minuto|minutos|seg|segundo|segundos|h|hora|horas)?/i);
  if (timerMatch) {
    const val = parseInt(timerMatch[1], 10);
    const unit = timerMatch[2] || 'min';
    const seconds = /^seg/i.test(unit) ? val : /^h/i.test(unit) ? val * 3600 : val * 60;
    const label = text.replace(/.*?(minuto|minutos|min|segundo|segundos|seg|hora|horas)/i, '').replace(/^(para|pra|de)\s+/i, '').trim() || `Timer ${val} ${unit}`;
    hooks.startTimer?.({ seconds, label });
    return {
      handled: true,
      reply: `Timer iniciado: ${val} ${unit}${label ? ` (${label})` : ''}. Estou contando lá na Dynamic Island! ⏱️`,
      provider: 'Shu Timer',
      mood: 'focused',
      action: { type: 'timer', seconds, label },
    };
  }

  // Media controls
  if (/(toca|play|continua|retoma).*(spotify|m[uú]sica|som)/i.test(lower) || lower === 'play' || lower === 'tocar') {
    if (lower.includes('spotify')) systemBridge.openAppOrCommand('spotify');
    await systemBridge.sendMediaKey('playpause');
    return {
      handled: true,
      reply: 'Soltando o som! 🎵',
      provider: 'Shu Media',
      mood: 'happy',
    };
  }
  if (/(pausa|para|pausar).*(m[uú]sica|spotify|som)/i.test(lower) || lower === 'pausar') {
    await systemBridge.sendMediaKey('playpause');
    return { handled: true, reply: 'Música pausada.', provider: 'Shu Media', mood: 'idle' };
  }
  if (/(pr[oó]xima|pula|avan[çc]a).*(m[uú]sica|faixa|som)?/i.test(lower) && lower.length < 40) {
    await systemBridge.sendMediaKey('next');
    return { handled: true, reply: 'Pulando para a próxima faixa! ⏭️', provider: 'Shu Media', mood: 'happy' };
  }
  if (/(anterior|volta).*(m[uú]sica|faixa)/i.test(lower)) {
    await systemBridge.sendMediaKey('prev');
    return { handled: true, reply: 'Voltando para a faixa anterior. ⏮️', provider: 'Shu Media', mood: 'idle' };
  }

  // Volume control
  const volMatch = lower.match(/volume\s*(?:em|para|no|a)?\s*(\d{1,3})/i);
  if (volMatch) {
    const level = Math.max(0, Math.min(100, parseInt(volMatch[1], 10)));
    await systemBridge.setSystemVolume(level);
    return {
      handled: true,
      reply: `Volume ajustado para ${level}%! 🔊`,
      provider: 'Shu Audio',
      mood: 'happy',
    };
  }

  // PC health check
  if (/(verifica|checa|analisa|diagn[oó]stico|como est[aá]).*(pc|computador|notebook|galaxy|mem[oó]ria|cpu)/i.test(lower)) {
    hooks.triggerDiagnostic?.();
    return {
      handled: true,
      reply: 'Iniciando a verificação completa do seu PC! Acompanhe na aba Meu PC. ⚡',
      provider: 'Shu System',
      mood: 'working',
    };
  }

  // Screenshot
  if (/(tira|faz|captura).*(print|screenshot|tela)/i.test(lower)) {
    const res = await systemBridge.captureScreenshot();
    return {
      handled: true,
      reply: res.ok
        ? `Print capturado, copiado para a área de transferência e salvo em Imagens/ShuCaptures (${res.fileName})! 📸`
        : 'Não consegui capturar a tela agora.',
      provider: 'Shu Capture',
      mood: 'happy',
    };
  }

  // Add task / Notion task
  const taskMatch = text.match(/^(?:shu[,\s]+)?(?:cria|criar|adiciona|adicionar|nova)\s+(?:uma\s+)?tarefa(?:\s+no\s+notion)?[:\s]+(.+)/i);
  if (taskMatch && taskMatch[1]) {
    const title = taskMatch[1].trim();
    const newTask = {
      id: `t_${Date.now()}`,
      title,
      done: false,
      priority: 'medium',
      source: 'local',
      due: 'Hoje',
      createdAt: new Date().toISOString(),
    };
    if (data.notion?.connected && data.notion?.tasksDatabaseId) {
      try {
        const created = await notionBridge.createNotionItem(data.notion, { title });
        newTask.source = 'notion';
        newTask.notionId = created.notionId;
        newTask.url = created.url;
      } catch {}
    }
    data.tasks.unshift(newTask);
    store.save();
    hooks.broadcast?.('store-updated', store.getAll());
    return {
      handled: true,
      reply:
        newTask.source === 'notion'
          ? `Tarefa "${title}" criada aqui e sincronizada direto no seu Notion! ✅`
          : `Tarefa "${title}" adicionada na sua lista! ✅`,
      provider: 'Shu Tasks',
      mood: 'happy',
    };
  }

  // Open apps / websites
  const openMatch = lower.match(/^(?:ei\s+shu[,\s]+|shu[,\s]+)?(?:abre|abrir|abra|inicia|executa)\s+(?:o\s+|a\s+)?(.+)/i);
  if (openMatch && openMatch[1]) {
    const target = openMatch[1].replace(/\s+(pra mim|por favor|tamb[ée]m)$/i, '').trim();
    if (target.length > 0 && target.length < 60) {
      const res = systemBridge.openAppOrCommand(target, userApps(data));
      return {
        handled: true,
        reply: res.ok ? `Abrindo ${target} para você! 🚀` : res.error,
        provider: 'Shu Launcher',
        mood: res.ok ? 'happy' : 'curious',
      };
    }
  }

  return { handled: false };
}

function buildSystemPrompt(store) {
  const data = store.getAll();
  const memoriesText = (data.memories || [])
    .slice(-15)
    .map((m) => `- [${m.category}] ${m.text}`)
    .join('\n');
  const pendingTasks = (data.tasks || [])
    .filter((t) => !t.done)
    .slice(0, 6)
    .map((t) => `- ${t.title} (${t.due || 'sem prazo'})`)
    .join('\n');
  const todaySchedule = (data.schedule || [])
    .slice(0, 6)
    .map((s) => `- ${s.time}-${s.endTime || ''}: ${s.title}`)
    .join('\n');

  return `${data.shu.personality}

Nome do usuário: ${data.profile.userName}
Dispositivo: ${data.profile.deviceLabel}
Data/Hora local: ${new Date().toLocaleString('pt-BR')}

Memórias conhecidas sobre o usuário:
${memoriesText || '(nenhuma ainda)'}

Tarefas pendentes:
${pendingTasks || '(nenhuma)'}

Cronograma de hoje:
${todaySchedule || '(vazio)'}

Regras de resposta:
- Seja direta, inteligente, natural e empática (1 a 4 frases na maioria dos casos, a menos que o usuário peça detalhes).
- Se o usuário pedir para abrir um app, tocar música, criar tarefa ou ajustar o PC, você pode incluir ao final da resposta uma tag oculta de ação se necessário:
  [[ACTION:open_app:spotify]] ou [[ACTION:open_url:https://...]] ou [[ACTION:add_task:Título da tarefa]] ou [[ACTION:save_memory:Fato importante]] ou [[ACTION:start_timer:15:Estudo]]`;
}

async function callGemini(cfg, messages, systemPrompt) {
  if (!cfg.apiKey) throw new Error('Gemini API key não configurada');
  const model = cfg.model || 'gemini-2.5-flash';
  const contents = messages.slice(-10).map((m) => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: m.text }],
  }));
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(cfg.apiKey)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        system_instruction: { parts: [{ text: systemPrompt }] },
        contents,
        generationConfig: { temperature: 0.7, maxOutputTokens: 700 },
      }),
    }
  );
  const json = await res.json();
  if (!res.ok) throw new Error(json.error?.message || `Gemini HTTP ${res.status}`);
  const text = json.candidates?.[0]?.content?.parts?.map((p) => p.text).join('') || '';
  if (!text) throw new Error('Resposta vazia do Gemini');
  return { text, provider: `Gemini (${model})` };
}

async function callGroq(cfg, messages, systemPrompt) {
  if (!cfg.apiKey) throw new Error('Groq API key não configurada');
  const model = cfg.model || 'llama-3.3-70b-versatile';
  const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${cfg.apiKey}`,
    },
    body: JSON.stringify({
      model,
      messages: [
        { role: 'system', content: systemPrompt },
        ...messages.slice(-10).map((m) => ({ role: m.role, content: m.text })),
      ],
      temperature: 0.7,
      max_tokens: 700,
    }),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error?.message || `Groq HTTP ${res.status}`);
  return { text: json.choices?.[0]?.message?.content || '', provider: `Groq (${model})` };
}

async function callOpenAI(cfg, messages, systemPrompt) {
  if (!cfg.apiKey) throw new Error('OpenAI API key não configurada');
  const model = cfg.model || 'gpt-4o-mini';
  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${cfg.apiKey}`,
    },
    body: JSON.stringify({
      model,
      messages: [
        { role: 'system', content: systemPrompt },
        ...messages.slice(-10).map((m) => ({ role: m.role, content: m.text })),
      ],
      temperature: 0.7,
      max_tokens: 700,
    }),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error?.message || `OpenAI HTTP ${res.status}`);
  return { text: json.choices?.[0]?.message?.content || '', provider: `OpenAI (${model})` };
}

async function callClaude(cfg, messages, systemPrompt) {
  if (!cfg.apiKey) throw new Error('Claude API key não configurada');
  const model = cfg.model || 'claude-3-5-haiku-latest';
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': cfg.apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model,
      max_tokens: 700,
      system: systemPrompt,
      messages: messages.slice(-10).map((m) => ({ role: m.role, content: m.text })),
    }),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error?.message || `Claude HTTP ${res.status}`);
  const text = (json.content || []).map((c) => c.text).join('');
  return { text, provider: `Claude (${model})` };
}

async function callOllama(cfg, messages, systemPrompt) {
  const endpoint = (cfg.endpoint || 'http://127.0.0.1:11434').replace(/\/$/, '');
  const model = cfg.model || 'llama3.2';
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 6000);
  try {
    const res = await fetch(`${endpoint}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        model,
        stream: false,
        messages: [
          { role: 'system', content: systemPrompt },
          ...messages.slice(-8).map((m) => ({ role: m.role, content: m.text })),
        ],
      }),
    });
    const json = await res.json();
    if (!res.ok) throw new Error(json.error || `Ollama HTTP ${res.status}`);
    return { text: json.message?.content || '', provider: `Local Ollama (${model})` };
  } finally {
    clearTimeout(timeout);
  }
}

async function executeEmbeddedActions(replyText, store, hooks) {
  const regex = /\[\[ACTION:([a-z_]+):([^\]]+)\]\]/g;
  let match;
  let cleanText = replyText;
  const data = store.getAll();

  while ((match = regex.exec(replyText)) !== null) {
    const [, act, payload] = match;
    if (act === 'open_app' || act === 'open_url') {
      systemBridge.openAppOrCommand(payload.trim(), userApps(data));
    } else if (act === 'add_task') {
      data.tasks.unshift({
        id: `t_${Date.now()}`,
        title: payload.trim(),
        done: false,
        priority: 'medium',
        source: 'local',
        due: 'Hoje',
        createdAt: new Date().toISOString(),
      });
      store.save();
    } else if (act === 'save_memory') {
      data.memories.push({
        id: `m_${Date.now()}`,
        text: payload.trim(),
        category: 'geral',
        createdAt: new Date().toISOString(),
      });
      store.save();
    } else if (act === 'start_timer') {
      const [mins, label] = payload.split(':');
      hooks.startTimer?.({ seconds: (parseInt(mins, 10) || 10) * 60, label: label || 'Timer Shu' });
    }
  }

  cleanText = cleanText.replace(regex, '').trim();
  return cleanText;
}

/** Model mood tags (conversations.MOODS) → island moods (src/types.ts ShuMood). */
const LOCAL_MOODS = { feliz: 'happy', rindo: 'happy', animada: 'happy', surpresa: 'surprised', triste: 'idle', confusa: 'curious', envergonhada: 'curious', pensativa: 'thinking' };

async function askShu(userText, store, hooks = {}) {
  const startedAt = Date.now();
  const data = store.getAll();

  // Save user message
  const userMsg = {
    id: `u_${Date.now()}`,
    role: 'user',
    text: userText,
    timestamp: new Date().toISOString(),
  };
  data.chatHistory.push(userMsg);
  if (data.chatHistory.length > 80) data.chatHistory = data.chatHistory.slice(-80);
  store.addXp(5);

  // 1) Try ultra-fast local OS / tool command first
  const local = await tryLocalCommand(userText, store, hooks);
  if (local.handled) {
    const assistantMsg = {
      id: `a_${Date.now()}`,
      role: 'assistant',
      text: local.reply,
      timestamp: new Date().toISOString(),
      provider: local.provider,
      latencyMs: Date.now() - startedAt,
    };
    data.chatHistory.push(assistantMsg);
    store.save();
    hooks.broadcast?.('chat-updated', data.chatHistory);
    return { ...assistantMsg, mood: local.mood || 'happy' };
  }

  // 2) Local model (offline, preferred). Cloud providers below only run if the user saved a key.
  if (hooks.localBrain?.activeModel()) {
    try {
      const local = await hooks.localBrain.ask(userText, data.chatHistory.slice(0, -1));
      if (local?.text) {
        const assistantMsg = {
          id: `a_${Date.now()}`,
          role: 'assistant',
          text: local.text,
          timestamp: new Date().toISOString(),
          provider: local.provider,
          latencyMs: Date.now() - startedAt,
        };
        data.chatHistory.push(assistantMsg);
        store.save();
        hooks.broadcast?.('chat-updated', data.chatHistory);
        return { ...assistantMsg, mood: LOCAL_MOODS[local.mood] || 'happy' };
      }
    } catch (err) {
      console.error('[Shu] local model failed:', err?.message || err);
    }
  }

  // 3) Call configured AI provider(s)
  const ai = data.ai;
  const systemPrompt = buildSystemPrompt(store);
  const runners = {
    groq: () => callGroq(ai.providers.groq, data.chatHistory, systemPrompt),
    gemini: () => callGemini(ai.providers.gemini, data.chatHistory, systemPrompt),
    openai: () => callOpenAI(ai.providers.openai, data.chatHistory, systemPrompt),
    claude: () => callClaude(ai.providers.claude, data.chatHistory, systemPrompt),
    ollama: () => callOllama(ai.providers.ollama, data.chatHistory, systemPrompt),
  };

  let order = [];
  if (ai.mode === 'local') {
    order = ['ollama'];
  } else if (ai.mode === 'manual') {
    order = [ai.selectedProvider];
  } else {
    // Auto Multi-IA: try every provider that has an API key, then local Ollama
    for (const p of ['groq', 'gemini', 'openai', 'claude']) {
      if (ai.providers?.[p]?.apiKey) order.push(p);
    }
    if (ai.providers?.ollama?.enabled) order.push('ollama');
  }

  let result = null;
  const errors = [];

  for (const providerKey of order) {
    try {
      result = await runners[providerKey]();
      if (result?.text) break;
    } catch (err) {
      errors.push(`${providerKey}: ${err.message}`);
    }
  }

  let finalText = '';
  let usedProvider = 'Shu Offline Core';
  let mood = 'happy';

  if (result?.text) {
    finalText = await executeEmbeddedActions(result.text, store, hooks);
    usedProvider = result.provider;
  } else {
    // Helpful fallback when no API key or Ollama is running yet
    mood = 'curious';
    finalText = 'Ainda não tenho um modelo local para conversar, mas já abro apps, controlo música, crio tarefas, timers e memórias. Baixe um modelo em Shu Chat → Modelos (funciona offline).';
  }

  const assistantMsg = {
    id: `a_${Date.now()}`,
    role: 'assistant',
    text: finalText,
    timestamp: new Date().toISOString(),
    provider: usedProvider,
    latencyMs: Date.now() - startedAt,
    errors: errors.length && !result ? errors : undefined,
  };
  data.chatHistory.push(assistantMsg);
  store.save();
  hooks.broadcast?.('chat-updated', data.chatHistory);

  return { ...assistantMsg, mood };
}

module.exports = {
  askShu,
  userApps,
  tryLocalCommand,
};
