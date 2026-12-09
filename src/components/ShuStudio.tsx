import React, { useEffect, useState } from 'react';
import {
  Home,
  Palette,
  Cpu,
  BookOpen,
  Smartphone,
  Sparkles,
  Sliders,
  Minus,
  Square,
  X,
  Check,
  RefreshCw,
  Send,
  Upload,
  FolderOpen,
  Plus,
  Trash2,
  ExternalLink,
  Volume2,
  Keyboard,
  Shield,
} from 'lucide-react';
import {
  MobileConnectionInfo,
  ShuAccessory,
  ShuMood,
  ShuVisorStyle,
  StoreData,
} from '../types';
import { formatBytes, RoutinesPanel } from './IslandPanels';
import { MemoryGraph } from './MemoryGraph';
import { DashboardSection } from '../studio/DashboardSection';
import { ModelsSection } from '../studio/ModelsSection';
import { ReportsSection } from '../studio/ReportsSection';
import { Onboarding } from '../studio/Onboarding';
import { PERSONALITIES, personalityId } from '../studio/personalities';
import { PrivacySection } from '../studio/PrivacySection';
import { REACTION_GROUPS } from '../reactions/catalog';
import type { VoiceStatus } from '../types';

/** Raise it when the terms change enough to ask again. */
const CONSENT_VERSION = '1.2';

type StudioSection = 'home' | 'customize' | 'voice' | 'brain' | 'notion' | 'functions' | 'mobile' | 'visual' | 'privacy' | 'models' | 'reports' | 'memory' | 'routines';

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
    return (match?.[1] as StudioSection) || 'home';
  })();

  const [section, setSection] = useState<StudioSection>(initialSec);
  const [store, setStore] = useState<StoreData | null>(null);
  const [mobileInfo, setMobileInfo] = useState<MobileConnectionInfo | null>(null);
  const [voiceStatus, setVoiceStatus] = useState<VoiceStatus | null>(null);
  const [voiceProgress, setVoiceProgress] = useState<{ state: string; received?: number; total?: number; error?: string } | null>(null);

  // AI Test
  const [testPrompt, setTestPrompt] = useState('Oi Shu! Me conte uma curiosidade rápida.');
  const [testResult, setTestResult] = useState('');
  const [testingAi, setTestingAi] = useState(false);

  // Notion
  const [notionToken, setNotionToken] = useState('');
  const [notionDbs, setNotionDbs] = useState<Array<{ id: string; title: string }>>([]);
  const [notionMsg, setNotionMsg] = useState('');
  const [testingNotion, setTestingNotion] = useState(false);

  // New Custom Function
  const [fnName, setFnName] = useState('');
  const [fnTrigger, setFnTrigger] = useState('');
  const [fnTarget, setFnTarget] = useState('');

  useEffect(() => {
    const api = window.shuAPI;
    if (!api) return;
    api.getStore().then((d) => {
      setStore(d);
      setNotionToken(d.notion.token || '');
    });
    api.getMobileInfo().then(setMobileInfo);
    api.voiceStatus?.().then(setVoiceStatus);

    const unsubs = [
      api.on('mobile-qr-updated', (info) => setMobileInfo(info as MobileConnectionInfo)),
      api.on('store-updated', (d) => setStore({ ...d })),
      api.on('studio-section', (sec) => setSection(sec as StudioSection)),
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

  if (!store.consent?.acceptedAt) {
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

  const handleTestAi = async () => {
    if (!window.shuAPI) return;
    setTestingAi(true);
    setTestResult('');
    const res = await window.shuAPI.testAi(store.ai.selectedProvider, testPrompt);
    setTestResult(`${res.text}  (${res.provider || 'Shu'} • ${res.latencyMs || 0}ms)`);
    setTestingAi(false);
  };

  const handleConnectNotion = async () => {
    if (!window.shuAPI || !notionToken.trim()) return;
    setTestingNotion(true);
    setNotionMsg('');
    const res = await window.shuAPI.notionTest(notionToken.trim());
    if (res.ok) {
      setNotionDbs(res.databases || []);
      setNotionMsg(`Conectado com sucesso ao workspace "${res.workspaceName}"! (${res.databases?.length || 0} databases encontrados)`);
    } else {
      setNotionMsg(`Erro: ${res.error}`);
    }
    setTestingNotion(false);
  };

  const handleAddFunction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fnName.trim() || !fnTrigger.trim() || !fnTarget.trim()) return;
    const updated = [
      ...store.customFunctions,
      {
        id: `cf_${Date.now()}`,
        name: fnName.trim(),
        trigger: fnTrigger.trim().toLowerCase(),
        actionType: /^https?:\/\//i.test(fnTarget.trim()) ? ('url' as const) : ('app' as const),
        target: fnTarget.trim(),
      },
    ];
    await update('customFunctions', updated);
    setFnName('');
    setFnTrigger('');
    setFnTarget('');
  };


  const NAV: Array<{ id: StudioSection; label: string; hint?: string }> = [
    { id: 'home', label: 'Painel' },
    { id: 'reports', label: 'Relatórios' },
    { id: 'models', label: 'Modelos' },
    { id: 'memory', label: 'Memória', hint: store.memories.length ? String(store.memories.length) : undefined },
    { id: 'routines', label: 'Rotinas' },
    { id: 'customize', label: 'Aparência', hint: store.shu.theme === 'light' ? 'Claro' : store.shu.theme === 'graphite' ? 'Grafite' : 'AMOLED' },
    { id: 'voice', label: 'Voz e ditado', hint: voiceStatus?.ready.asr ? 'Pronta' : undefined },
    { id: 'brain', label: 'IA na nuvem (opcional)' },
    { id: 'notion', label: 'Notion e agenda', hint: store.notion.connected ? 'Conectado' : undefined },
    { id: 'functions', label: 'Funções e comandos', hint: store.customFunctions.length ? String(store.customFunctions.length) : undefined },
    { id: 'mobile', label: 'ShuDrop e celular', hint: (mobileInfo?.connectedClients || 0) > 0 ? 'Online' : undefined },
    { id: 'visual', label: 'Sistema e janela' },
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
          <div className="cf-mock" style={{ marginTop: 8, padding: 12, gap: 6 }}>
            <b style={{ fontSize: 12.5 }}>Atalhos</b>
            {[
              ['Mostrar ou esconder', store.shu.hotkeyToggle || 'Ctrl+Alt+Space'],
              ['Falar com a Shu', store.shu.hotkeyVoice || 'Alt+V'],
              ['Enviar arquivo', 'Alt+D'],
            ].map(([k, v]) => (
              <div key={k} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 11.5 }}>
                <span className="sub" style={{ color: 'var(--text-faint)' }}>{k}</span>
                <span style={{ fontFamily: "'JetBrains Mono', monospace" }}>{v}</span>
              </div>
            ))}
          </div>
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

          {section === 'brain' && (
            <div className="max-w-4xl mx-auto space-y-5">
              <div className="cf-mock">
                <button type="button" className="cf-row" onClick={() => setSection('models')}>
                  <div>
                    <b>Modelos locais Qwen3</b>
                    <div className="sub">O cérebro principal da Shu, offline. Baixe e troque de modelo em Modelos.</div>
                  </div>
                  <span className="cf-status">Recomendado</span>
                </button>
              </div>
              <div>
                <h2 className="text-xl font-bold text-white">Cérebro da Shu (Multi-IA)</h2>
                <p className="text-xs text-white/50">
                  Escolha entre o modo Automático Multi-IA (troca de provedor se atingir limite), manual ou 100% local no seu PC.
                </p>
              </div>

              {/* Mode Selector */}
              <div className="grid grid-cols-3 gap-3">
                {[
                  {
                    id: 'auto',
                    title: 'Automático Multi-IA',
                    badge: 'Recomendado',
                    desc: 'Alterna entre Groq, Gemini, OpenAI, Claude e Ollama local automaticamente.',
                  },
                  {
                    id: 'manual',
                    title: 'Eu escolho a IA',
                    badge: 'Fixo',
                    desc: 'Fixa o provedor e o modelo exato que você preferir.',
                  },
                  {
                    id: 'local',
                    title: 'No meu PC (Ollama)',
                    badge: 'Offline',
                    desc: 'Roda 100% local no seu PC, sem internet.',
                  },
                ].map((m) => (
                  <button
                    key={m.id}
                    onClick={() => update('ai', { mode: m.id })}
                    className={`p-4 rounded-2xl border text-left transition-all cursor-pointer ${
                      store.ai.mode === m.id
                        ? 'bg-emerald-500/12 border-emerald-400/50'
                        : 'bg-white/[0.035] border-white/8 hover:bg-white/[0.07]'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-xs font-bold text-white">{m.title}</span>
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-white/10 text-emerald-300">
                        {m.badge}
                      </span>
                    </div>
                    <p className="text-[11px] text-white/55">{m.desc}</p>
                  </button>
                ))}
              </div>

              {/* Provider Cards */}
              <div className="grid grid-cols-2 gap-3.5">
                {[
                  {
                    key: 'gemini',
                    name: 'Google Gemini',
                    placeholder: 'AIza...',
                    models: ['gemini-2.5-flash', 'gemini-2.5-pro', 'gemini-2.0-flash'],
                    hint: 'Tier grátis generoso no Google AI Studio',
                  },
                  {
                    key: 'groq',
                    name: 'Groq (Ultra-rápido)',
                    placeholder: 'gsk_...',
                    models: ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant', 'qwen-qwq-32b'],
                    hint: 'Respostas instantâneas com plano grátis',
                  },
                  {
                    key: 'openai',
                    name: 'OpenAI ChatGPT',
                    placeholder: 'sk-...',
                    models: ['gpt-4o-mini', 'gpt-4.1-mini', 'gpt-4o'],
                    hint: 'API oficial OpenAI',
                  },
                  {
                    key: 'claude',
                    name: 'Anthropic Claude',
                    placeholder: 'sk-ant-...',
                    models: ['claude-3-5-haiku-latest', 'claude-3-7-sonnet-latest'],
                    hint: 'API oficial Anthropic',
                  },
                ].map((p) => {
                  const cfg = (store.ai.providers as any)[p.key];
                  const isSelected = store.ai.selectedProvider === p.key;
                  return (
                    <div
                      key={p.key}
                      className={`p-4 rounded-2xl border space-y-2.5 ${
                        isSelected && store.ai.mode === 'manual'
                          ? 'bg-white/[0.09] border-white/10'
                          : 'bg-white/[0.035] border-white/8'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <div>
                          <p className="text-xs font-bold text-white">{p.name}</p>
                          <p className="text-[10px] text-white/45">{p.hint}</p>
                        </div>
                        <button
                          onClick={() => update('ai', { selectedProvider: p.key })}
                          className={`px-2.5 py-1 rounded-lg text-[10.5px] font-medium cursor-pointer ${
                            cfg.apiKey
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : 'bg-white/8 text-white/55'
                          }`}
                        >
                          {cfg.apiKey ? 'Conectado ✓' : 'Selecionar'}
                        </button>
                      </div>

                      <input
                        type="password"
                        value={cfg.apiKey || ''}
                        onChange={(e) =>
                          update('ai', { providers: { [p.key]: { apiKey: e.target.value } } })
                        }
                        placeholder={`Chave API (${p.placeholder})`}
                        className="w-full bg-black/40 border border-white/10 rounded-xl px-3 py-1.5 text-xs text-white font-mono-num focus:outline-none focus:border-white/30"
                      />

                      <select
                        value={cfg.model}
                        onChange={(e) =>
                          update('ai', { providers: { [p.key]: { model: e.target.value } } })
                        }
                        className="w-full bg-[var(--shu-surface1)] border border-white/10 rounded-xl px-3 py-1.5 text-xs text-white focus:outline-none"
                      >
                        {p.models.map((mod) => (
                          <option key={mod} value={mod}>
                            {mod}
                          </option>
                        ))}
                      </select>
                    </div>
                  );
                })}
              </div>

              {/* Ollama Local */}
              <div className="p-4 rounded-2xl bg-white/[0.035] border border-white/8 grid grid-cols-2 gap-3 items-end">
                <div>
                  <label className="text-xs font-semibold text-white block mb-1">
                    Ollama Local (offline)
                  </label>
                  <input
                    value={store.ai.providers.ollama.endpoint}
                    onChange={(e) =>
                      update('ai', { providers: { ollama: { endpoint: e.target.value } } })
                    }
                    className="w-full bg-black/40 border border-white/10 rounded-xl px-3 py-1.5 text-xs text-white font-mono-num"
                  />
                </div>
                <div>
                  <label className="text-[11px] text-white/55 block mb-1">Modelo Local</label>
                  <input
                    value={store.ai.providers.ollama.model}
                    onChange={(e) =>
                      update('ai', { providers: { ollama: { model: e.target.value } } })
                    }
                    placeholder="llama3.2, qwen2.5, gemma3..."
                    className="w-full bg-black/40 border border-white/10 rounded-xl px-3 py-1.5 text-xs text-white font-mono-num"
                  />
                </div>
              </div>

              {/* Live AI Tester */}
              <div className="p-4 rounded-2xl bg-white/[0.04] border border-white/10 space-y-2.5">
                <p className="text-xs font-semibold text-white">Testar Cérebro da Shu agora</p>
                <div className="flex gap-2">
                  <input
                    value={testPrompt}
                    onChange={(e) => setTestPrompt(e.target.value)}
                    className="flex-1 bg-black/40 border border-white/10 rounded-xl px-3 py-2 text-xs text-white"
                  />
                  <button
                    onClick={handleTestAi}
                    disabled={testingAi}
                    className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                    {testingAi ? 'Testando...' : 'Testar'}
                  </button>
                </div>
                {testResult && (
                  <p className="text-xs text-emerald-200 bg-emerald-500/10 border border-emerald-400/25 rounded-xl p-3">
                    {testResult}
                  </p>
                )}
              </div>
            </div>
          )}

          {/* ==================== SECTION: NOTION ==================== */}
          {section === 'notion' && (
            <div className="max-w-3xl mx-auto space-y-5">
              <div>
                <h2 className="text-xl font-bold text-white">Integração Oficial Notion</h2>
                <p className="text-xs text-white/50">
                  Conecte seu Internal Integration Token do Notion (notion.so/profile/integrations) e compartilhe seus bancos de tarefas/cronograma com a integração.
                </p>
              </div>

              <div className="p-5 rounded-2xl bg-white/[0.04] border border-white/10 space-y-3">
                <label className="text-xs font-semibold text-white block">Notion Integration Token</label>
                <div className="flex gap-2">
                  <input
                    type="password"
                    value={notionToken}
                    onChange={(e) => setNotionToken(e.target.value)}
                    placeholder="ntn_... ou secret_..."
                    className="flex-1 bg-black/40 border border-white/12 rounded-xl px-3 py-2 text-xs text-white font-mono-num"
                  />
                  <button
                    onClick={handleConnectNotion}
                    disabled={testingNotion}
                    className="px-4 py-2 rounded-xl bg-white text-black text-xs font-bold hover:bg-white/90 flex items-center gap-1.5 cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${testingNotion ? 'animate-spin' : ''}`} />
                    Conectar & Buscar
                  </button>
                </div>

                {notionMsg && (
                  <p className="text-xs text-white bg-white/[0.09] border border-white/10 rounded-xl p-2.5">
                    {notionMsg}
                  </p>
                )}

                <div className="pt-2">
                  <label className="text-xs font-semibold text-white block mb-1">
                    Database ID de Tarefas / Cronograma
                  </label>
                  <div className="flex gap-2">
                    <input
                      value={store.notion.tasksDatabaseId || ''}
                      onChange={(e) => update('notion', { tasksDatabaseId: e.target.value })}
                      placeholder="Cole o ID do Database ou selecione abaixo após conectar"
                      className="flex-1 bg-black/40 border border-white/12 rounded-xl px-3 py-2 text-xs text-white font-mono-num"
                    />
                    <button
                      onClick={() => window.shuAPI?.notionSync()}
                      className="px-3.5 py-2 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/30 text-emerald-300 text-xs font-semibold cursor-pointer"
                    >
                      Sincronizar Agora
                    </button>
                  </div>
                </div>

                {notionDbs.length > 0 && (
                  <div className="space-y-1.5 pt-2">
                    <p className="text-[11px] text-white/50">Databases encontrados na sua conta:</p>
                    {notionDbs.map((db) => (
                      <button
                        key={db.id}
                        onClick={() => update('notion', { tasksDatabaseId: db.id })}
                        className={`w-full flex items-center justify-between p-2.5 rounded-xl border text-left text-xs cursor-pointer ${
                          store.notion.tasksDatabaseId === db.id
                            ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-200'
                            : 'bg-white/[0.04] border-white/8 text-white/80 hover:bg-white/[0.08]'
                        }`}
                      >
                        <span>{db.title}</span>
                        <span className="font-mono-num text-[10px] text-white/45">{db.id.slice(0, 12)}...</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ==================== SECTION: FUNÇÕES & COMANDOS ==================== */}
          {section === 'functions' && (
            <div className="max-w-4xl mx-auto space-y-5">
              <div>
                <h2 className="text-xl font-bold text-white">Ensinar a Shu & Funções</h2>
                <p className="text-xs text-white/50">
                  Crie comandos personalizados de voz ou texto para abrir seus projetos, sites ou apps instantaneamente.
                </p>
              </div>

              <form
                onSubmit={handleAddFunction}
                className="p-4 rounded-2xl bg-white/[0.04] border border-white/10 grid grid-cols-[1fr_1fr_1.4fr_auto] gap-2.5 items-end"
              >
                <div>
                  <label className="text-[11px] text-white/50 block mb-1">Nome</label>
                  <input
                    value={fnName}
                    onChange={(e) => setFnName(e.target.value)}
                    placeholder="Ex: Meu Dashboard"
                    className="w-full bg-black/40 border border-white/10 rounded-xl px-3 py-2 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="text-[11px] text-white/50 block mb-1">Quando eu disser...</label>
                  <input
                    value={fnTrigger}
                    onChange={(e) => setFnTrigger(e.target.value)}
                    placeholder="Ex: abrir painel"
                    className="w-full bg-black/40 border border-white/10 rounded-xl px-3 py-2 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="text-[11px] text-white/50 block mb-1">Site (URL) ou Programa</label>
                  <input
                    value={fnTarget}
                    onChange={(e) => setFnTarget(e.target.value)}
                    placeholder="https://... ou C:\caminho\app.exe"
                    className="w-full bg-black/40 border border-white/10 rounded-xl px-3 py-2 text-xs text-white"
                  />
                </div>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-white text-black text-xs font-bold flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Salvar
                </button>
              </form>

              <div className="space-y-2">
                {store.customFunctions.map((fn) => (
                  <div
                    key={fn.id}
                    className="flex items-center justify-between p-3.5 rounded-2xl bg-white/[0.035] border border-white/8"
                  >
                    <div>
                      <p className="text-xs font-semibold text-white">{fn.name}</p>
                      <p className="text-[11px] text-white/50">
                        Gatilho: <span className="text-white">&quot;{fn.trigger}&quot;</span> → {fn.target}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => window.shuAPI?.openApp(fn.target)}
                        className="px-3 py-1.5 rounded-lg bg-white/8 hover:bg-white/15 text-xs text-white cursor-pointer"
                      >
                        Testar
                      </button>
                      <button
                        onClick={() =>
                          update(
                            'customFunctions',
                            store.customFunctions.filter((x) => x.id !== fn.id)
                          )
                        }
                        className="p-1.5 rounded-lg bg-rose-500/15 text-rose-300 hover:bg-rose-500/30 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ==================== SECTION: CELULAR & ARQUIVOS ==================== */}
          {section === 'mobile' && (
            <div className="max-w-4xl mx-auto space-y-5">
              <div>
                <h2 className="text-xl font-bold text-white">App Mobile & Transferência Bidirecional</h2>
                <p className="text-xs text-white/50">
                  Escaneie o QR Code com a câmera do celular (na mesma rede Wi-Fi) para instalar o App Web (PWA) da Shu, controlar seu PC remotamente e trocar arquivos em alta velocidade!
                </p>
              </div>

              <div className="grid grid-cols-[260px_1fr] gap-5">
                <div className="p-5 rounded-3xl bg-[var(--shu-surface1)] border border-white/10 flex flex-col items-center text-center gap-3">
                  {mobileInfo?.qrDataUrl && (
                    <img src={mobileInfo.qrDataUrl} alt="QR Code" className="w-48 h-48 rounded-xl" />
                  )}
                  <div className="w-full">
                    <p className="text-xs font-semibold text-white">Endereço Local</p>
                    <p className="text-[11px] font-mono-num text-white break-all mt-0.5">
                      {mobileInfo?.url}
                    </p>
                  </div>
                  <span
                    className={`text-xs px-3 py-1 rounded-full ${
                      (mobileInfo?.connectedClients || 0) > 0
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : 'bg-white/8 text-white/55'
                    }`}
                  >
                    {(mobileInfo?.connectedClients || 0) > 0
                      ? `${mobileInfo?.connectedClients} celular(es) conectado(s)`
                      : 'Aguardando conexão do celular'}
                  </span>
                  <button
                    onClick={() => window.shuAPI?.newMobileQr().then(setMobileInfo)}
                    className="text-xs px-3 py-1.5 rounded-full bg-white/10 hover:bg-white/20 text-white transition"
                  >
                    Gerar novo QR
                  </button>
                  <p className="text-[11px] text-white/45">O QR vale 5 minutos e pareia um celular.</p>

                  <div className="w-full text-left mt-1">
                    <p className="text-xs font-semibold text-white mb-1.5">Celulares pareados</p>
                    {(mobileInfo?.devices || []).length === 0 ? (
                      <p className="text-[11px] text-white/45">Nenhum ainda. Escaneie o QR com a câmera do celular.</p>
                    ) : (
                      <ul className="space-y-1.5">
                        {(mobileInfo?.devices || []).map((d) => (
                          <li key={d.id} className="flex items-center justify-between gap-2 text-[11px] text-white/80">
                            <span className="truncate">{d.name}</span>
                            <button
                              onClick={() =>
                                window.shuAPI?.revokeMobileDevice(d.id).then(() => window.shuAPI?.getMobileInfo().then(setMobileInfo))
                              }
                              className="text-red-300 hover:text-red-200 shrink-0"
                            >
                              Remover acesso
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>

                <div className="space-y-4">
                  <div className="p-4 rounded-2xl bg-white/[0.04] border border-white/8 flex items-center justify-between gap-3">
                    <div>
                      <p className="text-xs font-semibold text-white">Enviar arquivos do PC para o Celular</p>
                      <p className="text-[11px] text-white/50">
                        Pasta local: <span className="font-mono-num">{mobileInfo?.transfersDir}</span>
                      </p>
                    </div>
                    <div className="flex gap-2 shrink-0">
                      <button
                        onClick={() => window.shuAPI?.pickFiles()}
                        className="px-3.5 py-2 rounded-xl bg-white text-black text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                      >
                        <Upload className="w-3.5 h-3.5" /> Selecionar
                      </button>
                      <button
                        onClick={() => window.shuAPI?.openTransfersFolder()}
                        className="p-2 rounded-xl bg-white/8 hover:bg-white/15 text-white cursor-pointer"
                      >
                        <FolderOpen className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {/* Optional Remote Tunnel URL */}
                  <div className="p-4 rounded-2xl bg-white/[0.035] border border-white/8 space-y-2">
                    <p className="text-xs font-semibold text-white">Acesso Remoto fora do Wi-Fi (Opcional)</p>
                    <p className="text-[11px] text-white/45">
                      Se usar Cloudflare Tunnel ou Tailscale apontando para a porta {mobileInfo?.port || 47821}, cole a URL aqui para gerar o QR remoto.
                    </p>
                    <input
                      value={store.mobile.remoteUrl || ''}
                      onChange={(e) => update('mobile', { remoteUrl: e.target.value })}
                      placeholder="https://shu.seudominio.com (opcional)"
                      className="w-full bg-black/40 border border-white/10 rounded-xl px-3 py-1.5 text-xs text-white font-mono-num"
                    />
                  </div>

                  {/* Recent Transfers */}
                  <div className="p-4 rounded-2xl bg-white/[0.035] border border-white/8 space-y-2">
                    <p className="text-xs font-semibold text-white">
                      Histórico de Transferências ({store.transfers.length})
                    </p>
                    <div className="max-h-44 overflow-y-auto space-y-1.5">
                      {store.transfers.map((t) => (
                        <div
                          key={t.id}
                          onClick={() => window.shuAPI?.openPath(t.filePath)}
                          className="flex items-center justify-between p-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] cursor-pointer text-xs"
                        >
                          <span className="truncate">{t.fileName}</span>
                          <span className="text-[10.5px] text-white/45 shrink-0 ml-2 flex items-center gap-2">
                            {formatBytes(t.size)} <ExternalLink className="w-3 h-3" />
                          </span>
                        </div>
                      ))}
                      {store.transfers.length === 0 && (
                        <p className="text-xs text-white/40 py-4 text-center">
                          Nenhum arquivo transferido ainda.
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ==================== SECTION: VISUAL & WINDOWS ==================== */}
          {section === 'visual' && (
            <div className="max-w-3xl mx-auto space-y-4">
              <div>
                <h2 className="text-xl font-bold text-white">Visual, OLED & Integração Windows</h2>
                <p className="text-xs text-white/50">
                  Calibrado para telas AMOLED e OLED.
                </p>
              </div>

              <div className="space-y-2.5">
                {[
                  {
                    key: 'oledPureBlack',
                    title: 'Preto Puro AMOLED (#000000)',
                    desc: 'Desliga os pixels da Dynamic Island para fundir com a borda da tela.',
                    value: store.shu.oledPureBlack,
                  },
                  {
                    key: 'autoHideFullscreen',
                    title: 'Ocultar suavemente em Tela Cheia',
                    desc: 'Recolhe a ilha para uma linha discreta em vídeos/jogos fullscreen; passe o mouse no topo para revelar.',
                    value: store.shu.autoHideFullscreen,
                  },
                  {
                    key: 'animationsEnabled',
                    title: 'Animações fluidas de mola (Spring Physics)',
                    desc: 'Transições orgânicas ao expandir, ouvir voz e receber arquivos.',
                    value: store.shu.animationsEnabled,
                  },
                  {
                    key: 'eyeTrackingEnabled',
                    title: 'Olhos da Shu acompanham o cursor',
                    desc: 'Micro-interação viva quando o mouse passa perto da Dynamic Island.',
                    value: store.shu.eyeTrackingEnabled,
                  },
                  {
                    key: 'ttsEnabled',
                    title: 'Voz falada da Shu (TTS Português)',
                    desc: 'A Shu responde falando em voz alta além de exibir o texto.',
                    value: store.shu.ttsEnabled,
                  },
                ].map((opt) => (
                  <div
                    key={opt.key}
                    className="p-4 rounded-2xl bg-white/[0.035] border border-white/8 flex items-center justify-between gap-4"
                  >
                    <div>
                      <p className="text-xs font-semibold text-white">{opt.title}</p>
                      <p className="text-[11px] text-white/45">{opt.desc}</p>
                    </div>
                    <button
                      onClick={() => update('shu', { [opt.key]: !opt.value })}
                      className={`w-11 h-6 rounded-full transition-colors p-0.5 cursor-pointer shrink-0 ${
                        opt.value ? 'bg-emerald-500' : 'bg-white/15'
                      }`}
                    >
                      <div
                        className={`w-5 h-5 rounded-full bg-white transition-transform ${
                          opt.value ? 'translate-x-5' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>
                ))}

                {/* Start with Windows */}
                <div className="p-4 rounded-2xl bg-white/[0.04] border border-white/10 flex items-center justify-between gap-4">
                  <div>
                    <p className="text-xs font-semibold text-white flex items-center gap-1.5">
                      <Check className="w-3.5 h-3.5 text-white" /> Iniciar junto com o Windows
                    </p>
                    <p className="text-[11px] text-white/50">
                      Ativa a Shu Dynamic Island automaticamente ao ligar o computador.
                    </p>
                  </div>
                  <button
                    onClick={() => window.shuAPI?.setStartup(!store.shu.startWithWindows)}
                    className={`w-11 h-6 rounded-full transition-colors p-0.5 cursor-pointer shrink-0 ${
                      store.shu.startWithWindows ? 'bg-white' : 'bg-white/15'
                    }`}
                  >
                    <div
                      className={`w-5 h-5 rounded-full bg-white transition-transform ${
                        store.shu.startWithWindows ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>

                {/* Island Size */}
                <div className="p-4 rounded-2xl bg-white/[0.035] border border-white/8 flex items-center justify-between">
                  <div>
                    <p className="text-xs font-semibold text-white">Tamanho da Pílula Recolhida</p>
                    <p className="text-[11px] text-white/45">Ajuste a largura da Dynamic Island no topo da tela.</p>
                  </div>
                  <div className="flex gap-1.5">
                    {(['small', 'medium', 'large'] as const).map((sz) => (
                      <button
                        key={sz}
                        onClick={() => update('shu', { islandSize: sz })}
                        className={`px-3 py-1.5 rounded-xl text-xs font-medium cursor-pointer ${
                          store.shu.islandSize === sz
                            ? 'bg-white text-black'
                            : 'bg-white/8 text-white/70'
                        }`}
                      >
                        {sz === 'small' ? 'Pequena' : sz === 'medium' ? 'Média' : 'Grande'}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
        </div>
      </main>
    </div>
  );
};
