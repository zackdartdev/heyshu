import { useCallback, useEffect, useState } from 'react';
import { Markdown } from '../chat/MarkdownView';
import { reportHtml } from './reportHtml';
import type { ReportSummary, ReportType } from '../types';

const KINDS: { type: ReportType; label: string; hint: string }[] = [
  { type: 'today', label: 'Meu dia', hint: 'Tarefas, agenda, hábitos e o que você fez hoje' },
  { type: 'week', label: 'Minha semana', hint: 'Os últimos sete dias' },
  { type: 'pc', label: 'Saúde do PC', hint: 'Memória, disco, processador e bateria' },
];

const when = (iso: string) => new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });

export function ReportsSection() {
  const [list, setList] = useState<ReportSummary[]>([]);
  const [current, setCurrent] = useState<{ id: string; title: string; markdown: string } | null>(null);
  const [writing, setWriting] = useState<string | null>(null);
  const [note, setNote] = useState('');

  const refresh = useCallback(async () => setList((await window.shuAPI?.reportsList()) ?? []), []);
  useEffect(() => { refresh(); }, [refresh]);

  const openReport = async (id: string, title: string) => {
    const r = await window.shuAPI?.reportsRead(id);
    if (r) setCurrent({ id, title, markdown: r.markdown });
  };

  const create = async (type: ReportType, label: string) => {
    setWriting(label);
    setNote('');
    const r = await window.shuAPI?.reportsCreate(type);
    setWriting(null);
    if (!r?.ok || !r.id) return setNote(r?.error || 'O relatório não saiu desta vez. Tente de novo.');
    if (!r.written) setNote('Sem um modelo baixado, o relatório traz só os dados.');
    await refresh();
    await openReport(r.id, label);
  };

  const exportCurrent = async () => {
    if (!current) return;
    const r = await window.shuAPI?.reportsExport({ id: current.id, html: reportHtml(current.title, current.markdown) });
    if (r?.ok) setNote(`Salvo em ${r.path}`);
    else if (!r?.cancelled) setNote('Não consegui salvar nessa pasta. Escolha outra.');
  };

  const removeCurrent = async () => {
    if (!current) return;
    await window.shuAPI?.reportsRemove(current.id);
    setCurrent(null);
    await refresh();
  };

  if (current) {
    return (
      <div className="cf-pane">
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <button type="button" className="cf-ghost" onClick={() => { setCurrent(null); setNote(''); }}>Voltar</button>
          <span style={{ flex: 1 }} />
          <button type="button" className="cf-ghost" onClick={removeCurrent}>Apagar</button>
          <button type="button" className="cf-primary" onClick={exportCurrent}>Exportar</button>
        </div>
        <p className="cf-note" role="status">{note}</p>
        <article className="cf-mock" style={{ padding: '24px 28px', fontSize: 14.5, lineHeight: 1.6 }}><Markdown text={current.markdown} /></article>
      </div>
    );
  }

  return (
    <div className="cf-pane">
      <h3>Relatórios</h3>
      <p className="lead">A Shu junta os dados, escreve um resumo neste PC e mostra no fim exatamente em que se baseou.</p>
      <div className="cf-mock">
        {KINDS.map((k) => (
          <button key={k.type} type="button" className="cf-row" disabled={!!writing} onClick={() => create(k.type, k.label)}>
            <span><b>{k.label}</b><span className="sub" style={{ display: 'block' }}>{k.hint}</span></span>
            <span className="sub">{writing === k.label ? 'Escrevendo…' : 'Escrever'}</span>
          </button>
        ))}
      </div>
      <p className="cf-note" role="status">{writing ? 'Pode levar um minuto na primeira vez, enquanto o modelo carrega.' : note}</p>
      {list.length > 0 && (
        <div className="cf-mock">
          {list.map((r) => (
            <button key={r.id} type="button" className="cf-row" onClick={() => openReport(r.id, r.title)}><b>{r.title}</b><span className="sub">{when(r.createdAt)}</span></button>
          ))}
        </div>
      )}
    </div>
  );
}
