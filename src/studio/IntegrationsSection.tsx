import { useEffect, useState, type FormEvent } from 'react';
import { NotionCard } from './NotionCard';
import { McpServerCard } from './McpServerCard';
import type { IntegrationsStatus, StoreData } from '../types';

interface Props {
  store: StoreData;
  update: (section: string, patch: unknown) => Promise<void>;
}

const EMPTY = { name: '', transport: 'stdio' as 'stdio' | 'http', target: '', token: '' };

/** ShuStudio → Integrações: folders, Google, Notion and MCP servers. Everything starts off. */
export function IntegrationsSection({ store, update }: Props) {
  const [status, setStatus] = useState<IntegrationsStatus | null>(null);
  const [busy, setBusy] = useState('');
  const [note, setNote] = useState('');
  const [form, setForm] = useState<typeof EMPTY | null>(null);

  useEffect(() => {
    window.shuAPI?.integrationsStatus().then(setStatus);
    return window.shuAPI?.on('integrations-updated', setStatus);
  }, []);

  const act = async (action: string, arg?: unknown) => {
    setBusy(action);
    setNote('');
    const r = await window.shuAPI?.integrationsAction(action, arg);
    // A newer Google attempt replaced this one and is still waiting
    if (action === 'google-connect' && r?.cancelled) return false;
    setBusy((b) => (b === action ? '' : b));
    if (!r?.ok && !r?.cancelled) setNote(r?.error || 'Não deu certo desta vez. Tente de novo.');
    return !!r?.ok;
  };

  const addServer = async (e: FormEvent) => {
    e.preventDefault();
    if (form && (await act('mcp-add', form))) setForm(null);
  };

  if (!status) return <div className="cf-pane"><h3>Integrações</h3></div>;
  const { google, folders, mcp } = status;

  return (
    <div className="cf-pane">
      <span className="cf-status plain">Tudo opcional</span>
      <h3>Integrações</h3>
      <p className="lead">A Shu funciona sem nada disso. O que você ligar aqui vira uma ferramenta que ela pode usar nas conversas.</p>

      <div className="cf-mock">
        <div className="cf-row">
          <div><b>Pastas e anotações</b><div className="sub">A Shu procura em arquivos de texto e Markdown, como um cofre do Obsidian. Ela só lê, e só neste PC.</div></div>
          <button type="button" className="cf-subtle" disabled={busy === 'folder-add'} onClick={() => act('folder-add')}>Escolher pasta</button>
        </div>
        {folders.map((f) => (
          <div key={f.id} className="cf-row">
            <span className="sub" style={{ overflowWrap: 'anywhere' }}>{f.path}</span>
            <button type="button" className="cf-ghost" aria-label={`Remover ${f.path}`} onClick={() => act('folder-remove', f.id)}>Remover</button>
          </div>
        ))}
      </div>

      <div className="cf-mock">
        <div className="cf-row">
          <div><b>Google</b><div className="sub">Agenda, Tarefas e busca no Drive. O login é no seu navegador; a Shu pergunta antes de criar qualquer coisa.</div></div>
          {!google.available && <span className="cf-status soon">Em breve</span>}
          {google.available && !google.connected && <button type="button" className="cf-subtle" onClick={() => act('google-connect')}>{busy === 'google-connect' ? 'Abrir de novo' : 'Conectar'}</button>}
          {google.connected && <button type="button" className="cf-ghost" onClick={() => act('google-disconnect')}>Desconectar</button>}
        </div>
      </div>

      <NotionCard store={store} update={update} />

      <div className="cf-mock">
        <div className="cf-row">
          <div><b>Servidores MCP</b><div className="sub">Ligam a Shu a outros serviços, como GitHub e Slack. Adicione só servidores em que você confia.</div></div>
          <button type="button" className="cf-subtle" onClick={() => setForm(form ? null : EMPTY)}>{form ? 'Cancelar' : 'Adicionar'}</button>
        </div>
        {form && (
          <form className="cf-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 10 }} onSubmit={addServer}>
            <div className="seg" style={{ alignSelf: 'flex-start' }}>
              {([['stdio', 'Programa neste PC'], ['http', 'Endereço na internet']] as const).map(([id, label]) => (
                <button key={id} type="button" aria-pressed={form.transport === id} onClick={() => setForm({ ...form, transport: id })}>{label}</button>
              ))}
            </div>
            <input required className="studio-input" aria-label="Nome" placeholder="Nome, como GitHub" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            {form.transport === 'stdio' ? (
              <>
                <input required className="studio-input" aria-label="Comando" placeholder="Comando, como npx -y @modelcontextprotocol/server-github" value={form.target} onChange={(e) => setForm({ ...form, target: e.target.value })} />
                <textarea rows={2} className="studio-input" aria-label="Variáveis" placeholder="Variáveis, uma por linha: NOME=valor (opcional)" value={form.token} onChange={(e) => setForm({ ...form, token: e.target.value })} />
              </>
            ) : (
              <>
                <input required className="studio-input" aria-label="Endereço" placeholder="https://exemplo.com/mcp" value={form.target} onChange={(e) => setForm({ ...form, target: e.target.value })} />
                <input type="password" className="studio-input" aria-label="Chave de acesso" placeholder="Chave de acesso (opcional)" value={form.token} onChange={(e) => setForm({ ...form, token: e.target.value })} />
              </>
            )}
            <button type="submit" className="cf-primary" style={{ alignSelf: 'flex-start' }} disabled={busy === 'mcp-add'}>{busy === 'mcp-add' ? 'Conectando…' : 'Conectar'}</button>
          </form>
        )}
        {mcp.map((s) => <McpServerCard key={s.id} server={s} act={act} />)}
      </div>
      <p className="cf-note warn" role="status">{note}</p>
    </div>
  );
}
