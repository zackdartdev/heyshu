import { describe, it, expect, vi } from 'vitest';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { reportHtml } from '../src/studio/reportHtml';

const require = createRequire(import.meta.url);
const { createReports, collectFacts } = require('../electron/brain/reports.cjs');

const NOW = new Date(2026, 11, 9, 14, 30, 5);
const data = {
  tasks: [{ title: 'Comprar pão', done: false }, { title: 'Enviar contrato', done: true }],
  memories: [
    { text: 'Prefere estudar de manhã', createdAt: new Date(2026, 11, 9, 9).toISOString() },
    { text: 'Memória da semana', createdAt: new Date(2026, 11, 5).toISOString() },
    { text: 'Memória antiga', createdAt: new Date(2026, 0, 1).toISOString() },
  ],
  chats: [{ title: 'Viagem', updatedAt: new Date(2026, 11, 9, 8).toISOString(), messages: [{}] }, { title: 'Vazia', updatedAt: NOW.toISOString(), messages: [] }],
};
const setup = (write = vi.fn(async () => ({ text: 'Resumo do dia.' }))) => {
  const dir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'shu-rep-')), 'reports');
  const getStats = vi.fn(async () => ({ cpuModel: 'X7', cpuPercent: 12.4, memUsedGB: 10, memTotalGB: 32, memPercent: 31, disk: { freeGB: 90, totalGB: 500 }, battery: { percent: 80, charging: true }, uptimeHours: 5 }));
  return { dir, write, reports: createReports({ dir, store: { getAll: () => data }, getStats, write, now: () => NOW }) };
};

describe('report facts', () => {
  it('limits activity to the period', () => {
    const today = collectFacts('today', { data, now: NOW });
    expect(today).toContain('Prefere estudar de manhã');
    expect(today).not.toMatch(/Memória da semana|Memória antiga|Vazia/);
    const week = collectFacts('week', { data, now: NOW });
    expect(week).toContain('Memória da semana');
    expect(week).not.toContain('Memória antiga');
  });
});

describe('report size', () => {
  it('caps long lists and counts only tasks finished in the period', () => {
    const open = Array.from({ length: 40 }, (_, i) => ({ title: `t${i}`, done: false }));
    const tasks = [...open, { title: 'de ontem', done: true, completedAt: '2026-12-08T10:00:00Z' }, { title: 'de hoje', done: true, completedAt: NOW.toISOString() }];
    const facts = collectFacts('today', { data: { tasks }, now: NOW });
    expect(facts).toContain('e mais 15');
    expect(facts).toContain('de hoje');
    expect(facts).not.toContain('de ontem');
  });
});

describe('reports', () => {
  it('writes with the model, appends the facts, lists and deletes', async () => {
    const { reports, write } = setup();
    const r = await reports.create('today');
    expect(r).toEqual({ ok: true, id: '2026-12-09-143005-today', written: true });
    expect(write.mock.calls[0][0].prompt).toContain('Comprar pão');
    const md = reports.read(r.id).markdown;
    expect(md).toMatch(/^# Meu dia/);
    expect(md).toContain('Resumo do dia.');
    expect(md).toContain('## Dados usados');
    expect(reports.list()[0]).toMatchObject({ id: r.id, title: 'Meu dia' });
    reports.remove(r.id);
    expect(reports.list()).toEqual([]);
  });

  it('works without a model: facts only', async () => {
    const { reports } = setup(vi.fn(async () => null) as any);
    const r = await reports.create('pc');
    expect(r).toMatchObject({ ok: true, written: false });
    expect(reports.read(r.id).markdown).toContain('90 GB livres');
  });

  it('saves nothing when interrupted', async () => {
    const { reports, dir } = setup(vi.fn(async () => ({ text: 'meio', aborted: true })) as any);
    expect((await reports.create('today')).ok).toBe(false);
    expect(fs.existsSync(dir)).toBe(false);
  });

  it('never leaves its own folder', async () => {
    const { reports, dir } = setup();
    fs.mkdirSync(dir, { recursive: true });
    const outside = path.join(dir, '..', 'secret.md');
    fs.writeFileSync(outside, 'x');
    expect(reports.read('../secret')).toBeNull();
    expect(reports.remove('../secret')).toEqual({ ok: false });
    expect(fs.existsSync(outside)).toBe(true);
    expect((await reports.create('constructor')).ok).toBe(false);
  });
});

describe('reportHtml', () => {
  it('escapes everything and keeps the structure', () => {
    const html = reportHtml('<b>x</b>', '# Olá\n- **um** <img src=x onerror=alert(1)>\n\n[s](javascript:alert(1))');
    expect(html).toContain('<h1>Olá</h1>');
    expect(html).toContain('<strong>um</strong>');
    expect(html).not.toMatch(/<img|<b>x|href="javascript/);
  });
});
