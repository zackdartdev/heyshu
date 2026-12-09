/**
 * Optional Google connection: Calendar, Tasks and Drive search. Desktop OAuth with PKCE: the system
 * browser signs in and comes back to a port on this PC. Data goes straight from Google to this PC.
 */
const http = require('http');
const crypto = require('crypto');

const SCOPES = {
  calendar: 'https://www.googleapis.com/auth/calendar.events',
  tasks: 'https://www.googleapis.com/auth/tasks',
  drive: 'https://www.googleapis.com/auth/drive.metadata.readonly',
};
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const SIGN_IN_MS = 3 * 60 * 1000;
const FETCH_MS = 15000;
const TOOL_SCOPE = { google_events: 'calendar', google_create_event: 'calendar', google_tasks: 'tasks', google_add_task: 'tasks', google_drive_search: 'drive' };
const WRITES = ['google_create_event', 'google_add_task'];

const str = (description) => ({ type: 'string', description });
const int = (description) => ({ type: 'integer', description });
const SPECS = {
  google_events: { description: 'Lista os compromissos do Google Agenda nos próximos dias.', schema: { type: 'object', properties: { days: int('Quantos dias, de 1 a 14. 1 = hoje') } } },
  google_create_event: { description: 'Cria um compromisso no Google Agenda.', schema: { type: 'object', properties: { title: str('Título'), start: str('Início no formato AAAA-MM-DDTHH:MM'), minutes: int('Duração em minutos') } } },
  google_tasks: { description: 'Lista as tarefas abertas do Google Tarefas.' },
  google_add_task: { description: 'Cria uma tarefa no Google Tarefas. Use só se a pessoa disser Google.', schema: { type: 'object', properties: { title: str('Título') } } },
  google_drive_search: { description: 'Procura arquivos no Google Drive pelo nome.', schema: { type: 'object', properties: { name: str('Parte do nome') } } },
};

const page = (text) => `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>Shu</title><body style="background:#000;color:#fff;font:18px system-ui;display:grid;place-items:center;height:100vh;margin:0"><p>${text}</p>`;
const pad = (n) => String(n).padStart(2, '0');
const localStamp = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:00`;

/** Waits for the browser to come back with a code. */
function listenForCode(state, signal) {
  return new Promise((resolve, reject) => {
    let settle = null;
    const code = new Promise((ok, no) => { settle = (err, value) => (err ? no(err) : ok(value)); });
    code.catch(() => {}); // the caller may not be waiting yet
    const server = http.createServer((req, res) => {
      const url = new URL(req.url, 'http://127.0.0.1');
      if (url.pathname !== '/' || url.searchParams.get('state') !== state) return void res.writeHead(404).end();
      const value = url.searchParams.get('code');
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', Connection: 'close' });
      res.end(page(value ? 'Tudo certo. Pode voltar para a Shu.' : 'Nada foi conectado. Pode fechar esta aba.'));
      finish(value ? null : new Error('Você não autorizou a conexão.'), value);
    });
    const timer = setTimeout(() => finish(new Error('O login demorou demais. Tente de novo.')), SIGN_IN_MS);
    function finish(err, value) {
      clearTimeout(timer);
      server.close();
      settle(err, value);
    }
    signal.addEventListener('abort', () => finish(new Error('cancelled')), { once: true });
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => resolve({ redirect: `http://127.0.0.1:${server.address().port}`, code }));
  });
}

/** client: { id, secret } or null when this build has none. get/set: the saved { token, scope } or null. */
function createGoogle({ client, get, set, openExternal, fetchFn = fetch, now = () => new Date() }) {
  let access = null; // { token, until }
  let attempt = null;

  async function post(url, form) {
    const res = await fetchFn(url, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(form).toString(), signal: AbortSignal.timeout(FETCH_MS) });
    return { ok: res.ok, data: await res.json().catch(() => ({})) };
  }

  const remember = (data) => { access = { token: data.access_token, until: Date.now() + (data.expires_in - 60) * 1000 }; };

  async function connect() {
    if (!client) return { ok: false, error: 'Esta versão ainda não tem acesso ao Google.' };
    attempt?.abort();
    const mine = new AbortController();
    attempt = mine;
    try {
      const verifier = crypto.randomBytes(48).toString('base64url');
      const state = crypto.randomBytes(24).toString('base64url');
      const { redirect, code } = await listenForCode(state, mine.signal);
      const params = new URLSearchParams({
        client_id: client.id, redirect_uri: redirect, response_type: 'code', scope: Object.values(SCOPES).join(' '), state,
        code_challenge: crypto.createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256',
        access_type: 'offline', prompt: 'consent',
      });
      await openExternal(`https://accounts.google.com/o/oauth2/v2/auth?${params}`);
      const r = await post(TOKEN_URL, { grant_type: 'authorization_code', code: await code, client_id: client.id, client_secret: client.secret || '', redirect_uri: redirect, code_verifier: verifier });
      if (!r.ok || !r.data.refresh_token) return { ok: false, error: 'O Google não concluiu a conexão. Tente de novo.' };
      remember(r.data);
      set({ token: r.data.refresh_token, scope: r.data.scope || '' });
      return { ok: true };
    } catch (err) {
      return { ok: false, cancelled: err.message === 'cancelled', error: err.message };
    } finally {
      mine.abort(); // closes the port if the browser never came back
      if (attempt === mine) attempt = null;
    }
  }

  async function disconnect() {
    const saved = get();
    access = null;
    set(null);
    if (saved?.token) await post('https://oauth2.googleapis.com/revoke', { token: saved.token }).catch(() => {});
    return { ok: true };
  }

  async function accessToken() {
    if (access && access.until > Date.now()) return access.token;
    const saved = get();
    if (!saved?.token) throw new Error('O Google não está conectado.');
    const r = await post(TOKEN_URL, { grant_type: 'refresh_token', refresh_token: saved.token, client_id: client.id, client_secret: client.secret || '' });
    if (r.data.error === 'invalid_grant') {
      set(null);
      throw new Error('A conexão com o Google expirou. Conecte de novo em ShuStudio → Integrações.');
    }
    if (!r.ok) throw new Error('O Google não respondeu. Tente de novo.');
    remember(r.data);
    return access.token;
  }

  async function api(url, body) {
    const res = await fetchFn(url, {
      method: body ? 'POST' : 'GET',
      headers: { Authorization: `Bearer ${await accessToken()}`, 'Content-Type': 'application/json' },
      body: body && JSON.stringify(body), signal: AbortSignal.timeout(FETCH_MS),
    });
    if (!res.ok) throw new Error(`O Google recusou o pedido (${res.status}).`);
    return res.json();
  }

  async function listEvents({ days }) {
    const count = Math.min(14, Math.max(1, Math.round(Number(days)) || 1));
    const start = now();
    const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + count);
    const q = new URLSearchParams({ timeMin: start.toISOString(), timeMax: end.toISOString(), singleEvents: 'true', orderBy: 'startTime', maxResults: '20' });
    const { items = [] } = await api(`https://www.googleapis.com/calendar/v3/calendars/primary/events?${q}`);
    return items.map((e) => `${(e.start?.dateTime || e.start?.date || '').slice(0, 16).replace('T', ' ')} ${e.summary || 'Sem título'}`).join('\n') || 'Nenhum compromisso.';
  }

  async function createEvent({ title, start, minutes }) {
    const name = String(title || '').trim().slice(0, 200);
    const from = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(start) ? new Date(start.slice(0, 16)) : null;
    if (!name || !from || Number.isNaN(from.getTime())) throw new Error('Preciso do título e do início, como 2026-12-10T15:00.');
    const duration = Math.min(1440, Math.max(5, Math.round(Number(minutes)) || 60));
    const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    await api('https://www.googleapis.com/calendar/v3/calendars/primary/events', {
      summary: name,
      start: { dateTime: localStamp(from), timeZone },
      end: { dateTime: localStamp(new Date(from.getTime() + duration * 60000)), timeZone },
    });
    return `Compromisso criado: ${name}.`;
  }

  async function listTasks() {
    const { items = [] } = await api('https://tasks.googleapis.com/tasks/v1/lists/@default/tasks?showCompleted=false&maxResults=30');
    return items.map((t) => t.title).filter(Boolean).join('\n') || 'Nenhuma tarefa aberta.';
  }

  async function addTask({ title }) {
    const name = String(title || '').trim().slice(0, 200);
    if (!name) throw new Error('Preciso do título da tarefa.');
    await api('https://tasks.googleapis.com/tasks/v1/lists/@default/tasks', { title: name });
    return `Tarefa criada no Google: ${name}.`;
  }

  async function searchDrive({ name }) {
    const term = String(name || '').replace(/[^\p{L}\p{N} ._-]/gu, ' ').trim().slice(0, 100);
    if (!term) throw new Error('Preciso de parte do nome do arquivo.');
    const q = new URLSearchParams({ q: `name contains '${term}' and trashed = false`, fields: 'files(name,webViewLink)', pageSize: '10' });
    const { files = [] } = await api(`https://www.googleapis.com/drive/v3/files?${q}`);
    return files.map((f) => `${f.name}: ${f.webViewLink}`).join('\n') || 'Nenhum arquivo com esse nome.';
  }

  const RUN = { google_events: listEvents, google_create_event: createEvent, google_tasks: listTasks, google_add_task: addTask, google_drive_search: searchDrive };

  /** Only what the user granted on Google's own screen. */
  function specs() {
    const saved = client && get();
    if (!saved?.token) return {};
    const granted = new Set(String(saved.scope).split(' '));
    return Object.fromEntries(Object.entries(SPECS).filter(([name]) => granted.has(SCOPES[TOOL_SCOPE[name]])));
  }

  async function run(name, args) {
    try {
      return { ok: true, result: await RUN[name](args || {}) };
    } catch (err) {
      return { ok: false, error: ['TimeoutError', 'TypeError'].includes(err.name) ? 'Sem conexão com o Google.' : err.message };
    }
  }

  return { connect, disconnect, specs, run, asks: (name) => WRITES.includes(name), status: () => ({ available: !!client, connected: !!get()?.token }) };
}

module.exports = { createGoogle, SCOPES };
