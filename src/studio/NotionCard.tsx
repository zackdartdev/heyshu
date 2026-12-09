import { useState } from 'react';
import type { StoreData } from '../types';

export function NotionCard({ store, update }: { store: StoreData; update: (section: string, patch: unknown) => Promise<void> }) {
  const { notion } = store;
  const [token, setToken] = useState('');
  const [databases, setDatabases] = useState<{ id: string; title: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');

  const run = async (action: () => Promise<string>) => {
    setBusy(true);
    setNote(await action().catch(() => 'Não deu certo desta vez. Tente de novo.'));
    setBusy(false);
  };

  const loadDatabases = (key: string) => run(async () => {
    const r = await window.shuAPI?.notionTest(key);
    if (!r?.ok) return `O Notion recusou: ${r?.error || 'sem resposta'}`;
    setDatabases(r.databases || []);
    setToken('');
    return r.databases?.length ? 'Escolha a lista que a Shu deve acompanhar.' : 'Nenhuma lista encontrada. No Notion, compartilhe uma com a sua integração.';
  });

  const sync = () => run(async () => {
    const r = await window.shuAPI?.notionSync();
    return r?.ok ? 'Tarefas atualizadas.' : `Não sincronizou: ${r?.error || 'sem resposta'}`;
  });

  const disconnect = async () => {
    await update('notion', { token: '', connected: false, tasksDatabaseId: '', workspaceName: '', cachedPages: [] });
    setDatabases([]);
    setNote('');
  };

  return (
    <div className="cf-mock">
      <div className="cf-row">
        <div><b>Notion</b><div className="sub">{notion.connected ? `Conectado a ${notion.workspaceName}.` : 'Traz as tarefas de uma lista sua. Crie uma chave em notion.so/profile/integrations.'}</div></div>
        {notion.connected && (
          <div style={{ display: 'flex', gap: 6 }}>
            <button type="button" className="cf-ghost" onClick={disconnect}>Desconectar</button>
            <button type="button" className="cf-subtle" disabled={busy} onClick={() => loadDatabases(notion.token)}>Escolher lista</button>
            {notion.tasksDatabaseId && <button type="button" className="cf-subtle" disabled={busy} onClick={sync}>Sincronizar</button>}
          </div>
        )}
      </div>
      {!notion.connected && (
        <form className="cf-row" onSubmit={(e) => { e.preventDefault(); loadDatabases(token.trim()); }}>
          <input type="password" required className="studio-input" style={{ flex: 1 }} aria-label="Chave do Notion" placeholder="ntn_…" value={token} onChange={(e) => setToken(e.target.value)} />
          <button type="submit" className="cf-subtle" disabled={busy}>{busy ? 'Conectando…' : 'Conectar'}</button>
        </form>
      )}
      {databases.map((d) => (
        <button key={d.id} type="button" className="cf-row" onClick={() => update('notion', { tasksDatabaseId: d.id })}>
          <b>{d.title}</b>
          <span className="sub">{notion.tasksDatabaseId === d.id ? 'Em uso' : 'Usar esta'}</span>
        </button>
      ))}
      {note && <p className="cf-note" role="status">{note}</p>}
    </div>
  );
}
