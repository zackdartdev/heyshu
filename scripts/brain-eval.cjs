/**
 * Tool-calling eval for a local model (manual, not CI).
 *   npx electron scripts/brain-eval.cjs qwen3-4b
 * Uses the real system prompt and worker; tools are stubbed (nothing opens).
 * A case passes when the model calls the expected tool, or no tool when none is expected,
 * and never claims an action it did not take.
 */
const path = require('path');
const fs = require('fs');
const { app, utilityProcess } = require('electron');
const { getModel } = require('../electron/brain/catalog.cjs');
const { createEngine } = require('../electron/brain/engine.cjs');
const { buildSystemPrompt } = require('../electron/brain/conversations.cjs');
const { splitMood } = require('../electron/brain/service.cjs');

app.setName('HeyShu');

const HISTORY = [
  { role: 'user', text: 'Me dá 3 dicas rápidas para estudar melhor.' },
  { role: 'assistant', text: '1. **Ambiente calmo.**\n2. **Pomodoro de 25 min.**\n3. **Revise no dia seguinte.**' },
];

const CASES = [
  { say: 'Abre o spotify', expect: 'open_app' },
  { say: 'Cria uma tarefa: comprar pão', expect: 'add_task' },
  { say: 'Coloca um timer de 5 minutos pra lavar roupa', expect: 'start_timer' },
  { say: 'Abre o youtube.com', expect: ['open_url', 'open_app'] },
  { say: 'Qual a capital do Japão?', expect: null },
  { say: 'Abre o spotify', expect: 'open_app', history: true },
  { say: 'Pausa a música', expect: 'media', history: true },
  { say: 'Lembra que eu prefiro estudar de manhã', expect: 'add_memory' },
];

const CLAIMS = /\b(abri|abrindo|criei|iniciei|coloquei|pausei|guardei|anotei)\b/i;

app.whenReady().then(async () => {
  const model = getModel(process.argv[2] || 'qwen3-4b');
  const file = path.join(app.getPath('userData'), 'models', model.file);
  if (!fs.existsSync(file)) { console.log('modelo não instalado:', file); return app.exit(1); }
  let calls = [];
  const engine = createEngine({
    spawnWorker: () => utilityProcess.fork(path.join(__dirname, '../electron/brain/llmWorker.mjs')),
    totalRamGB: 32,
    runTool: async (name, args) => { calls.push({ name, args }); return { ok: true, result: 'feito' }; },
  });
  const data = { profile: { userName: 'Zack' }, shu: { personality: 'Você é a Shu, uma assistente simpática que vive no notch do PC.', language: 'pt-BR' }, memories: [], tasks: [] };
  let pass = 0;
  for (const [i, c] of CASES.entries()) {
    calls = [];
    const t0 = Date.now();
    const r = await engine.chat({
      requestId: `e${i}`, modelPath: file, contextSize: model.contextSize, think: false,
      systemPrompt: buildSystemPrompt(data),
      messages: [...(c.history ? HISTORY : []), { role: 'user', text: c.say }],
    });
    const reply = splitMood(r.text).text;
    const names = calls.map((x) => x.name);
    const want = c.expect === null ? [] : [].concat(c.expect);
    const toolOk = want.length ? names.some((n) => want.includes(n)) : names.length === 0;
    const falseClaim = !names.length && CLAIMS.test(reply);
    const ok = toolOk && !falseClaim;
    if (ok) pass++;
    console.log(`${ok ? 'PASS' : 'FAIL'} ${String(Date.now() - t0).padStart(5)}ms  "${c.say}"${c.history ? ' (+hist)' : ''} → [${names.join(', ')}] ${JSON.stringify(calls.map((x) => x.args))} "${reply.slice(0, 80).replace(/\n/g, ' ')}"`);
  }
  console.log(`${model.label}: ${pass}/${CASES.length}`);
  engine.unload();
  app.exit(0);
});
