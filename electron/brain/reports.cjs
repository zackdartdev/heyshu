/**
 * Reports Shu writes on request (spec 15.6). The facts come from the app's own data, so every report
 * ends with exactly what it was based on; the local model only turns them into text.
 */
const fs = require('fs');
const path = require('path');

const TYPES = { today: 'Meu dia', week: 'Minha semana', pc: 'Saúde do PC' };
const ID = /^\d{4}-\d{2}-\d{2}-\d{6}-(today|week|pc)$/;
const DAY_MS = 24 * 60 * 60 * 1000;

const pad = (n) => String(n).padStart(2, '0');
const reportId = (type, d) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}-${type}`;

const bullets = (items) => items.map((x) => `- ${x}`).join('\n');
const MAX_ITEMS = 25; // keeps the facts inside the model's context
const section = (title, items) => {
  if (!items.length) return '';
  const extra = items.length > MAX_ITEMS ? [`e mais ${items.length - MAX_ITEMS}`] : [];
  return `### ${title}\n${bullets([...items.slice(0, MAX_ITEMS), ...extra])}`;
};

function activityFacts(data, since) {
  const recent = (x) => new Date(x.updatedAt || x.createdAt || x.timestamp || x.date || 0) >= since;
  const tasks = data.tasks || [];
  return [
    section('Tarefas abertas', tasks.filter((t) => !t.done).map((t) => t.title)),
    section('Tarefas concluídas', tasks.filter((t) => t.done && new Date(t.completedAt || 0) >= since).map((t) => t.title)),
    section('Agenda de hoje', (data.schedule || []).map((s) => `${s.time} ${s.title}${s.done ? ' (feito)' : ''}`)),
    section('Hábitos', (data.habits || []).map((h) => `${h.title}: ${h.doneToday ? 'feito hoje' : 'ainda não'}`)),
    section('Conversas com a Shu', (data.chats || []).filter((c) => c.messages?.length && recent(c)).map((c) => c.title)),
    section('Memórias novas', (data.memories || []).filter(recent).map((m) => m.text)),
    section('Arquivos trocados com o celular', (data.transfers || []).filter(recent).map((t) => t.name || t.fileName || 'arquivo')),
  ];
}

function pcFacts(stats) {
  if (!stats) return [];
  return [
    section('Este computador', [
      `Processador: ${stats.cpuModel}, uso de ${Math.round(stats.cpuPercent)}%`,
      `Memória: ${stats.memUsedGB} de ${stats.memTotalGB} GB em uso (${Math.round(stats.memPercent)}%)`,
      `Disco: ${stats.disk?.freeGB} GB livres de ${stats.disk?.totalGB} GB`,
      `Bateria: ${stats.battery?.percent}%${stats.battery?.charging ? ', carregando' : ''}`,
      `Ligado há ${Math.round(stats.uptimeHours)} horas`,
    ]),
  ];
}

/** Deterministic facts, as Markdown. */
function collectFacts(type, { data, stats, now }) {
  if (type === 'pc') return pcFacts(stats).filter(Boolean).join('\n\n');
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const since = type === 'week' ? new Date(midnight.getTime() - 6 * DAY_MS) : midnight;
  return activityFacts(data, since).filter(Boolean).join('\n\n');
}

const SYSTEM =
  'Você escreve relatórios curtos e claros em português do Brasil, em Markdown. Use somente os dados recebidos: ' +
  'não invente números, nomes nem compromissos. Comece por um resumo de duas frases. Depois, até cinco tópicos com o ' +
  'que merece atenção e o próximo passo. Não repita a lista de dados e não escreva título.';

function composeReport({ type, now, text, facts }) {
  const date = now.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  return [`# ${TYPES[type]}`, date, text?.trim(), '## Dados usados', facts || 'Nada registrado neste período.'].filter(Boolean).join('\n\n') + '\n';
}

function createReports({ dir, store, getStats, write, now = () => new Date() }) {
  const file = (id) => (ID.test(String(id)) ? path.join(dir, `${id}.md`) : null);

  function list() {
    if (!fs.existsSync(dir)) return [];
    return fs.readdirSync(dir)
      .map((f) => f.replace(/\.md$/, ''))
      .filter((id) => ID.test(id))
      .sort()
      .reverse()
      .map((id) => {
        const [y, m, d, t, type] = id.split('-');
        return { id, type, title: TYPES[type], createdAt: new Date(y, m - 1, d, t.slice(0, 2), t.slice(2, 4), t.slice(4)).toISOString() };
      });
  }

  function read(id) {
    const f = file(id);
    return f && fs.existsSync(f) ? { id, markdown: fs.readFileSync(f, 'utf-8') } : null;
  }

  async function create(type) {
    if (!Object.hasOwn(TYPES, type)) return { ok: false, error: 'Tipo de relatório desconhecido.' };
    const at = now();
    const stats = type === 'pc' ? await getStats() : null;
    const facts = collectFacts(type, { data: store.getAll(), stats, now: at });
    let text = '';
    let written = false;
    if (facts) {
      const r = await write({ system: SYSTEM, prompt: `Relatório: ${TYPES[type]}.\n\nDados:\n${facts}` });
      if (r?.aborted) return { ok: false, error: 'O relatório parou porque a Shu está respondendo em outra conversa. Tente de novo daqui a pouco.' };
      text = r?.text || '';
      written = !!text;
    }
    const id = reportId(type, at);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(file(id), composeReport({ type, now: at, text, facts }), 'utf-8');
    return { ok: true, id, written };
  }

  function remove(id) {
    const f = file(id);
    if (!f) return { ok: false };
    fs.rmSync(f, { force: true });
    return { ok: true };
  }

  return { list, read, create, remove };
}

module.exports = { createReports, collectFacts, composeReport, reportId, TYPES };
