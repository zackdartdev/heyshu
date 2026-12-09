import { useEffect, useState } from 'react';
import { formatBytes } from '../chat/ModelsPanel';
import type { BrainCatalog } from '../types';

interface Props {
  version: string;
  onDone: (consent: { version: string; acceptedAt: string; mic: boolean }) => Promise<void>;
}

const REPO = 'https://github.com/zackdartdev/heyshu/blob/main';
const openDoc = (file: string) => window.shuAPI?.openApp(`${REPO}/${file}`);

/** First run: terms, model download and microphone, each one an explicit choice (LGPD art. 7, I). */
export function Onboarding({ version, onDone }: Props) {
  const [step, setStep] = useState(0);
  const [catalog, setCatalog] = useState<BrainCatalog | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => { window.shuAPI?.brainCatalog().then(setCatalog); }, []);

  const installed = catalog?.models.some((m) => m.installed);
  const recommended = catalog?.models.find((m) => m.recommended);
  const finish = async (mic: boolean) => {
    setSaving(true);
    await onDone({ version, acceptedAt: new Date().toISOString(), mic });
  };

  return (
    <div className="shu-app studio" style={{ gridTemplateColumns: '1fr' }}>
      <main className="cf-main">
        <header className="cf-titlebar drag-region">
          <button type="button" className="cf-winbtn close no-drag" aria-label="Fechar" onClick={() => window.shuAPI?.closeStudio()}>✕</button>
        </header>
        <div className="cf-scroll" style={{ display: 'grid', alignItems: 'center' }}>
          <div className="cf-column" style={{ maxWidth: 600 }}>
            {step === 0 && (
              <div className="cf-pane">
                <span className="mini-pill" aria-hidden><span className="shu-eye" /><span className="shu-eye" /></span>
                <h3>Oi, eu sou a Shu.</h3>
                <p className="lead">Moro no topo da sua tela e funciono sem internet. Não tenho servidor nem conta: o que você me conta fica neste computador.</p>
                <p className="cf-note">
                  Ao continuar, você aceita os{' '}
                  <button type="button" style={{ textDecoration: 'underline' }} onClick={() => openDoc('TERMS.md')}>Termos de Uso</button> e a{' '}
                  <button type="button" style={{ textDecoration: 'underline' }} onClick={() => openDoc('PRIVACY.md')}>Política de Privacidade</button>.
                </p>
                <button type="button" className="cf-primary" style={{ alignSelf: 'flex-start' }} onClick={() => setStep(installed ? 2 : 1)}>Aceitar e continuar</button>
              </div>
            )}
            {step === 1 && (
              <div className="cf-pane">
                <h3>Baixar o meu cérebro?</h3>
                <p className="lead">Para conversar, preciso de um modelo de IA. {recommended ? `O ${recommended.label} é o melhor para este PC: ${formatBytes(recommended.bytes)}, uma vez só.` : 'Estou vendo qual combina com este PC…'}</p>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button type="button" className="cf-primary" disabled={!recommended} onClick={() => { if (recommended) window.shuAPI?.brainDownload(recommended.id); setStep(2); }}>Baixar em segundo plano</button>
                  <button type="button" className="cf-ghost" onClick={() => setStep(2)}>Agora não</button>
                </div>
              </div>
            )}
            {step === 2 && (
              <div className="cf-pane">
                <h3>Posso usar o microfone?</h3>
                <p className="lead">Só quando você segura o Ctrl direito para ditar ou toca duas vezes para dar um comando. Um ponto vermelho aparece sempre que ele está aberto. O áudio nunca é salvo nem sai daqui.</p>
                <p className="cf-note">O Windows também pode pedir permissão. Dá para mudar depois em Privacidade.</p>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button type="button" className="cf-primary" disabled={saving} onClick={() => finish(true)}>Permitir microfone</button>
                  <button type="button" className="cf-ghost" disabled={saving} onClick={() => finish(false)}>Agora não</button>
                </div>
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
