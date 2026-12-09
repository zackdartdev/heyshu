import { useState } from 'react';

type Status = { tone: 'ok' | 'error'; text: string } | null;

/** ShuStudio → Privacidade: export and delete, as promised in PRIVACY.md section 7. */
export function PrivacySection({ micAllowed, onMic }: { micAllowed: boolean; onMic: (on: boolean) => void }) {
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<Status>(null);

  const run = async (action: () => Promise<Status>) => {
    setBusy(true);
    setStatus(null);
    try {
      setStatus(await action());
    } catch {
      setStatus({ tone: 'error', text: 'Não deu certo. Tente de novo.' });
    } finally {
      setBusy(false);
    }
  };

  const exportData = () =>
    run(async () => {
      const res = await window.shuAPI?.privacyExport();
      if (!res || res.cancelled) return null;
      return res.ok ? { tone: 'ok', text: `Dados salvos em ${res.path}` } : { tone: 'error', text: 'Não consegui salvar o arquivo nessa pasta. Escolha outra.' };
    });

  const deleteAll = () =>
    run(async () => {
      const res = await window.shuAPI?.privacyDeleteAll();
      return res && !res.ok && !res.cancelled ? { tone: 'error', text: 'Não consegui apagar tudo. Feche a Shu e tente de novo.' } : null;
    });

  return (
    <div className="cf-pane">
      <span className="cf-status">Tudo fica neste computador</span>
      <h3>Seus dados são seus.</h3>
      <p className="lead">A Shu não tem servidor, conta nem rastreamento. Aqui você leva uma cópia de tudo ou apaga tudo, quando quiser.</p>

      <div className="cf-mock">
        <div className="cf-row">
          <div>
            <b>Exportar meus dados</b>
            <div className="sub">Conversas, tarefas, memórias e ajustes em um arquivo JSON. Chaves e área de transferência ficam de fora.</div>
          </div>
          <button type="button" className="cf-subtle" disabled={busy} onClick={exportData}>Exportar</button>
        </div>
        <div className="cf-row">
          <div>
            <b>Apagar tudo</b>
            <div className="sub">Apaga conversas, memórias, tarefas e celulares pareados. Não dá para desfazer.</div>
          </div>
          <button type="button" className="cf-subtle" style={{ color: 'var(--bad)' }} disabled={busy} onClick={deleteAll}>Apagar tudo…</button>
        </div>
      </div>
      <p className={`cf-note ${status?.tone === 'error' ? 'warn' : ''}`} role="status">{status?.text}</p>

      <div className="cf-mock">
        <div className="cf-row">
          <div><b>Permitir microfone</b><div className="sub">Necessário para ditar e falar com a Shu.</div></div>
          <button type="button" role="switch" aria-checked={micAllowed} aria-label="Permitir microfone" className="switch" onClick={() => onMic(!micAllowed)} />
        </div>
        {[
          ['Microfone', 'Aberto só ao ditar, dar um comando ou com o “Ei Shu” ligado. O áudio nunca é salvo.'],
          ['Chaves de integração', 'Criptografadas pelo próprio sistema. Só funcionam neste computador.'],
          ['Internet', 'Só para baixar modelos e para as integrações que você ligar.'],
        ].map(([title, text]) => (
          <div key={title} className="cf-row"><div><b>{title}</b><div className="sub">{text}</div></div></div>
        ))}
        <button type="button" className="cf-row" onClick={() => window.shuAPI?.openApp('https://github.com/zackdartdev/heyshu/blob/main/PRIVACY.md')}>
          <b>Política de privacidade</b><span className="sub">Abrir</span>
        </button>
      </div>
    </div>
  );
}
