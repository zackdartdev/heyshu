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
import { ShuAvatar } from './ShuAvatar';
import { formatBytes } from './IslandPanels';

type StudioSection = 'home' | 'customize' | 'brain' | 'notion' | 'functions' | 'mobile' | 'visual';

const MOOD_LIST: Array<{ id: ShuMood; label: string }> = [
  { id: 'idle', label: 'Repouso' },
  { id: 'listening', label: 'Ouvindo' },
  { id: 'thinking', label: 'Pensando' },
  { id: 'speaking', label: 'Falando' },
  { id: 'happy', label: 'Feliz' },
  { id: 'focused', label: 'Foco' },
  { id: 'curious', label: 'Curiosa' },
  { id: 'sleepy', label: 'Dormindo' },
  { id: 'surprised', label: 'Surpresa' },
  { id: 'working', label: 'Carregando' },
];

const BODY_COLORS = ['#0F172A', '#18181B', '#1E1B4B', '#042F2E', '#2E1065', '#1F2937', '#090D16', '#3B0764'];
const ACCENT_COLORS = ['#38BDF8', '#34D399', '#A78BFA', '#FB7185', '#FBBF24', '#60A5FA', '#F472B6', '#2DD4BF'];

const ACCESSORIES: Array<{ id: ShuAccessory; label: string }> = [
  { id: 'none', label: 'Nenhum' },
  { id: 'halo', label: 'Halo Cyber' },
  { id: 'headphones', label: 'Headset' },
  { id: 'cat-ears', label: 'Orelhinhas' },
  { id: 'crown', label: 'Coroa' },
  { id: 'visor-cap', label: 'Boné Tech' },
  { id: 'spark', label: 'Estrela' },
];

const VISOR_STYLES: Array<{ id: ShuVisorStyle; label: string }> = [
  { id: 'cyber', label: 'Cyber OLED' },
  { id: 'kawaii', label: 'Kawaii' },
  { id: 'minimal', label: 'Minimal' },
  { id: 'aurora', label: 'Aurora' },
];

export const ShuStudio: React.FC = () => {
  const initialSec = (() => {
    const hash = window.location.hash;
    const match = hash.match(/section=([a-z]+)/i);
    return (match?.[1] as StudioSection) || 'home';
  })();

  const [section, setSection] = useState<StudioSection>(initialSec);
  const [store, setStore] = useState<StoreData | null>(null);
  const [previewMood, setPreviewMood] = useState<ShuMood>('idle');
  const [mobileInfo, setMobileInfo] = useState<MobileConnectionInfo | null>(null);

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

    const unsubs = [
      api.on('mobile-qr-updated', (info) => setMobileInfo(info as MobileConnectionInfo)),
      api.on('store-updated', (d) => setStore({ ...d })),
      api.on('studio-section', (sec) => setSection(sec as StudioSection)),
      api.on('mobile-clients', (count) =>
        setMobileInfo((prev) => (prev ? { ...prev, connectedClients: count } : prev))
      ),
    ];
    return () => unsubs.forEach((u) => u());
  }, []);

  if (!store) {
    return (
      <div className="w-full h-full bg-[var(--shu-surface0)] flex items-center justify-center text-white/60 text-sm">
        Carregando Shu Studio...
      </div>
    );
  }

  const update = async (sec: string, patch: unknown) => {
    await window.shuAPI?.updateSection(sec, patch);
  };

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

  const navItems: Array<{ id: StudioSection; label: string; icon: any; group: string }> = [
    { id: 'home', label: 'Início', icon: Home, group: 'GERAL' },
    { id: 'customize', label: 'Personalizar Shu', icon: Palette, group: 'GERAL' },
    { id: 'brain', label: 'Cérebro (IA)', icon: Cpu, group: 'ASSISTENTE' },
    { id: 'notion', label: 'Notion & Agenda', icon: BookOpen, group: 'ASSISTENTE' },
    { id: 'functions', label: 'Funções & Comandos', icon: Sparkles, group: 'ASSISTENTE' },
    { id: 'mobile', label: 'Celular & Arquivos', icon: Smartphone, group: 'CONEXÕES' },
    { id: 'visual', label: 'Visual & Windows', icon: Sliders, group: 'CONEXÕES' },
  ];

  const accent = store.shu.accentColor || '#38BDF8';

  return (
    <div className="w-full h-full bg-[var(--shu-surface0)] text-white flex flex-col overflow-hidden border border-white/10">
      {/* Custom Native Frameless Titlebar */}
      <div className="h-10 bg-[#07090E] border-b border-white/[0.07] px-4 flex items-center justify-between drag-region shrink-0">
        <div className="flex items-center gap-2.5">
          <ShuAvatar
            size={22}
            mood="idle"
            bodyColor={store.shu.bodyColor}
            accentColor={accent}
            eyeColor={store.shu.eyeColor}
            accessory={store.shu.accessory}
          />
          <span className="text-xs font-bold tracking-tight text-white">
            {store.shu.name} Studio
          </span>
          <span className="text-[10px] px-2 py-0.5 rounded-full bg-white/[0.06] text-white/50">
            v1.2
          </span>
        </div>

        <div className="flex items-center gap-1 no-drag">
          <button
            onClick={() => window.shuAPI?.minimizeStudio()}
            className="w-8 h-7 rounded-lg hover:bg-white/10 flex items-center justify-center text-white/60 hover:text-white cursor-pointer"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => window.shuAPI?.maximizeStudio()}
            className="w-8 h-7 rounded-lg hover:bg-white/10 flex items-center justify-center text-white/60 hover:text-white cursor-pointer"
          >
            <Square className="w-3 h-3" />
          </button>
          <button
            onClick={() => window.shuAPI?.closeStudio()}
            className="w-8 h-7 rounded-lg hover:bg-rose-500/80 flex items-center justify-center text-white/60 hover:text-white cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Main Layout */}
      <div className="flex-1 flex min-h-0">
        {/* Sidebar */}
        <aside className="w-56 bg-[#0B0E15] border-r border-white/[0.07] p-3 flex flex-col gap-1 shrink-0">
          {['GERAL', 'ASSISTENTE', 'CONEXÕES'].map((group) => (
            <div key={group} className="mb-2">
              <p className="text-[10px] font-semibold tracking-wider text-white/35 px-2.5 mb-1">
                {group}
              </p>
              {navItems
                .filter((n) => n.group === group)
                .map((item) => {
                  const Icon = item.icon;
                  const active = section === item.id;
                  return (
                    <button
                      key={item.id}
                      onClick={() => setSection(item.id)}
                      className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium transition-all cursor-pointer mb-0.5 ${
                        active
                          ? 'bg-white/[0.11] text-white'
                          : 'text-white/55 hover:text-white hover:bg-white/[0.05]'
                      }`}
                    >
                      <Icon className="w-4 h-4" style={{ color: active ? accent : undefined }} />
                      {item.label}
                    </button>
                  );
                })}
            </div>
          ))}

          <div className="mt-auto p-3 rounded-2xl bg-white/[0.04] border border-white/8">
            <p className="text-[11px] font-semibold text-white">Atalhos Globais</p>
            <div className="mt-1.5 space-y-1 text-[10.5px] text-white/55 font-mono-num">
              <div className="flex justify-between">
                <span>Abrir Ilha</span>
                <span className="text-cyan-300">Alt + Space</span>
              </div>
              <div className="flex justify-between">
                <span>Falar com Shu</span>
                <span className="text-cyan-300">Alt + V</span>
              </div>
              <div className="flex justify-between">
                <span>Arquivos/Drop</span>
                <span className="text-cyan-300">Alt + D</span>
              </div>
            </div>
          </div>
        </aside>

        {/* Content Area */}
        <main className="flex-1 overflow-y-auto p-6">
          {/* ==================== SECTION: HOME ==================== */}
          {section === 'home' && (
            <div className="max-w-4xl mx-auto space-y-5">
              {/* Hero Banner */}
              <div className="rounded-3xl bg-gradient-to-br from-white/[0.07] via-[#0E131F] to-[#090B10] border border-white/10 p-6 flex items-center justify-between gap-6">
                <div className="flex items-center gap-5">
                  <ShuAvatar
                    size={78}
                    mood="happy"
                    bodyColor={store.shu.bodyColor}
                    accentColor={accent}
                    eyeColor={store.shu.eyeColor}
                    visorStyle={store.shu.visorStyle}
                    accessory={store.shu.accessory}
                  />
                  <div>
                    <h1 className="text-2xl font-bold text-white">
                      Olá, {store.profile.userName}!
                    </h1>
                    <p className="text-xs text-white/55 mt-1">
                      Sua assistente <strong className="text-white">{store.shu.name}</strong> está rodando nativamente na Dynamic Island do {store.profile.deviceLabel}.
                    </p>
                    <div className="flex items-center gap-2 mt-3">
                      <button
                        onClick={() => setSection('customize')}
                        className="px-3.5 py-1.5 rounded-xl bg-cyan-500 text-black text-xs font-semibold hover:bg-cyan-400 cursor-pointer"
                      >
                        Personalizar Shu
                      </button>
                      <button
                        onClick={() => setSection('mobile')}
                        className="px-3.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/16 text-white text-xs font-medium cursor-pointer"
                      >
                        Parear Celular
                      </button>
                    </div>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <span className="text-xs font-semibold text-cyan-300">Nível {store.profile.level}</span>
                  <p className="font-mono-num text-2xl font-bold text-white">{store.profile.xp} XP</p>
                  <p className="text-[11px] text-white/40">{store.memories.length} memórias no grafo</p>
                </div>
              </div>

              {/* Quick Cards Grid (like Video 1!) */}
              <div className="grid grid-cols-3 gap-3.5">
                {[
                  {
                    title: 'Cérebro (IA)',
                    sub: store.ai.mode === 'auto' ? 'Automático Multi-IA' : store.ai.mode === 'local' ? 'Local (Ollama)' : store.ai.selectedProvider,
                    color: '#A78BFA',
                    icon: Cpu,
                    sec: 'brain',
                  },
                  {
                    title: 'Notion & Cronograma',
                    sub: store.notion.connected ? `Conectado: ${store.notion.workspaceName}` : 'Clique para conectar API',
                    color: '#34D399',
                    icon: BookOpen,
                    sec: 'notion',
                  },
                  {
                    title: 'Celular & Arquivos',
                    sub: `${mobileInfo?.connectedClients || 0} conectado • ${store.transfers.length} arquivos`,
                    color: '#38BDF8',
                    icon: Smartphone,
                    sec: 'mobile',
                  },
                  {
                    title: 'Visual & Animações',
                    sub: store.shu.oledPureBlack ? 'OLED Pure Black 120Hz' : 'Glass Transparente',
                    color: '#FB7185',
                    icon: Palette,
                    sec: 'customize',
                  },
                  {
                    title: 'Funções da Shu',
                    sub: `${store.customFunctions.length} comandos ensinados`,
                    color: '#FBBF24',
                    icon: Sparkles,
                    sec: 'functions',
                  },
                  {
                    title: 'Windows Nativo',
                    sub: store.shu.startWithWindows ? 'Inicia com o Windows' : 'Inicialização manual',
                    color: '#60A5FA',
                    icon: Shield,
                    sec: 'visual',
                  },
                ].map((c) => {
                  const Icon = c.icon;
                  return (
                    <button
                      key={c.title}
                      onClick={() => setSection(c.sec as StudioSection)}
                      className="p-4 rounded-2xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/8 text-left transition-all cursor-pointer group"
                    >
                      <div
                        className="w-9 h-9 rounded-xl flex items-center justify-center mb-3"
                        style={{ backgroundColor: `${c.color}22`, color: c.color }}
                      >
                        <Icon className="w-4 h-4" />
                      </div>
                      <p className="text-sm font-semibold text-white group-hover:text-cyan-200 transition-colors">
                        {c.title}
                      </p>
                      <p className="text-[11px] text-white/50 mt-0.5 truncate">{c.sub}</p>
                    </button>
                  );
                })}
              </div>

              {/* User Profile Name */}
              <div className="p-4 rounded-2xl bg-white/[0.035] border border-white/8 flex items-center justify-between gap-4">
                <div>
                  <p className="text-xs font-semibold text-white">Como a Shu deve te chamar?</p>
                  <p className="text-[11px] text-white/45">Usado nas saudações, memória em grafo e respostas de voz.</p>
                </div>
                <input
                  value={store.profile.userName}
                  onChange={(e) => update('profile', { userName: e.target.value })}
                  className="w-56 bg-white/6 border border-white/12 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-400/60"
                />
              </div>
            </div>
          )}

          {/* ==================== SECTION: PERSONALIZAR SHU ==================== */}
          {section === 'customize' && (
            <div className="max-w-4xl mx-auto space-y-5">
              <div>
                <h2 className="text-xl font-bold text-white">Personalizar {store.shu.name}</h2>
                <p className="text-xs text-white/50">
                  Adapte o visual, expressões, acessórios e personalidade da sua assistente na Dynamic Island.
                </p>
              </div>

              <div className="grid grid-cols-[280px_1fr] gap-5">
                {/* Live Avatar Preview Card */}
                <div className="rounded-3xl bg-[var(--shu-surface1)] border border-white/10 p-5 flex flex-col items-center gap-4">
                  <div className="py-4">
                    <ShuAvatar
                      size={112}
                      mood={previewMood}
                      bodyColor={store.shu.bodyColor}
                      accentColor={store.shu.accentColor}
                      eyeColor={store.shu.eyeColor}
                      visorStyle={store.shu.visorStyle}
                      accessory={store.shu.accessory}
                      blinkEnabled={store.shu.blinkEnabled}
                      animationsEnabled={store.shu.animationsEnabled}
                    />
                  </div>
                  <div className="w-full">
                    <p className="text-[10px] uppercase tracking-wider text-white/40 mb-2 text-center">
                      Testar Expressões
                    </p>
                    <div className="flex flex-wrap justify-center gap-1.5">
                      {MOOD_LIST.map((m) => (
                        <button
                          key={m.id}
                          onClick={() => setPreviewMood(m.id)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-medium transition-all cursor-pointer ${
                            previewMood === m.id
                              ? 'bg-cyan-500 text-black'
                              : 'bg-white/[0.06] text-white/70 hover:bg-white/12'
                          }`}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Controls */}
                <div className="space-y-4">
                  {/* Name & Personality */}
                  <div className="p-4 rounded-2xl bg-white/[0.035] border border-white/8 space-y-3">
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="text-[11px] text-white/55 block mb-1">Nome da Assistente</label>
                        <input
                          value={store.shu.name}
                          onChange={(e) => update('shu', { name: e.target.value })}
                          className="w-full bg-white/6 border border-white/12 rounded-xl px-3 py-1.5 text-xs text-white"
                        />
                      </div>
                      <div>
                        <label className="text-[11px] text-white/55 block mb-1">Estilo dos Olhos</label>
                        <div className="grid grid-cols-2 gap-1.5">
                          {VISOR_STYLES.map((vs) => (
                            <button
                              key={vs.id}
                              onClick={() => update('shu', { visorStyle: vs.id })}
                              className={`py-1.5 rounded-lg text-[11px] border cursor-pointer ${
                                store.shu.visorStyle === vs.id
                                  ? 'bg-cyan-500/20 border-cyan-400/50 text-cyan-200'
                                  : 'bg-white/5 border-white/8 text-white/60'
                              }`}
                            >
                              {vs.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>

                    <div>
                      <label className="text-[11px] text-white/55 block mb-1">Personalidade / System Prompt da Shu</label>
                      <textarea
                        rows={3}
                        value={store.shu.personality}
                        onChange={(e) => update('shu', { personality: e.target.value })}
                        className="w-full bg-white/6 border border-white/12 rounded-xl px-3 py-2 text-xs text-white resize-none focus:outline-none focus:border-cyan-400/50"
                      />
                    </div>
                  </div>

                  {/* Colors */}
                  <div className="p-4 rounded-2xl bg-white/[0.035] border border-white/8 space-y-3">
                    <div>
                      <p className="text-[11px] text-white/55 mb-2">Cor do Corpo</p>
                      <div className="flex gap-2 flex-wrap">
                        {BODY_COLORS.map((c) => (
                          <button
                            key={c}
                            onClick={() => update('shu', { bodyColor: c })}
                            className={`w-7 h-7 rounded-full border-2 cursor-pointer transition-transform ${
                              store.shu.bodyColor === c ? 'border-white scale-110' : 'border-white/15'
                            }`}
                            style={{ backgroundColor: c }}
                          />
                        ))}
                      </div>
                    </div>
                    <div>
                      <p className="text-[11px] text-white/55 mb-2">Cor de Destaque & Olhos</p>
                      <div className="flex gap-2 flex-wrap">
                        {ACCENT_COLORS.map((c) => (
                          <button
                            key={c}
                            onClick={() => update('shu', { accentColor: c, eyeColor: c })}
                            className={`w-7 h-7 rounded-full border-2 cursor-pointer transition-transform ${
                              store.shu.accentColor === c ? 'border-white scale-110' : 'border-transparent'
                            }`}
                            style={{ backgroundColor: c }}
                          />
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Accessories */}
                  <div className="p-4 rounded-2xl bg-white/[0.035] border border-white/8">
                    <p className="text-[11px] text-white/55 mb-2">Acessórios</p>
                    <div className="grid grid-cols-4 gap-2">
                      {ACCESSORIES.map((acc) => (
                        <button
                          key={acc.id}
                          onClick={() => update('shu', { accessory: acc.id })}
                          className={`py-2 px-2 rounded-xl text-xs font-medium border cursor-pointer transition-all ${
                            store.shu.accessory === acc.id
                              ? 'bg-cyan-500/20 border-cyan-400/50 text-cyan-200'
                              : 'bg-white/[0.04] border-white/8 text-white/65 hover:bg-white/10'
                          }`}
                        >
                          {acc.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ==================== SECTION: CÉREBRO (IA) ==================== */}
          {section === 'brain' && (
            <div className="max-w-4xl mx-auto space-y-5">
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
                          ? 'bg-cyan-500/10 border-cyan-400/45'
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
                        className="w-full bg-black/40 border border-white/10 rounded-xl px-3 py-1.5 text-xs text-white font-mono-num focus:outline-none focus:border-cyan-400/50"
                      />

                      <select
                        value={cfg.model}
                        onChange={(e) =>
                          update('ai', { providers: { [p.key]: { model: e.target.value } } })
                        }
                        className="w-full bg-[#0F131C] border border-white/10 rounded-xl px-3 py-1.5 text-xs text-white focus:outline-none"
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
                  <p className="text-xs text-cyan-200 bg-cyan-500/10 border border-cyan-400/25 rounded-xl p-2.5">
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
                  className="px-4 py-2 rounded-xl bg-cyan-500 text-black text-xs font-bold flex items-center gap-1 cursor-pointer"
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
                        Gatilho: <span className="text-cyan-300">&quot;{fn.trigger}&quot;</span> → {fn.target}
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
                    <p className="text-[11px] font-mono-num text-cyan-300 break-all mt-0.5">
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
                        className="px-3.5 py-2 rounded-xl bg-cyan-500 text-black text-xs font-bold flex items-center gap-1.5 cursor-pointer"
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
                <div className="p-4 rounded-2xl bg-white/[0.04] border border-cyan-400/20 flex items-center justify-between gap-4">
                  <div>
                    <p className="text-xs font-semibold text-white flex items-center gap-1.5">
                      <Check className="w-3.5 h-3.5 text-cyan-400" /> Iniciar junto com o Windows
                    </p>
                    <p className="text-[11px] text-white/50">
                      Ativa a Shu Dynamic Island automaticamente ao ligar o computador.
                    </p>
                  </div>
                  <button
                    onClick={() => window.shuAPI?.setStartup(!store.shu.startWithWindows)}
                    className={`w-11 h-6 rounded-full transition-colors p-0.5 cursor-pointer shrink-0 ${
                      store.shu.startWithWindows ? 'bg-cyan-500' : 'bg-white/15'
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
                            ? 'bg-cyan-500 text-black'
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
        </main>
      </div>
    </div>
  );
};
