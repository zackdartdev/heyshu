/**
 * MCP client: connects to the servers the user added (a program on this PC or a web address) and
 * offers their tools to the local model. Every tool asks first until the user says otherwise.
 */
const { Client } = require('@modelcontextprotocol/sdk/client/index.js');
const { StdioClientTransport, getDefaultEnvironment } = require('@modelcontextprotocol/sdk/client/stdio.js');
const { StreamableHTTPClientTransport } = require('@modelcontextprotocol/sdk/client/streamableHttp.js');
const { toLocalSchema, dropNulls } = require('./schema.cjs');

const CONNECT_MS = 60000; // the first run of an npx server downloads it
const CALL_MS = 60000;
const DEFAULT_TOOLS = 8; // a small model gets lost with more
const MAX_TOOLS = 12; // each one takes room in the model's context
const MAX_LISTED = 100;
const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]'];

/** Splits a command line, keeping "quoted parts" together. */
function parseCommand(line) {
  const parts = [...String(line).matchAll(/"([^"]*)"|(\S+)/g)].map((m) => m[1] ?? m[2]);
  return { command: parts[0] || '', args: parts.slice(1) };
}

/** KEY=value lines. */
function parseEnv(text) {
  const pairs = String(text || '').split(/\r?\n/).map((l) => /^\s*([A-Za-z_]\w*)\s*=\s*(.*?)\s*$/.exec(l)).filter(Boolean);
  return Object.fromEntries(pairs.map((m) => [m[1], m[2]]));
}

/** Checks what the user typed. Returns { server } or { error }. */
function validateServer({ name, transport, target, token } = {}) {
  const clean = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
  const server = { name: clean(name, 40), transport, target: clean(target, 1000), token: clean(token, 4000) };
  if (!server.name) return { error: 'Dê um nome para este servidor.' };
  if (transport === 'stdio') return parseCommand(server.target).command ? { server } : { error: 'Escreva o comando que inicia o servidor.' };
  if (transport !== 'http') return { error: 'Tipo de conexão desconhecido.' };
  try {
    const url = new URL(server.target);
    if (url.protocol === 'https:' || (url.protocol === 'http:' && LOCAL_HOSTS.includes(url.hostname))) return { server };
  } catch { /* not an address: same message */ }
  return { error: 'O endereço precisa começar com https://.' };
}

function defaultTransport(server) {
  if (server.transport === 'http') {
    const requestInit = server.token ? { headers: { Authorization: `Bearer ${server.token}` } } : undefined;
    return new StreamableHTTPClientTransport(new URL(server.target), { requestInit });
  }
  return new StdioClientTransport({ ...parseCommand(server.target), env: { ...getDefaultEnvironment(), ...parseEnv(server.token) }, stderr: 'ignore' });
}

function friendlyError(err) {
  const m = String(err?.message || err);
  if (err?.code === 'ENOENT' || /ENOENT/.test(m)) return 'Não encontrei esse programa neste PC.';
  if (/\b(401|403)\b|unauthorized/i.test(m)) return 'O servidor recusou o acesso. Confira a chave.';
  if (/timed out|timeout/i.test(m)) return 'O servidor demorou demais para responder.';
  if (/connection closed/i.test(m)) return 'O servidor fechou logo depois de abrir. Confira o comando e as variáveis.';
  return m.slice(0, 200);
}

const safeName = (s) => s.normalize('NFD').replace(/[^A-Za-z0-9_]+/g, '_').replace(/^_+|_+$/g, '');

function createMcpHub({ servers, onChange = () => {}, transportFor = defaultTransport }) {
  const live = new Map(); // server id -> { client, state, error, tools }
  const current = (id, entry) => live.get(id) === entry;

  async function connect(server) {
    await disconnect(server.id);
    const client = new Client({ name: 'HeyShu', version: '1.2.0' });
    const entry = { client, state: 'connecting', error: null, tools: [] };
    live.set(server.id, entry);
    onChange();
    try {
      await client.connect(transportFor(server), { timeout: CONNECT_MS });
      const { tools } = await client.listTools(undefined, { timeout: CALL_MS });
      if (!current(server.id, entry)) return void (await client.close());
      entry.tools = tools.slice(0, MAX_LISTED);
      entry.state = 'on';
      client.onclose = () => {
        if (!current(server.id, entry)) return;
        Object.assign(entry, { state: 'error', error: 'O servidor se desconectou.', tools: [] });
        onChange();
      };
    } catch (err) {
      await client.close().catch(() => {});
      Object.assign(entry, { state: 'error', error: friendlyError(err) });
    }
    if (current(server.id, entry)) onChange();
  }

  async function disconnect(id) {
    const entry = live.get(id);
    live.delete(id);
    await entry?.client.close().catch(() => {});
  }

  /** A listed tool plus the user's choices for it. */
  function toolsOf(server) {
    return (live.get(server.id)?.tools || []).map((t, i) => {
      const pref = (server.tools || []).find((p) => p.name === t.name);
      return { name: t.name, description: String(t.description || '').slice(0, 200), inputSchema: t.inputSchema, enabled: pref?.enabled ?? i < DEFAULT_TOOLS, ask: pref?.ask ?? true };
    });
  }

  /** Map of the name the model sees -> { server, tool }. */
  function offered() {
    const out = new Map();
    for (const server of servers().filter((s) => s.enabled)) {
      for (const tool of toolsOf(server).filter((t) => t.enabled)) {
        const base = `mcp_${safeName(server.name)}_${safeName(tool.name)}`.slice(0, 60);
        let name = base;
        for (let n = 2; out.has(name); n++) name = `${base}_${n}`;
        if (out.size < MAX_TOOLS) out.set(name, { server, tool });
      }
    }
    return out;
  }

  const specs = () => Object.fromEntries([...offered()].map(([name, { server, tool }]) => [name, { description: `[${server.name}] ${tool.description || tool.name}`, schema: toLocalSchema(tool.inputSchema) }]));

  async function call({ server, tool }, args, signal) {
    const entry = live.get(server.id);
    if (entry?.state !== 'on') return { ok: false, error: `${server.name} não está conectado.` };
    try {
      const r = await entry.client.callTool({ name: tool.name, arguments: dropNulls(args || {}) }, undefined, { timeout: CALL_MS, signal });
      const text = (r.content || []).filter((c) => c.type === 'text').map((c) => c.text).join('\n');
      return r.isError ? { ok: false, error: text.slice(0, 500) || 'A ferramenta falhou.' } : { ok: true, result: text || 'Feito.' };
    } catch (err) {
      return { ok: false, error: friendlyError(err) };
    }
  }

  const status = () => servers().map((s) => {
    const entry = live.get(s.id);
    return {
      id: s.id, name: s.name, transport: s.transport, target: s.target.split('?')[0], enabled: s.enabled, hasToken: !!s.token,
      state: entry?.state || 'off', error: entry?.error || null,
      tools: toolsOf(s).map(({ inputSchema, ...t }) => t),
    };
  });

  return {
    connect, disconnect, offered, specs, call, status,
    start: () => Promise.all(servers().filter((s) => s.enabled).map(connect)),
    stop: () => Promise.all([...live.keys()].map(disconnect)),
  };
}

module.exports = { createMcpHub, validateServer, parseCommand, parseEnv };
