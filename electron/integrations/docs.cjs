/** Text search in folders the user picked (notes, an Obsidian vault). Local only, read only. */
const fs = require('fs/promises');
const path = require('path');

const EXTENSIONS = new Set(['.md', '.markdown', '.txt', '.csv', '.org', '.rst']);
const MAX_FILES = 3000;
const MAX_BYTES = 1024 * 1024;
const MAX_RESULTS = 5;
const SNIPPET = 400;
const READ_CHARS = 6000;

const MAX_TOTAL = 40 * 1024 * 1024;

// Without accents or case. Composed text keeps its length, so an index found here works there too
const fold = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const label = (root, file) => [path.basename(root), ...path.relative(root, file).split(path.sep)].join('/');

async function listFiles(root) {
  const out = [];
  const queue = [root];
  while (queue.length && out.length < MAX_FILES) {
    const dir = queue.shift();
    const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => []);
    for (const e of entries) {
      if (e.name.startsWith('.') || e.name === 'node_modules' || e.isSymbolicLink()) continue;
      const full = path.join(dir, e.name);
      if (e.isDirectory()) queue.push(full);
      else if (EXTENSIONS.has(path.extname(e.name).toLowerCase()) && out.length < MAX_FILES) out.push(full);
    }
  }
  return out;
}

async function readText(file) {
  const stat = await fs.stat(file).catch(() => null);
  if (!stat?.isFile() || stat.size > MAX_BYTES) return null;
  return (await fs.readFile(file, 'utf8').catch(() => null))?.normalize('NFC') ?? null;
}

function score(name, text, terms) {
  const n = fold(name);
  const t = fold(text);
  let points = 0;
  let first = -1;
  for (const term of terms) {
    const at = t.indexOf(term);
    const hits = at < 0 ? 0 : Math.min(5, t.split(term).length - 1);
    if (n.includes(term)) points += 5;
    if (hits) {
      points += 3 + hits;
      if (first < 0 || at < first) first = at;
    }
  }
  return { points, first: Math.max(0, first) };
}

async function searchDocs(folders, query) {
  const all = fold(String(query).normalize('NFC')).split(/[^a-z0-9]+/).filter(Boolean);
  const long = all.filter((w) => w.length > 2);
  const terms = [...new Set(long.length ? long : all)].slice(0, 8);
  if (!terms.length) return [];
  const found = [];
  let read = 0;
  for (const { path: root } of folders) {
    for (const file of await listFiles(root)) {
      const text = await readText(file);
      if (text === null) continue;
      read += text.length;
      if (read > MAX_TOTAL) break;
      const s = score(path.basename(file), text, terms);
      if (!s.points) continue;
      const start = Math.max(0, s.first - 80);
      found.push({ file: label(root, file), points: s.points, snippet: text.slice(start, start + SNIPPET).trim() });
    }
  }
  return found.sort((a, b) => b.points - a.points).slice(0, MAX_RESULTS).map(({ file, snippet }) => ({ file, snippet }));
}

/** Opens a file by the name searchDocs gave; never anything outside the chosen folders. */
async function readDoc(folders, name) {
  const [base, ...rest] = String(name).split('/');
  for (const { path: root } of folders) {
    if (path.basename(root) !== base || !rest.length || rest.some((part) => part.startsWith('.'))) continue;
    const [realRoot, real] = await Promise.all([fs.realpath(root), fs.realpath(path.join(root, ...rest))]).catch(() => []);
    if (!real || !real.startsWith(realRoot + path.sep) || !EXTENSIONS.has(path.extname(real).toLowerCase())) continue;
    const text = await readText(real);
    if (text !== null) return text.slice(0, READ_CHARS);
  }
  return null;
}

module.exports = { searchDocs, readDoc };
