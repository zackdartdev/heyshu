/**
 * Manual smoke test for the local brain (not run in CI).
 *   npx electron scripts/brain-smoke.cjs [modelId]
 * Downloads the model into <userData>/models if missing, loads it in the real
 * utility process and asks for a tool call. Tools are stubbed: nothing is opened.
 */
const path = require('path');
const fs = require('fs');
const os = require('os');
const { app, utilityProcess } = require('electron');
const { getModel, downloadUrl, ramGBFromBytes } = require('../electron/brain/catalog.cjs');
const { downloadFile } = require('../electron/brain/downloader.cjs');
const { createEngine } = require('../electron/brain/engine.cjs');

app.setName('HeyShu');

app.whenReady().then(async () => {
  const model = getModel(process.argv[2] || 'qwen3-0.6b');
  const dir = path.join(app.getPath('userData'), 'models');
  const dest = path.join(dir, model.file);
  if (!fs.existsSync(dest)) {
    console.log(`baixando ${model.file} (${(model.bytes / 1e6).toFixed(0)} MB)…`);
    let last = 0;
    const res = await downloadFile({
      url: downloadUrl(model), dest, sha256: model.sha256, bytes: model.bytes,
      onProgress: ({ received, total }) => {
        const pct = Math.floor((received / total) * 100);
        if (pct >= last + 10) { last = pct; console.log(`  ${pct}%`); }
      },
    });
    console.log('download:', JSON.stringify(res));
    if (!res.ok) return app.exit(1);
  }

  const calls = [];
  const engine = createEngine({
    spawnWorker: () => utilityProcess.fork(path.join(__dirname, '../electron/brain/llmWorker.mjs'), [], { serviceName: 'shu-llm' }),
    totalRamGB: ramGBFromBytes(os.totalmem()),
    runTool: async (name, args) => { calls.push({ name, args }); return { ok: true, result: `(simulado) ${name} ok` }; },
  });

  const t0 = Date.now();
  let first = 0;
  let out = '';
  const r = await engine.chat({
    requestId: 'smoke1', modelPath: dest, contextSize: model.contextSize, think: false,
    systemPrompt: 'Você é a Shu, assistente do PC. Use ferramentas quando o usuário pedir uma ação. Responda em português.',
    messages: [{ role: 'user', text: 'Abre o spotify pra mim' }],
    onToken: (t) => { if (!first) first = Date.now(); out += t; },
  });
  console.log(JSON.stringify({ tools: calls, reply: r.text.slice(0, 200), firstTokenMs: first - t0, totalMs: Date.now() - t0 }));

  const r2 = await engine.chat({
    requestId: 'smoke2', modelPath: dest, contextSize: model.contextSize, think: false,
    systemPrompt: 'Você é a Shu. Responda em português, em uma frase.',
    messages: [{ role: 'user', text: 'Qual a capital do Japão?' }],
  });
  console.log(JSON.stringify({ reply2: r2.text.slice(0, 200) }));
  engine.unload();
  app.exit(calls.some((c) => c.name === 'open_app') ? 0 : 2);
});
