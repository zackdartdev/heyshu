import type { McpServerStatus } from '../types';

const STATE: Record<McpServerStatus['state'], [string, string]> = {
  on: ['', 'Conectado'],
  connecting: ['soon', 'Conectando…'],
  error: ['bad', 'Com erro'],
  off: ['plain', 'Desligado'],
};

export function McpServerCard({ server, act }: { server: McpServerStatus; act: (action: string, arg?: unknown) => Promise<boolean> }) {
  const [tone, label] = STATE[server.state];
  const setTool = (tool: McpServerStatus['tools'][number], patch: Partial<{ enabled: boolean; ask: boolean }>) =>
    act('mcp-tool', { id: server.id, name: tool.name, enabled: tool.enabled, ask: tool.ask, ...patch });

  return (
    <div className="cf-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 10 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <div style={{ flex: 1, minWidth: 0 }}><b>{server.name}</b><div className="sub" style={{ overflowWrap: 'anywhere' }}>{server.error || server.target}</div></div>
        <span className={`cf-status ${tone}`}>{label}</span>
        {server.state === 'error' && <button type="button" className="cf-ghost" onClick={() => act('mcp-toggle', { id: server.id, enabled: true })}>Tentar de novo</button>}
        <button type="button" className="cf-ghost" aria-label={`Remover ${server.name}`} onClick={() => act('mcp-remove', server.id)}>Remover</button>
        <button type="button" role="switch" aria-checked={server.enabled} aria-label={`Usar ${server.name}`} className="switch" onClick={() => act('mcp-toggle', { id: server.id, enabled: !server.enabled })} />
      </div>
      {server.tools.length > 0 && (
        <details>
          <summary className="sub" style={{ cursor: 'pointer' }}>{server.tools.filter((t) => t.enabled).length} de {server.tools.length} ferramentas ligadas</summary>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 10 }}>
            {server.tools.map((t) => (
              <div key={t.name} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <div style={{ flex: 1, minWidth: 0 }}><b>{t.name}</b><div className="sub">{t.description}</div></div>
                {t.enabled && (
                  <button type="button" className="cf-ghost" title="Se a Shu pede sua permissão antes de usar" onClick={() => setTool(t, { ask: !t.ask })}>{t.ask ? 'Pergunta antes' : 'Usa sem perguntar'}</button>
                )}
                <button type="button" role="switch" aria-checked={t.enabled} aria-label={`Ferramenta ${t.name}`} className="switch" onClick={() => setTool(t, { enabled: !t.enabled })} />
              </div>
            ))}
          </div>
        </details>
      )}
    </div>
  );
}
