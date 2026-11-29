/**
 * The only actions the local model may take. No free-form shell: every target goes
 * through safeLaunch.resolveLaunchTarget and the platform bridge.
 */
const { resolveLaunchTarget } = require('../services/safeLaunch.cjs');

const str = (description) => ({ type: 'string', description });
const int = (description) => ({ type: 'integer', description });

const TOOL_SPECS = {
  open_app: { description: 'Abre um aplicativo, pasta conhecida ou app que o usuário ensinou (ex.: spotify, chrome, downloads).', params: { type: 'object', properties: { name: str('Nome do app') }, required: ['name'] } },
  open_url: { description: 'Abre um site http(s) no navegador.', params: { type: 'object', properties: { url: str('Endereço https://') }, required: ['url'] } },
  media: { description: 'Controla a música/vídeo tocando agora.', params: { type: 'object', properties: { action: { enum: ['playpause', 'next', 'prev'] } }, required: ['action'] } },
  set_volume: { description: 'Ajusta o volume do sistema (0 a 100).', params: { type: 'object', properties: { level: int('0-100') }, required: ['level'] } },
  start_timer: { description: 'Inicia um timer na ilha.', params: { type: 'object', properties: { seconds: int('Duração em segundos'), label: str('Nome do timer') }, required: ['seconds'] } },
  screenshot: { description: 'Tira um print da tela e copia para a área de transferência.', params: { type: 'object', properties: {} } },
  lock_screen: { description: 'Bloqueia o computador.', params: { type: 'object', properties: {} } },
  show_desktop: { description: 'Minimiza tudo e mostra a área de trabalho.', params: { type: 'object', properties: {} } },
  add_task: { description: 'Cria uma tarefa na lista do usuário.', params: { type: 'object', properties: { title: str('Título da tarefa') }, required: ['title'] } },
  add_memory: { description: 'Guarda um fato importante sobre o usuário na memória.', params: { type: 'object', properties: { text: str('O fato') }, required: ['text'] } },
  get_time: { description: 'Data e hora atuais.', params: { type: 'object', properties: {} } },
};

const fail = (error) => ({ ok: false, error });
const text = (v, max) => (typeof v === 'string' && v.trim() && v.trim().length <= max ? v.trim() : null);

async function runTool(name, args, ctx) {
  if (!Object.prototype.hasOwnProperty.call(TOOL_SPECS, name)) return fail(`Ferramenta desconhecida: ${name}`);
  const a = args && typeof args === 'object' ? args : {};
  const { bridge, store, hooks = {}, userApps = {} } = ctx;

  switch (name) {
    case 'open_app': {
      const target = text(a.name, 200);
      if (!target) return fail('Nome do app vazio.');
      const resolved = resolveLaunchTarget(target, userApps);
      if (!resolved || resolved.kind === 'url') return fail(`Não conheço um app chamado "${target}".`);
      const res = bridge.openAppOrCommand(target, userApps);
      return res && res.ok === false ? fail(res.error || 'Não consegui abrir.') : { ok: true, result: `Abri ${target}.` };
    }
    case 'open_url': {
      const url = text(a.url, 2000);
      const resolved = url && /^https?:\/\//i.test(url) ? resolveLaunchTarget(url, {}) : null;
      if (!resolved || resolved.kind !== 'url') return fail('Só abro endereços http(s).');
      bridge.openAppOrCommand(resolved.value, {});
      return { ok: true, result: `Abri ${resolved.value}.` };
    }
    case 'media': {
      if (!['playpause', 'next', 'prev'].includes(a.action)) return fail('Ação de mídia inválida.');
      await bridge.sendMediaKey(a.action);
      return { ok: true, result: 'Feito.' };
    }
    case 'set_volume': {
      const level = Number(a.level);
      if (!Number.isFinite(level)) return fail('Volume inválido.');
      const v = Math.max(0, Math.min(100, Math.round(level)));
      await bridge.setSystemVolume(v);
      return { ok: true, result: `Volume em ${v}%.` };
    }
    case 'start_timer': {
      const seconds = Number(a.seconds);
      if (!Number.isInteger(seconds) || seconds < 1 || seconds > 86400) return fail('Duração inválida (1 s a 24 h).');
      const label = text(a.label, 80) || 'Timer';
      hooks.startTimer?.({ seconds, label });
      return { ok: true, result: `Timer "${label}" iniciado.` };
    }
    case 'screenshot': {
      const res = await bridge.captureScreenshot();
      return res?.ok ? { ok: true, result: `Print salvo (${res.fileName}).` } : fail('Não consegui capturar a tela.');
    }
    case 'lock_screen':
      await bridge.lockScreen();
      return { ok: true, result: 'Computador bloqueado.' };
    case 'show_desktop':
      await bridge.showDesktop();
      return { ok: true, result: 'Área de trabalho à vista.' };
    case 'add_task': {
      const title = text(a.title, 200);
      if (!title) return fail('Título da tarefa inválido.');
      const data = store.getAll();
      data.tasks.unshift({ id: `t_${Date.now()}`, title, done: false, priority: 'medium', source: 'shu', due: 'Hoje', createdAt: new Date().toISOString() });
      store.save();
      hooks.broadcast?.('store-updated', data);
      return { ok: true, result: `Tarefa criada: ${title}.` };
    }
    case 'add_memory': {
      const t = text(a.text, 500);
      if (!t) return fail('Memória vazia.');
      const data = store.getAll();
      data.memories.push({ id: `m_${Date.now()}`, text: t, category: 'geral', createdAt: new Date().toISOString() });
      store.save();
      hooks.broadcast?.('store-updated', data);
      return { ok: true, result: 'Guardei.' };
    }
    case 'get_time': {
      const d = new Date();
      const pad = (n) => String(n).padStart(2, '0');
      return { ok: true, result: `${d.toLocaleDateString('pt-BR')} ${pad(d.getHours())}:${pad(d.getMinutes())}` };
    }
  }
  return fail('Ferramenta desconhecida.');
}

module.exports = { TOOL_SPECS, runTool };
