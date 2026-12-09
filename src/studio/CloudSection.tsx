import type { StoreData } from '../types';

interface Props {
  store: StoreData;
  update: (section: string, patch: unknown) => Promise<void>;
  openModels: () => void;
}

const PROVIDERS = [
  { key: 'gemini', name: 'Google Gemini', placeholder: 'AIza…', models: ['gemini-2.5-flash', 'gemini-2.5-pro', 'gemini-2.0-flash'] },
  { key: 'groq', name: 'Groq', placeholder: 'gsk_…', models: ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant', 'qwen-qwq-32b'] },
  { key: 'openai', name: 'OpenAI', placeholder: 'sk-…', models: ['gpt-4o-mini', 'gpt-4.1-mini', 'gpt-4o'] },
  { key: 'claude', name: 'Anthropic Claude', placeholder: 'sk-ant-…', models: ['claude-3-5-haiku-latest', 'claude-3-7-sonnet-latest'] },
] as const;

const MODES = [
  { id: 'auto', label: 'Automático', hint: 'Tenta os serviços que têm chave, um por um.' },
  { id: 'manual', label: 'Um só', hint: 'Usa sempre o serviço que você escolher abaixo.' },
  { id: 'local', label: 'Ollama', hint: 'Usa o Ollama instalado neste PC.' },
] as const;

/** Cloud providers: only a fallback when no local model answers. */
export function CloudSection({ store, update, openModels }: Props) {
  const { ai } = store;
  const providers = ai.providers as Record<string, { apiKey?: string; model: string }>;
  const setProvider = (key: string, patch: Record<string, string>) => update('ai', { providers: { [key]: patch } });

  return (
    <div className="cf-pane">
      <span className="cf-status plain">Opcional</span>
      <h3>IA na nuvem</h3>
      <p className="lead">A Shu responde com o modelo deste PC. A nuvem só entra quando ele não consegue, e só se você colocar uma chave sua: aí a conversa vai para esse serviço.</p>

      <div className="cf-mock">
        <button type="button" className="cf-row" onClick={openModels}>
          <div><b>Modelos deste PC</b><div className="sub">Funcionam sem internet.</div></div>
          <span className="cf-status">Recomendado</span>
        </button>
        <div className="cf-row">
          <div><b>Quando precisar da nuvem</b><div className="sub">{MODES.find((m) => m.id === ai.mode)?.hint}</div></div>
          <div className="seg">
            {MODES.map((m) => <button key={m.id} type="button" aria-pressed={ai.mode === m.id} onClick={() => update('ai', { mode: m.id })}>{m.label}</button>)}
          </div>
        </div>
      </div>

      <div className="cf-mock">
        {PROVIDERS.map((p) => (
          <div key={p.key} className="cf-row">
            <div style={{ flex: 1 }}><b>{p.name}</b>{providers[p.key].apiKey && <div className="sub">Com chave</div>}</div>
            {ai.mode === 'manual' && <button type="button" className="cf-ghost" onClick={() => update('ai', { selectedProvider: p.key })}>{ai.selectedProvider === p.key ? 'Em uso' : 'Usar este'}</button>}
            <input type="password" className="studio-input" style={{ width: 180 }} aria-label={`Chave de ${p.name}`} placeholder={p.placeholder} defaultValue={providers[p.key].apiKey || ''} onBlur={(e) => setProvider(p.key, { apiKey: e.target.value.trim() })} />
            <select className="studio-input" style={{ width: 200 }} aria-label={`Modelo de ${p.name}`} value={providers[p.key].model} onChange={(e) => setProvider(p.key, { model: e.target.value })}>
              {p.models.map((m) => <option key={m}>{m}</option>)}
            </select>
          </div>
        ))}
        <div className="cf-row">
          <div style={{ flex: 1 }}><b>Ollama</b><div className="sub">Endereço e modelo</div></div>
          <input className="studio-input" style={{ width: 180 }} aria-label="Endereço do Ollama" defaultValue={ai.providers.ollama.endpoint} onBlur={(e) => setProvider('ollama', { endpoint: e.target.value.trim() })} />
          <input className="studio-input" style={{ width: 200 }} aria-label="Modelo do Ollama" defaultValue={ai.providers.ollama.model} onBlur={(e) => setProvider('ollama', { model: e.target.value.trim() })} />
        </div>
      </div>
    </div>
  );
}
