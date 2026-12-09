import React, { useEffect, useState } from 'react';
import { Minus, Square, X } from 'lucide-react';
import type { MobileConnectionInfo, StoreData } from '../types';
import { formatBytes, RoutinesPanel } from './IslandPanels';
import { MemoryGraph } from './MemoryGraph';
import { DashboardSection } from '../studio/DashboardSection';
import { ModelsSection } from '../studio/ModelsSection';
import { ReportsSection } from '../studio/ReportsSection';
import { CONSENT_VERSION } from '../studio/consent';
import { CloudSection } from '../studio/CloudSection';
import { FunctionsSection } from '../studio/FunctionsSection';
import { IntegrationsSection } from '../studio/IntegrationsSection';
import { MobileSection } from '../studio/MobileSection';
import { SystemSection } from '../studio/SystemSection';
import { Onboarding } from '../studio/Onboarding';
import { PERSONALITIES, personalityId } from '../studio/personalities';
import { PrivacySection } from '../studio/PrivacySection';
import { REACTION_GROUPS } from '../reactions/catalog';
import type { VoiceStatus } from '../types';

type StudioSection = 'home' | 'customize' | 'voice' | 'brain' | 'integrations' | 'functions' | 'mobile' | 'visual' | 'privacy' | 'models' | 'reports' | 'memory' | 'routines';

/** The island still says 'notion' for what is now Integrações. */
const toSection = (id?: string) => (id === 'notion' ? 'integrations' : id || 'home') as StudioSection;

/** The site's seven eye colours (site/index.html, #make-it-yours). */
const EYE_COLORS = [
  { name: 'Branco', color: '#FFFFFF' },
  { name: 'Azul', color: '#38BDF8' },
  { name: 'Verde', color: '#22C55E' },
  { name: 'Vermelho', color: '#F43F5E' },
  { name: 'Laranja', color: '#F97316' },
  { name: 'Rosa', color: '#EC4899' },
  { name: 'Roxo', color: '#A855F7' },
];

export const ShuStudio: React.FC = () => {
  const initialSec = (() => {
    const hash = window.location.hash;
    const match = hash.match(/section=([a-z]+)/i);
    return toSection(match?.[1]);
  })();

  const [section, setSection] = useState<StudioSection>(initialSec);
  const [store, setStore] = useState<StoreData | null>(null);
  const [mobileInfo, setMobileInfo] = useState<MobileConnectionInfo | null>(null);
  const [voiceStatus, setVoiceStatus] = useState<VoiceStatus | null>(null);
  const [voiceProgress, setVoiceProgress] = useState<{ state: string; received?: number; total?: number; error?: string } | null>(null);

  useEffect(() => {
    const api = window.shuAPI;
    if (!api) return;
    api.getStore().then(setStore);
    api.getMobileInfo().then(setMobileInfo);
    api.voiceStatus?.().then(setVoiceStatus);

    const unsubs = [
      api.on('mobile-qr-updated', (info) => setMobileInfo(info as MobileConnectionInfo)),
      api.on('store-updated', (d) => setStore({ ...d })),
      api.on('studio-section', (sec) => setSection(toSection(sec as string))),
      api.on('voice-progress', (p) => {
        setVoiceProgress(p);
        if (p.state !== 'downloading') api.voiceStatus?.().then(setVoiceStatus);
      }),
      api.on('mobile-clients', (count) =>
        setMobileInfo((prev) => (prev ? { ...prev, connectedClients: count } : prev))
      ),
    ];
    return () => unsubs.forEach((u) => u());
  }, []);

  if (!store) {
    return (
      <div className="shu-app studio" style={{ display: "grid", placeItems: "center", gridTemplateColumns: "1fr" }}>
        Carregando Shu Studio...
      </div>
    );
  }

  const update = async (sec: string, patch: unknown) => {
    await window.shuAPI?.updateSection(sec, patch);
  };

  if (store.consent?.version !== CONSENT_VERSION) {
    return (
      <Onboarding
        version={CONSENT_VERSION}
        onDone={async (consent) => {
          await update('consent', consent);
          await window.shuAPI?.voiceApplySettings();
        }}
      />
    );
  }

  const NAV: Array<{ id: StudioSection; label: string; hint?: string }> = [
    { id: 'home', label: 'Painel' },
    { id: 'reports', label: 'Relatórios' },
    { id: 'models', label: 'Modelos' },
    { id: 'memory', label: 'Memória', hint: store.memories.length ? String(store.memories.length) : undefined },
    { id: 'routines', label: 'Rotinas' },
    { id: 'customize', label: 'Aparência', hint: store.shu.theme === 'light' ? 'Claro' : store.shu.theme === 'graphite' ? 'Grafite' : 'AMOLED' },
    { id: 'voice', label: 'Voz e ditado', hint: voiceStatus?.ready.asr ? 'Pronta' : undefined },
    { id: 'integrations', label: 'Integrações' },
    { id: 'brain', label: 'IA na nuvem' },
    { id: 'functions', label: 'Comandos seus', hint: store.customFunctions.length ? String(store.customFunctions.length) : undefined },
    { id: 'mobile', label: 'ShuDrop e celular', hint: (mobileInfo?.connectedClients || 0) > 0 ? 'Online' : undefined },
    { id: 'visual', label: 'Sistema' },
    { id: 'privacy', label: 'Privacidade' },
  ];

  return (
    <div className="shu-app studio">
      {/* Sidebar: the site's .coming-side */}
      <aside className="cf-side">
        <div className="cf-brand drag-region">
          <span className="mini-pill" aria-hidden><span className="shu-eye" /><span className="shu-eye" /></span>
          ShuStudio
        </div>
        <nav className="cf-list" aria-label="Seções do ShuStudio" style={{ marginTop: 0 }}>
          {NAV.map((item) => (
            <button key={item.id} type="button" className="cf-btn" aria-selected={section === item.id} onClick={() => setSection(item.id)}>
              <span className="cf-btn-title">{item.label}</span>
              {item.hint && <small>{item.hint}</small>}
            </button>
          ))}
        </nav>
        <div className="cf-side-foot">
          <button type="button" className="cf-btn" onClick={() => window.shuAPI?.openChat()}>
            <span className="cf-btn-title">Shu Chat</span>
            <small>Abrir</small>
          </button>
        </div>
      </aside>

      {/* Main: the site's .coming-main */}
      <main className="cf-main">
        <header className="cf-titlebar drag-region">
          <div className="no-drag" style={{ display: 'flex', gap: 2 }}>
            <button type="button" className="cf-winbtn" aria-label="Minimizar" title="Minimizar" onClick={() => window.shuAPI?.minimizeStudio()}><Minus className="w-3.5 h-3.5" /></button>
            <button type="button" className="cf-winbtn" aria-label="Maximizar" title="Maximizar" onClick={() => window.shuAPI?.maximizeStudio()}><Square className="w-3 h-3" /></button>
            <button type="button" className="cf-winbtn close" aria-label="Fechar" title="Fechar" onClick={() => window.shuAPI?.closeStudio()}><X className="w-3.5 h-3.5" /></button>
          </div>
        </header>
        <div className="cf-scroll">
        <div className="cf-column studio-column">
          {/* ==================== SECTION: HOME ==================== */}
          {section === 'home' && (
            <DashboardSection store={store} connectedPhones={mobileInfo?.connectedClients || 0} update={update} go={setSection} />
          )}
          {section === 'models' && <ModelsSection />}
          {section === 'reports' && <ReportsSection />}
          {section === 'memory' && (
            <div className="cf-pane">
              <h3>Memória</h3>
              <p className="lead">O que a Shu lembra sobre você. Ela usa isso nas conversas, e só neste PC.</p>
              <div className="cf-mock" style={{ height: 470 }}>
                <MemoryGraph
                  memories={store.memories}
                  userName={store.profile.userName}
                  accentColor={store.shu.eyeColor || '#FFFFFF'}
                  onAddMemory={(text, category) => update('memories', [...store.memories, { id: `m_${Date.now()}`, text, category, createdAt: new Date().toISOString() }])}
                  onDeleteMemory={(id) => update('memories', store.memories.filter((m) => m.id !== id))}
                />
              </div>
            </div>
          )}
          {section === 'routines' && (
            <div className="cf-pane">
              <h3>Rotinas</h3>
              <p className="lead">Várias ações em um toque só.</p>
              <div className="cf-mock"><RoutinesPanel store={store} /></div>
            </div>
          )}

          {section === 'customize' && (
            <div className="cf-pane">
              <span className="cf-status">Deixe com a sua cara</span>
              <h3>Um notch preto. Sua escolha de olhos.</h3>
              <p className="lead">O notch continua sempre preto e discreto. Escolha a cor dos olhos, o tamanho da ilha e o tema das janelas.</p>

              <div className="cf-mock" style={{ alignItems: 'center', padding: '28px 16px 20px', gap: 16 }}>
                <div className="giant-notch" style={{ '--eye-c': store.shu.eyeColor || '#FFFFFF' } as React.CSSProperties}>
                  <span className="shu-eye" />
                  <span className="shu-eye" />
                </div>
                <div className="swatch-row" role="radiogroup" aria-label="Cor dos olhos">
                  {EYE_COLORS.map((c) => (
                    <button
                      key={c.color}
                      type="button"
                      role="radio"
                      aria-checked={(store.shu.eyeColor || '#FFFFFF').toUpperCase() === c.color}
                      aria-label={c.name}
                      title={c.name}
                      className="swatch-btn"
                      style={{ background: c.color }}
                      onClick={() => update('shu', { eyeColor: c.color })}
                    />
                  ))}
                </div>
                <span className="sub">Olhos: <b>{EYE_COLORS.find((c) => c.color === (store.shu.eyeColor || '#FFFFFF').toUpperCase())?.name || 'Personalizada'}</b></span>
              </div>

              <div className="cf-mock">
                <div className="cf-row">
                  <div><b>Tema das janelas</b><div className="sub">ShuStudio e Shu Chat. A ilha é sempre preta.</div></div>
                  <div className="seg">
                    {([['amoled', 'AMOLED'], ['graphite', 'Grafite'], ['light', 'Claro']] as const).map(([id, label]) => (
                      <button key={id} type="button" aria-pressed={(store.shu.theme || 'amoled') === id} onClick={() => update('shu', { theme: id })}>{label}</button>
                    ))}
                  </div>
                </div>
                <div className="cf-row">
                  <div><b>Modo da ilha</b><div className="sub">{(store.shu.islandMode || 'overlay') === 'overlay' ? 'Sempre visível no topo, por cima de todos os apps.' : 'Fica oculta e aparece quando o mouse chega perto do notch.'}</div></div>
                  <div className="seg">
                    {([['overlay', 'Sempre visível'], ['reveal', 'Ao aproximar o mouse']] as const).map(([id, label]) => (
                      <button key={id} type="button" aria-pressed={(store.shu.islandMode || 'overlay') === id} onClick={() => update('shu', { islandMode: id })}>{label}</button>
                    ))}
                  </div>
                </div>
                <div className="cf-row">
                  <div><b>Tamanho da ilha</b><div className="sub">Quando está recolhida no topo da tela.</div></div>
                  <div className="seg">
                    {([['small', 'Pequena'], ['medium', 'Média'], ['large', 'Grande']] as const).map(([id, label]) => (
                      <button key={id} type="button" aria-pressed={store.shu.islandSize === id} onClick={() => update('shu', { islandSize: id })}>{label}</button>
                    ))}
                  </div>
                </div>
                <div className="cf-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 12 }}>
                  <div><b>Ver reações</b><div className="sub">Toque numa reação para a Shu fazer agora, lá na ilha. No dia a dia, cada uma aparece num momento real do app.</div></div>
                  {Object.entries(REACTION_GROUPS).map(([group, items]) => (
                    <div key={group}>
                      <div className="sub" style={{ marginBottom: 6 }}>{group}</div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                        {items.map(([name, when]) => (
                          <button key={name} type="button" className="cf-subtle" title={when} style={{ padding: '6px 12px', fontSize: 12.5 }} onClick={() => window.shuAPI?.reactOnIsland(name)}>{name}</button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
                <div className="cf-row">
                  <div><b>Intensidade das reações</b><div className="sub">Quanto a Shu se expressa ao pensar, ouvir e concluir.</div></div>
                  <div className="seg">
                    {([[0.55, 'Suave'], [1, 'Normal'], [1.45, 'Expressiva']] as const).map(([v, label]) => (
                      <button key={label} type="button" aria-pressed={(store.shu.reactionIntensity ?? 1) === v} onClick={() => update('shu', { reactionIntensity: v })}>{label}</button>
                    ))}
                  </div>
                </div>
                {([
                  ['blinkEnabled', 'Piscar', 'Os olhos piscam de vez em quando.'],
                  ['eyeTrackingEnabled', 'Olhos seguem o mouse', 'Quando o cursor passa pela ilha.'],
                ] as const).map(([key, title, desc]) => (
                  <div key={key} className="cf-row">
                    <div><b>{title}</b><div className="sub">{desc}</div></div>
                    <button type="button" role="switch" aria-checked={store.shu[key] !== false} aria-label={title} className="switch" onClick={() => update('shu', { [key]: store.shu[key] === false })} />
                  </div>
                ))}
              </div>

              <div className="cf-mock">
                <div className="cf-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 10 }}>
                  <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
                    <div style={{ flex: 1 }}><b>Nome da assistente</b></div>
                    <input aria-label="Nome da assistente" value={store.shu.name} onChange={(e) => update('shu', { name: e.target.value })} className="studio-input" style={{ width: 220 }} />
                  </div>
                  <div>
                    <b>Personalidade</b>
                    <div className="sub" style={{ marginBottom: 8 }}>Como a Shu fala com você. Vai junto em toda conversa com o modelo local.</div>
                    <div className="seg" style={{ marginBottom: 10, flexWrap: 'wrap' }}>
                      {PERSONALITIES.map((pr) => (
                        <button key={pr.id} type="button" title={pr.hint} aria-pressed={personalityId(store.shu.personality) === pr.id} onClick={() => update('shu', { personality: pr.text })}>{pr.label}</button>
                      ))}
                    </div>
                    <textarea rows={4} aria-label="Personalidade" value={store.shu.personality} onChange={(e) => update('shu', { personality: e.target.value })} className="studio-input" style={{ width: '100%', resize: 'vertical' }} />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ==================== SECTION: CÉREBRO (IA) ==================== */}
          {section === 'voice' && (() => {
            const vs = voiceStatus;
            const needed = vs ? [vs.asr, 'vad', vs.voice, ...(store.shu.wakeWordEnabled ? ['whisper-tiny'] : [])] : [];
            const missing = vs ? needed.filter((id) => !vs.models[id] && !(id === vs.voice && vs.voices.find((v) => v.id === id)?.installed)) : [];
            const missingBytes = vs ? missing.reduce((n, id) => n + (vs.sizes[id] || vs.voices.find((v) => v.id === id)?.bytes || 0), 0) : 0;
            const downloading = voiceProgress?.state === 'downloading';
            const pct = downloading && voiceProgress?.total ? Math.min(100, ((voiceProgress.received || 0) / voiceProgress.total) * 100) : 0;
            const setShu = async (patch: Record<string, unknown>) => {
              await update('shu', patch);
              await window.shuAPI?.voiceApplySettings();
              window.shuAPI?.voiceStatus().then(setVoiceStatus);
            };
            return (
              <div className="cf-pane">
                <span className="cf-status">Funciona offline</span>
                <h3>Fale com a Shu.</h3>
                <p className="lead">Segure o Ctrl direito para ditar em qualquer app, ou toque duas vezes para dar um comando. Tudo é transcrito neste computador; o áudio nunca é salvo.</p>

                <div className="cf-mock">
                  {!vs ? (
                    <span className="sub">Carregando…</span>
                  ) : (
                    <>
                      <div className="cf-row">
                        <div>
                          <b>{missing.length ? 'Baixar a voz da Shu' : 'Tudo pronto'}</b>
                          <div className="sub">
                            {missing.length
                              ? `Transcrição (Whisper ${vs.asr.replace('whisper-', '')}), detector de fala e a voz escolhida: ${formatBytes(missingBytes)}, uma vez só.`
                              : `Whisper ${vs.asr.replace('whisper-', '')} para ouvir, ${vs.voices.find((v) => v.id === vs.voice)?.label || 'voz'} para falar.`}
                          </div>
                        </div>
                        {missing.length > 0 && !downloading && (
                          <button type="button" className="cf-primary" onClick={() => window.shuAPI?.voiceDownload(missing)}>Baixar {formatBytes(missingBytes)}</button>
                        )}
                        {downloading && <button type="button" className="cf-ghost" onClick={() => window.shuAPI?.voiceCancelDownload()}>Cancelar</button>}
                        {!missing.length && <span className="cf-status">Pronta</span>}
                      </div>
                      {downloading && (
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '0 4px' }}>
                          <div className="cf-bar" style={{ flex: 1 }}><div style={{ width: `${pct}%` }} /></div>
                          <span className="sub" style={{ width: 40, textAlign: 'right' }}>{pct.toFixed(0)}%</span>
                        </div>
                      )}
                      {voiceProgress?.state === 'error' && <p className="cf-note warn">O download falhou ({voiceProgress.error}). Tente de novo: ele continua de onde parou.</p>}
                      {!vs.hook && <p className="cf-note warn">Os atalhos do Ctrl direito não estão disponíveis neste sistema. Use Alt+V para comandos.</p>}
                    </>
                  )}
                </div>

                {vs && (
                  <div className="cf-mock">
                    <div className="cf-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 10 }}>
                      <div><b>Voz da Shu</b><div className="sub">Vozes locais (Piper). A Dii é a padrão em português.</div></div>
                      {vs.voices.map((v) => (
                        <div key={v.id} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          <button type="button" role="radio" aria-checked={vs.voice === v.id} className="swatch-btn" aria-label={v.label}
                            style={{ width: 18, height: 18, background: vs.voice === v.id ? 'var(--shu-text)' : 'transparent', border: '2px solid var(--shu-text-muted)' }}
                            onClick={() => setShu({ voice: v.id })} />
                          <span style={{ flex: 1 }}>{v.label}</span>
                          {v.installed ? (
                            <button type="button" className="cf-ghost" onClick={async () => { await setShu({ voice: v.id }); window.shuAPI?.voiceSpeak('Olá. Eu sou a Shu. Tudo pronto por aqui; é só me chamar.'); }}>Ouvir</button>
                          ) : (
                            <button type="button" className="cf-subtle" disabled={downloading} onClick={() => window.shuAPI?.voiceDownload([v.id])}>Baixar {formatBytes(v.bytes)}</button>
                          )}
                        </div>
                      ))}
                    </div>
                    {([
                      ['ttsEnabled', 'Responder falando', 'A Shu lê as respostas dos comandos de voz em voz alta.', store.shu.ttsEnabled !== false],
                      ['wakeWordEnabled', '“Ei Shu” (experimental)', 'Deixa o microfone aberto e acorda ao ouvir “Ei Shu”. Usa um pouco de CPU só quando alguém fala.', !!store.shu.wakeWordEnabled],
                    ] as const).map(([key, title, desc, value]) => (
                      <div key={key} className="cf-row">
                        <div><b>{title}</b><div className="sub">{desc}</div></div>
                        <button type="button" role="switch" aria-checked={value} aria-label={title} className="switch" onClick={() => setShu({ [key]: !value })} />
                      </div>
                    ))}
                  </div>
                )}

                <div className="cf-mock">
                  {[
                    ['Segure o Ctrl direito', 'Dita no app aberto; solte para colar'],
                    ['Ctrl direito duas vezes', 'Comando de voz'],
                    [store.shu.hotkeyVoice || 'Alt+V', 'Comando de voz'],
                    ['Diga “vírgula”, “ponto final”, “nova linha”', 'Pontuação no ditado'],
                  ].map(([k, v]) => (
                    <div key={k} className="cf-row"><b>{k}</b><span className="sub">{v}</span></div>
                  ))}
                </div>
              </div>
            );
          })()}

          {section === 'privacy' && <PrivacySection micAllowed={!!store.consent?.mic} onMic={async (mic) => { await update('consent', { mic }); await window.shuAPI?.voiceApplySettings(); }} />}

          {section === 'integrations' && <IntegrationsSection store={store} update={update} />}
          {section === 'brain' && <CloudSection store={store} update={update} openModels={() => setSection('models')} />}
          {section === 'functions' && <FunctionsSection items={store.customFunctions} save={(items) => update('customFunctions', items)} />}
          {section === 'mobile' && <MobileSection store={store} info={mobileInfo} setInfo={setMobileInfo} update={update} />}
          {section === 'visual' && <SystemSection store={store} update={update} />}
        </div>
        </div>
      </main>
    </div>
  );
};
