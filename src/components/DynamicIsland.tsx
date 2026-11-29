import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Home,
  MessageSquare,
  Brain,
  CalendarDays,
  Timer,
  Smartphone,
  ClipboardList,
  Zap,
  Monitor,
  Settings,
  Mic,
  MicOff,
  Send,
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Volume2,
  Upload,
  X,
  Music2,
  CheckCircle2,
  Clock,
} from 'lucide-react';
import {
  DiagnosticProgress,
  MediaInfo,
  MobileConnectionInfo,
  ShuMood,
  StoreData,
  SystemStats,
} from '../types';
import { ShuAvatar } from './ShuAvatar';
import { t } from '../i18n';
import { MemoryGraph } from './MemoryGraph';
import {
  ClipboardPanel,
  FilesMobilePanel,
  HabitsTimersPanel,
  MyPcPanel,
  NotionSchedulePanel,
  RoutinesPanel,
} from './IslandPanels';

type IslandTab =
  | 'home'
  | 'chat'
  | 'memory'
  | 'notion'
  | 'timers'
  | 'mobile'
  | 'clipboard'
  | 'routines'
  | 'pc';

interface ToastNote {
  title: string;
  subtitle?: string;
  type?: string;
  filePath?: string;
}

export const DynamicIsland: React.FC = () => {
  const [store, setStore] = useState<StoreData | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [activeTab, setActiveTab] = useState<IslandTab>('home');
  const [mood, setMood] = useState<ShuMood>('idle');
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [listening, setListening] = useState(false);
  const [liveTranscript, setLiveTranscript] = useState('');
  const [clock, setClock] = useState(() =>
    new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
  );
  const [media, setMedia] = useState<MediaInfo>({
    hasMedia: false,
    title: 'Nenhuma mídia tocando',
    artist: 'Spotify, YouTube ou Windows Media',
    album: '',
    app: '',
    isPlaying: false,
  });
  const [volume, setVolume] = useState(50);
  const [stats, setStats] = useState<SystemStats | null>(null);
  const [diagnostic, setDiagnostic] = useState<DiagnosticProgress | null>(null);
  const [mobileInfo, setMobileInfo] = useState<MobileConnectionInfo | null>(null);
  const [toast, setToast] = useState<ToastNote | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [compactHidden, setCompactHidden] = useState(false);
  const [hoveringTop, setHoveringTop] = useState(false);
  const [look, setLook] = useState({ x: 0, y: 0 });

  // Active Countdown Timer
  const [timerRemaining, setTimerRemaining] = useState(0);
  const [timerLabel, setTimerLabel] = useState('');
  const [timerRunning, setTimerRunning] = useState(false);

  const speechRef = useRef<any>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const toastTimerRef = useRef<number | null>(null);
  const islandRef = useRef<HTMLDivElement>(null);
  const lastShapeRef = useRef<string>('');

  const syncWindowShape = (w: number, h: number, r: number) => {
    const winW = window.innerWidth || 920;
    const width = Math.max(20, Math.ceil(w));
    const height = Math.max(6, Math.ceil(h));
    const x = Math.max(0, Math.floor((winW - width) / 2));
    const key = `${x}:${width}:${height}:${r}`;
    if (key === lastShapeRef.current) return;
    lastShapeRef.current = key;
    window.shuAPI?.setIslandShape({ x, y: 0, width, height, radius: r });
  };

  const showToast = (note: ToastNote, duration = 4500) => {
    setToast(note);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), duration);
  };

  // Load initial state & wire IPC events
  useEffect(() => {
    const api = window.shuAPI;
    if (!api) return;

    api.getStore().then(setStore);
    api.getSystemStats().then(setStats);
    api.getNowPlaying().then(setMedia);
    api.getVolume().then(setVolume);
    api.getMobileInfo().then(setMobileInfo);

    const unsubs = [
      api.on('mobile-qr-updated', (info) => setMobileInfo(info as MobileConnectionInfo)),
      api.on('store-updated', (data) => setStore({ ...data })),
      api.on('chat-updated', (chatHistory) =>
        setStore((prev) => (prev ? { ...prev, chatHistory } : prev))
      ),
      api.on('system-stats', (s) => setStats(s)),
      api.on('media-updated', (m) => setMedia(m)),
      api.on('clipboard-updated', (clipboardHistory) =>
        setStore((prev) => (prev ? { ...prev, clipboardHistory } : prev))
      ),
      api.on('mobile-clients', (count) =>
        setMobileInfo((prev) => (prev ? { ...prev, connectedClients: count } : prev))
      ),
      api.on('diagnostic-progress', (prog) => {
        setDiagnostic(prog);
        if (prog.percent < 100) {
          setMood('working');
        } else {
          setMood('happy');
          setTimeout(() => setMood('idle'), 3000);
        }
      }),
      api.on('island-notify', (note) => {
        showToast(note);
        if (note.type === 'diagnostic') {
          setExpanded(true);
          setActiveTab('pc');
        }
      }),
      api.on('island-toggle', () => {
        setExpanded((prev) => {
          const next = !prev;
          if (next) setTimeout(() => inputRef.current?.focus(), 140);
          return next;
        });
      }),
      api.on('island-voice', () => {
        startVoiceCapture();
      }),
      api.on('island-drop', () => {
        setExpanded(true);
        setActiveTab('mobile');
      }),
      api.on('island-timer', ({ seconds, label }) => {
        setTimerRemaining(seconds);
        setTimerLabel(label || 'Timer Shu');
        setTimerRunning(true);
        showToast({ title: `Timer iniciado: ${label || 'Timer Shu'}`, subtitle: `${Math.round(seconds / 60)} min` });
      }),
      api.on('active-window', (winInfo) => {
        if (winInfo?.isFullscreenApp) {
          setCompactHidden(true);
        } else {
          setCompactHidden(false);
        }
      }),
    ];

    return () => unsubs.forEach((u) => u());
  }, []);

  // Sync expanded state with Electron main process
  useEffect(() => {
    window.shuAPI?.expandIsland(expanded);
  }, [expanded]);

  // Clock ticker
  useEffect(() => {
    const id = setInterval(() => {
      setClock(new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }));
    }, 10000);
    return () => clearInterval(id);
  }, []);

  // Countdown timer ticker
  useEffect(() => {
    if (!timerRunning || timerRemaining <= 0) return;
    const id = setInterval(() => {
      setTimerRemaining((prev) => {
        if (prev <= 1) {
          setTimerRunning(false);
          setMood('happy');
          showToast({ title: 'Timer concluído! ⏰', subtitle: timerLabel || 'Tempo esgotado' }, 7000);
          speakText(`Seu timer ${timerLabel || ''} terminou!`);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [timerRunning, timerRemaining, timerLabel]);

  // Auto-scroll chat
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [store?.chatHistory?.length, activeTab]);

  // Close with Escape
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && expanded) setExpanded(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [expanded]);

  const speakText = (text: string) => {
    if (!store?.shu.ttsEnabled || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text.replace(/[*_`#]/g, ''));
      utter.lang = 'pt-BR';
      utter.rate = 1.08;
      utter.pitch = 1.06;
      utter.onstart = () => setMood('speaking');
      utter.onend = () => setMood('idle');
      window.speechSynthesis.speak(utter);
    } catch {}
  };

  const handleSendToShu = async (customText?: string) => {
    const msg = (customText ?? input).trim();
    if (!msg || sending || !window.shuAPI) return;
    if (!customText) setInput('');
    setSending(true);
    setMood('thinking');
    try {
      const reply = await window.shuAPI.askShu(msg);
      setMood(reply.mood || 'happy');
      if (store?.shu.ttsEnabled) speakText(reply.text);
      else setTimeout(() => setMood('idle'), 2600);
    } catch {
      setMood('curious');
    } finally {
      setSending(false);
    }
  };

  const startVoiceCapture = () => {
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      showToast({ title: 'Voz indisponível', subtitle: 'Use a entrada de texto ou Alt+Space.' });
      return;
    }
    if (listening) {
      speechRef.current?.stop();
      setListening(false);
      setMood('idle');
      return;
    }
    try {
      const rec = new SpeechRecognition();
      rec.lang = 'pt-BR';
      rec.interimResults = true;
      rec.maxAlternatives = 1;
      speechRef.current = rec;
      setListening(true);
      setLiveTranscript('Fale com a Shu...');
      setMood('listening');

      let finalSpeech = '';
      rec.onresult = (event: any) => {
        let interim = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const t = event.results[i][0].transcript;
          if (event.results[i].isFinal) finalSpeech += t;
          else interim += t;
        }
        setLiveTranscript(finalSpeech || interim || 'Ouvindo...');
      };

      rec.onerror = () => {
        setListening(false);
        setMood('idle');
        setLiveTranscript('');
      };

      rec.onend = () => {
        setListening(false);
        const clean = finalSpeech.trim();
        setLiveTranscript('');
        if (clean) {
          handleSendToShu(clean);
        } else {
          setMood('idle');
        }
      };

      rec.start();
    } catch {
      setListening(false);
      setMood('idle');
    }
  };

  const handleUpdateSection = async (sec: string, patch: unknown) => {
    await window.shuAPI?.updateSection(sec, patch);
  };

  const handleDropFiles = async (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const files = Array.from(e.dataTransfer.files || []);
    if (!files.length || !window.shuAPI) return;
    let sent = 0;
    for (const f of files) {
      const filePath = window.shuAPI.getPathForFile(f);
      if (filePath) {
        const res = await window.shuAPI.sendFileToPhone(filePath);
        if (res.ok) sent++;
      }
    }
    if (sent > 0) {
      setMood('happy');
      showToast({
        title: sent === 1 ? 'Enviado para o celular!' : `${sent} arquivos enviados ao celular!`,
        subtitle: files[0].name,
      });
      setTimeout(() => setMood('idle'), 2500);
    }
  };

  const handleMouseMoveOnIsland = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!store?.shu.eyeTrackingEnabled) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
    setLook({ x: nx, y: ny });
  };

  const shu = store?.shu;
  const accent = shu?.accentColor || '#38BDF8';
  const greeting = (() => {
    const h = new Date().getHours();
    if (h < 12) return 'Bom dia';
    if (h < 18) return 'Boa tarde';
    return 'Boa noite';
  })();

  const isCollapsedPill = !expanded;
  const isSleekHidden = isCollapsedPill && compactHidden && !hoveringTop && !listening && !toast && !dragOver;

  const pillWidth = dragOver
    ? 350
    : listening
    ? 400
    : toast
    ? 360
    : media.hasMedia && media.isPlaying
    ? 315
    : timerRemaining > 0
    ? 250
    : shu?.islandSize === 'small'
    ? 172
    : shu?.islandSize === 'large'
    ? 228
    : 196;

  const navItems: Array<{ id: IslandTab; label: string; icon: any; badge?: string | number }> = [
    { id: 'home', label: 'Início', icon: Home },
    { id: 'chat', label: 'Conversa', icon: MessageSquare },
    { id: 'memory', label: 'Memória', icon: Brain, badge: store?.memories.length },
    {
      id: 'notion',
      label: 'Notion & Agenda',
      icon: CalendarDays,
      badge: store?.tasks.filter((t) => !t.done).length || undefined,
    },
    { id: 'timers', label: 'Hábitos & Timer', icon: Timer },
    {
      id: 'mobile',
      label: 'Celular & Arquivos',
      icon: Smartphone,
      badge: (mobileInfo?.connectedClients || 0) > 0 ? '●' : undefined,
    },
    { id: 'clipboard', label: 'Copiados', icon: ClipboardList },
    { id: 'routines', label: 'Rotinas', icon: Zap },
    { id: 'pc', label: 'Meu PC', icon: Monitor },
  ];

  const timerFormatted = `${String(Math.floor(timerRemaining / 60)).padStart(2, '0')}:${String(
    timerRemaining % 60
  ).padStart(2, '0')}`;

  const targetWidth = expanded ? 820 : isSleekHidden ? 104 : pillWidth;
  const targetHeight = expanded ? 470 : isSleekHidden ? 6 : dragOver ? 54 : 38;
  const targetRadius = expanded ? 28 : isSleekHidden ? 4 : 20;

  // Keep native Win32 window shape synced immediately on target changes and via ResizeObserver
  useEffect(() => {
    syncWindowShape(targetWidth, targetHeight, targetRadius);
  }, [targetWidth, targetHeight, targetRadius]);

  useEffect(() => {
    const el = islandRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const cr = entry.borderBoxSize?.[0];
        const w = cr ? cr.inlineSize : entry.contentRect.width;
        const h = cr ? cr.blockSize : entry.contentRect.height;
        syncWindowShape(w, h, expanded ? 28 : isSleekHidden ? 4 : 20);
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [expanded, isSleekHidden]);

  return (
    <div
      className="w-full h-full flex flex-col items-center justify-start pointer-events-none"
      style={
        {
          '--shu-glow-soft': `${accent}44`,
          '--shu-glow-strong': `${accent}99`,
          '--shu-glow-shadow': `${accent}55`,
        } as React.CSSProperties
      }
    >
      {/* Main Dynamic Island Morphing Surface — flush at y=0, Win32 SetWindowRgn clipped */}
      <motion.div
        ref={islandRef}
        layout
        onMouseEnter={() => {
          window.shuAPI?.setIgnoreMouseEvents(false);
          setHoveringTop(true);
        }}
        onMouseLeave={() => {
          setHoveringTop(false);
          setLook({ x: 0, y: 0 });
        }}
        onMouseMove={handleMouseMoveOnIsland}
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={handleDropFiles}
        onUpdate={(latest) => {
          const w = typeof latest.width === 'number' ? latest.width : targetWidth;
          const h = typeof latest.height === 'number' ? latest.height : targetHeight;
          const r = typeof latest.borderBottomLeftRadius === 'number' ? latest.borderBottomLeftRadius : targetRadius;
          syncWindowShape(w, h, r);
        }}
        animate={{
          width: targetWidth,
          height: targetHeight,
          borderBottomLeftRadius: targetRadius,
          borderBottomRightRadius: targetRadius,
          borderTopLeftRadius: 0,
          borderTopRightRadius: 0,
        }}
        transition={{
          type: 'spring',
          stiffness: 350,
          damping: 30,
          mass: 0.85,
        }}
        className={`pointer-events-auto relative overflow-hidden border-x border-b transition-colors ${
          shu?.oledPureBlack !== false ? 'bg-[#000000]' : 'bg-[#090C14]'
        } ${
          listening || dragOver
            ? 'border-cyan-400/70 island-listening-glow'
            : 'border-white/[0.11]'
        }`}
      >
        {/* Subtle top ambient OLED mood glow inside notch */}
        <div
          className="pointer-events-none absolute top-0 left-1/2 -translate-x-1/2 w-2/3 h-12 blur-2xl opacity-20"
          style={{ background: accent }}
        />

        {/* ==================== COMPACT PILL CONTENT ==================== */}
        {!expanded && !isSleekHidden && (
          <div
            onClick={() => {
              setExpanded(true);
              setTimeout(() => inputRef.current?.focus(), 160);
            }}
            className="w-full h-full px-3 flex items-center justify-between gap-2 cursor-pointer"
          >
            {dragOver ? (
              <div className="w-full flex items-center justify-center gap-2 text-cyan-300 text-xs font-semibold">
                <Upload className="w-4 h-4 animate-bounce" />
                Solte o arquivo para enviar ao celular
              </div>
            ) : listening ? (
              <div className="w-full flex items-center justify-between gap-2.5">
                <div className="flex items-center gap-2 min-w-0">
                  <ShuAvatar
                    size={26}
                    mood="listening"
                    bodyColor={shu?.bodyColor}
                    accentColor={accent}
                    eyeColor={shu?.eyeColor}
                    visorStyle={shu?.visorStyle}
                    accessory={shu?.accessory}
                  />
                  <span className="w-2 h-2 rounded-full bg-rose-500 animate-pulse shrink-0" />
                  <span className="text-xs text-white/90 truncate">{liveTranscript || 'Fale...'}</span>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <div className="flex items-end gap-[2px] h-3.5 mr-1">
                    <span className="w-[2.5px] h-full bg-rose-400 rounded-full eq-bar-1" />
                    <span className="w-[2.5px] h-full bg-rose-400 rounded-full eq-bar-2" />
                    <span className="w-[2.5px] h-full bg-rose-400 rounded-full eq-bar-3" />
                    <span className="w-[2.5px] h-full bg-rose-400 rounded-full eq-bar-4" />
                  </div>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      startVoiceCapture();
                    }}
                    className="p-1 rounded-full hover:bg-white/15 text-white/70"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              </div>
            ) : toast ? (
              <div
                onClick={(e) => {
                  if (toast.filePath) {
                    e.stopPropagation();
                    window.shuAPI?.openPath(toast.filePath);
                    setToast(null);
                  }
                }}
                className="w-full flex items-center justify-between gap-2"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <ShuAvatar
                    size={24}
                    mood="happy"
                    bodyColor={shu?.bodyColor}
                    accentColor={accent}
                    eyeColor={shu?.eyeColor}
                    accessory={shu?.accessory}
                  />
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold text-white truncate">{toast.title}</p>
                    {toast.subtitle && (
                      <p className="text-[9.5px] text-cyan-300/90 truncate">{toast.subtitle}</p>
                    )}
                  </div>
                </div>
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              </div>
            ) : (
              <>
                <div className="flex items-center gap-2 min-w-0">
                  <ShuAvatar
                    size={26}
                    mood={mood}
                    bodyColor={shu?.bodyColor}
                    accentColor={accent}
                    eyeColor={shu?.eyeColor}
                    visorStyle={shu?.visorStyle}
                    accessory={shu?.accessory}
                    blinkEnabled={shu?.blinkEnabled}
                    animationsEnabled={shu?.animationsEnabled}
                    lookX={look.x}
                    lookY={look.y}
                  />
                  <span
                    className="w-1.5 h-1.5 rounded-full shrink-0"
                    style={{ backgroundColor: mood === 'idle' ? '#34D399' : accent }}
                  />
                  {media.hasMedia && media.isPlaying ? (
                    <span className="text-[11px] font-medium text-white/90 truncate max-w-[165px]">
                      {media.title}
                      {media.artist ? <span className="text-white/45"> • {media.artist}</span> : null}
                    </span>
                  ) : timerRemaining > 0 ? (
                    <span className="font-mono-num text-[11px] font-semibold text-cyan-300 flex items-center gap-1">
                      <Clock className="w-3 h-3" /> {timerFormatted}
                    </span>
                  ) : (
                    <span className="text-[11.5px] font-semibold text-white/85 tracking-tight">
                      {shu?.name || 'Shu'}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {media.hasMedia && media.isPlaying ? (
                    <div className="flex items-end gap-[2px] h-3">
                      <span className="w-[2px] h-full rounded-full eq-bar-1" style={{ background: accent }} />
                      <span className="w-[2px] h-full rounded-full eq-bar-2" style={{ background: accent }} />
                      <span className="w-[2px] h-full rounded-full eq-bar-3" style={{ background: accent }} />
                      <span className="w-[2px] h-full rounded-full eq-bar-4" style={{ background: accent }} />
                    </div>
                  ) : (
                    <span className="font-mono-num text-[11px] text-white/65 font-medium">{clock}</span>
                  )}
                </div>
              </>
            )}
          </div>
        )}

        {/* ==================== EXPANDED HUB CONTENT ==================== */}
        <AnimatePresence>
          {expanded && store && (
            <motion.div
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.2 }}
              className="w-full h-full flex pt-2"
            >
              {/* Left Navigation Sidebar */}
              <div className="w-[172px] shrink-0 border-r border-white/[0.07] px-2.5 py-2 flex flex-col">
                {/* Shu Identity Header */}
                <div className="flex items-center gap-2.5 px-1.5 pb-2.5 mb-2 border-b border-white/[0.07]">
                  <ShuAvatar
                    size={36}
                    mood={mood}
                    bodyColor={shu?.bodyColor}
                    accentColor={accent}
                    eyeColor={shu?.eyeColor}
                    visorStyle={shu?.visorStyle}
                    accessory={shu?.accessory}
                    blinkEnabled={shu?.blinkEnabled}
                    animationsEnabled={shu?.animationsEnabled}
                    lookX={look.x}
                    lookY={look.y}
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-bold text-white truncate">{shu?.name || 'Shu'}</span>
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                    </div>
                    <p className="text-[10px] text-white/45">
                      Nível {store.profile.level} • {store.profile.xp} XP
                    </p>
                  </div>
                </div>

                {/* Nav List */}
                <div className="flex-1 overflow-y-auto space-y-0.5 pr-0.5">
                  {navItems.map((item) => {
                    const Icon = item.icon;
                    const active = activeTab === item.id;
                    return (
                      <button
                        key={item.id}
                        onClick={() => setActiveTab(item.id)}
                        className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-xl text-[11.5px] font-medium transition-all cursor-pointer ${
                          active
                            ? 'bg-white/[0.11] text-white shadow-sm'
                            : 'text-white/55 hover:text-white/90 hover:bg-white/[0.04]'
                        }`}
                      >
                        <span className="flex items-center gap-2 truncate">
                          <Icon
                            className="w-3.5 h-3.5 shrink-0"
                            style={{ color: active ? accent : undefined }}
                          />
                          <span className="truncate">{item.label}</span>
                        </span>
                        {item.badge !== undefined && (
                          <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-white/10 text-white/75 font-mono-num">
                            {item.badge}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>

                {/* Settings & Collapse */}
                <div className="pt-2 mt-1 border-t border-white/[0.07] space-y-1">
                  <button
                    onClick={() => {
                      window.shuAPI?.openChat();
                      setExpanded(false);
                    }}
                    className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-xl text-[11.5px] font-medium text-white/65 hover:text-white hover:bg-white/[0.06] transition-colors cursor-pointer"
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    {t('chat.title')}
                  </button>
                  <button
                    onClick={() => {
                      window.shuAPI?.openStudio('home');
                      setExpanded(false);
                    }}
                    className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-xl text-[11.5px] font-medium text-white/65 hover:text-white hover:bg-white/[0.06] transition-colors cursor-pointer"
                  >
                    <Settings className="w-3.5 h-3.5" />
                    Configurações
                  </button>
                </div>
              </div>

              {/* Right Main Panel */}
              <div className="flex-1 flex flex-col p-3.5 min-w-0 relative">
                {/* Collapse pill button top-right */}
                <button
                  onClick={() => setExpanded(false)}
                  className="absolute top-2.5 right-3 p-1 rounded-lg bg-white/5 hover:bg-white/15 text-white/50 hover:text-white transition-colors cursor-pointer z-10"
                  title="Recolher Dynamic Island (Esc)"
                >
                  <X className="w-3.5 h-3.5" />
                </button>

                {/* TAB: INÍCIO */}
                {activeTab === 'home' && (
                  <div className="flex flex-col h-full gap-3">
                    <div className="pr-7">
                      <h2 className="text-lg font-bold tracking-tight text-white">
                        {greeting}, {store.profile.userName}!
                      </h2>
                      <p className="text-[11px] text-white/45">
                        Escreva, aperte Alt+V para falar com a Shu, ou arraste arquivos aqui.
                      </p>
                    </div>

                    {/* Quick Command Bar */}
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        handleSendToShu();
                      }}
                      className="flex items-center gap-2 bg-white/[0.06] border border-white/12 focus-within:border-cyan-400/50 rounded-2xl px-3 py-1.5 transition-colors"
                    >
                      <input
                        ref={inputRef}
                        value={input}
                        onChange={(e) => setInput(e.target.value)}
                        placeholder='Pergunte ou peça: "Abre o Notion", "Timer de 25 min", "Verifica meu PC"...'
                        className="flex-1 bg-transparent text-xs text-white placeholder:text-white/35 focus:outline-none py-1"
                      />
                      <button
                        type="button"
                        onClick={startVoiceCapture}
                        className={`p-1.5 rounded-xl transition-all cursor-pointer ${
                          listening
                            ? 'bg-rose-500 text-white animate-pulse'
                            : 'bg-white/8 hover:bg-white/15 text-white/75'
                        }`}
                        title="Falar com a Shu (Alt+V)"
                      >
                        {listening ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                      </button>
                      <button
                        type="submit"
                        disabled={sending || !input.trim()}
                        className="p-1.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-35 text-black transition-colors cursor-pointer"
                      >
                        <Send className="w-3.5 h-3.5" />
                      </button>
                    </form>

                    {/* 2-Column Home Dashboard (Chat Preview + Media/Schedule) */}
                    <div className="grid grid-cols-[1.15fr_0.85fr] gap-3 flex-1 min-h-0">
                      {/* Mini Conversation Card */}
                      <div className="rounded-2xl bg-white/[0.035] border border-white/8 p-3 flex flex-col min-h-0">
                        <div className="flex items-center justify-between mb-2">
                          <span className="text-[11px] font-semibold text-white/70">Últimas com a Shu</span>
                          <button
                            onClick={() => setActiveTab('chat')}
                            className="text-[10px] text-cyan-400 hover:underline cursor-pointer"
                          >
                            Ver tudo
                          </button>
                        </div>
                        <div className="flex-1 overflow-y-auto space-y-2 pr-1">
                          {store.chatHistory.slice(-4).map((m) => (
                            <div
                              key={m.id}
                              className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
                            >
                              <div
                                className={`max-w-[90%] rounded-xl px-2.5 py-1.5 text-[11.5px] leading-relaxed ${
                                  m.role === 'user'
                                    ? 'bg-cyan-500/20 border border-cyan-400/25 text-cyan-50'
                                    : 'bg-white/[0.06] border border-white/8 text-white/85'
                                }`}
                              >
                                {m.text}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>

                      {/* Right Stack: Media Player + Next Schedule */}
                      <div className="flex flex-col gap-2.5 min-h-0">
                        {/* Windows SMTC Media Card */}
                        <div className="rounded-2xl bg-gradient-to-br from-white/[0.07] to-white/[0.02] border border-white/10 p-3 flex flex-col gap-2.5">
                          <div className="flex items-center gap-2.5">
                            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-emerald-500/30 to-cyan-500/30 border border-white/10 flex items-center justify-center shrink-0">
                              <Music2 className="w-5 h-5 text-emerald-300" />
                            </div>
                            <div className="min-w-0 flex-1">
                              <p className="text-xs font-semibold text-white truncate">{media.title}</p>
                              <p className="text-[10.5px] text-white/50 truncate">{media.artist}</p>
                            </div>
                          </div>

                          <div className="flex items-center justify-center gap-3">
                            <button
                              onClick={() => window.shuAPI?.mediaKey('prev')}
                              className="p-1.5 rounded-full hover:bg-white/12 text-white/75 cursor-pointer"
                            >
                              <SkipBack className="w-4 h-4" />
                            </button>
                            <button
                              onClick={() => window.shuAPI?.mediaKey('playpause')}
                              className="w-8 h-8 rounded-full bg-white text-black flex items-center justify-center hover:scale-105 transition-transform cursor-pointer"
                            >
                              {media.isPlaying ? (
                                <Pause className="w-4 h-4 fill-current" />
                              ) : (
                                <Play className="w-4 h-4 fill-current ml-0.5" />
                              )}
                            </button>
                            <button
                              onClick={() => window.shuAPI?.mediaKey('next')}
                              className="p-1.5 rounded-full hover:bg-white/12 text-white/75 cursor-pointer"
                            >
                              <SkipForward className="w-4 h-4" />
                            </button>
                          </div>

                          {/* System Volume Slider */}
                          <div className="flex items-center gap-2">
                            <Volume2 className="w-3.5 h-3.5 text-white/50 shrink-0" />
                            <input
                              type="range"
                              min={0}
                              max={100}
                              value={volume}
                              onChange={(e) => {
                                const v = Number(e.target.value);
                                setVolume(v);
                                window.shuAPI?.setVolume(v);
                              }}
                              className="w-full accent-emerald-400 h-1 cursor-pointer"
                            />
                            <span className="font-mono-num text-[10px] text-white/55 w-7 text-right">
                              {volume}%
                            </span>
                          </div>
                        </div>

                        {/* Next Schedule & Tasks Mini Card */}
                        <div
                          onClick={() => setActiveTab('notion')}
                          className="flex-1 rounded-2xl bg-white/[0.035] hover:bg-white/[0.06] border border-white/8 p-3 cursor-pointer transition-colors overflow-hidden"
                        >
                          <div className="flex items-center justify-between mb-1.5">
                            <span className="text-[11px] font-semibold text-white/70">Próximo no Cronograma</span>
                            <span className="text-[10px] text-white/40">{store.tasks.filter((t) => !t.done).length} tarefas</span>
                          </div>
                          {store.schedule.filter((s) => !s.done).slice(0, 2).map((s) => (
                            <div key={s.id} className="flex items-center gap-2 py-1">
                              <span
                                className="w-1.5 h-1.5 rounded-full shrink-0"
                                style={{ backgroundColor: s.color }}
                              />
                              <span className="font-mono-num text-[10.5px] text-white/60">{s.time}</span>
                              <span className="text-[11px] text-white/90 truncate">{s.title}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* TAB: CONVERSA */}
                {activeTab === 'chat' && (
                  <div className="flex flex-col h-full gap-2.5">
                    <div className="flex items-center justify-between pr-8">
                      <span className="text-sm font-bold text-white">Conversa com a {shu?.name || 'Shu'}</span>
                      <button
                        onClick={() => handleUpdateSection('chatHistory', [])}
                        className="text-[11px] text-white/45 hover:text-white/80 cursor-pointer"
                      >
                        Limpar
                      </button>
                    </div>
                    <div className="flex-1 overflow-y-auto space-y-2.5 pr-1">
                      {store.chatHistory.map((m) => (
                        <div
                          key={m.id}
                          className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}
                        >
                          <div
                            className={`max-w-[85%] rounded-2xl px-3.5 py-2 text-xs leading-relaxed ${
                              m.role === 'user'
                                ? 'bg-cyan-500/20 border border-cyan-400/30 text-white'
                                : 'bg-white/[0.06] border border-white/10 text-white/90'
                            }`}
                          >
                            {m.text}
                          </div>
                          {m.provider && (
                            <span className="text-[9.5px] text-white/35 mt-0.5 px-1">
                              {m.provider}
                              {m.latencyMs ? ` • ${m.latencyMs}ms` : ''}
                            </span>
                          )}
                        </div>
                      ))}
                      {sending && (
                        <div className="text-xs text-cyan-300/80 animate-pulse px-2">Shu está pensando...</div>
                      )}
                      <div ref={chatEndRef} />
                    </div>
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        handleSendToShu();
                      }}
                      className="flex gap-2"
                    >
                      <input
                        value={input}
                        onChange={(e) => setInput(e.target.value)}
                        placeholder="Escreva para a Shu..."
                        className="flex-1 bg-white/[0.06] border border-white/12 rounded-xl px-3 py-2 text-xs text-white placeholder:text-white/35 focus:outline-none focus:border-cyan-400/50"
                      />
                      <button
                        type="button"
                        onClick={startVoiceCapture}
                        className={`px-2.5 rounded-xl border cursor-pointer ${
                          listening
                            ? 'bg-rose-500/30 border-rose-400 text-rose-200'
                            : 'bg-white/6 border-white/10 text-white/75'
                        }`}
                      >
                        <Mic className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="submit"
                        className="px-3.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-black text-xs font-semibold cursor-pointer"
                      >
                        Enviar
                      </button>
                    </form>
                  </div>
                )}

                {/* TAB: MEMÓRIA */}
                {activeTab === 'memory' && (
                  <MemoryGraph
                    memories={store.memories}
                    userName={store.profile.userName}
                    accentColor={accent}
                    onAddMemory={(text, category) => {
                      const updated = [
                        ...store.memories,
                        { id: `m_${Date.now()}`, text, category, createdAt: new Date().toISOString() },
                      ];
                      handleUpdateSection('memories', updated);
                    }}
                    onDeleteMemory={(id) => {
                      handleUpdateSection(
                        'memories',
                        store.memories.filter((m) => m.id !== id)
                      );
                    }}
                  />
                )}

                {/* TAB: NOTION & CRONOGRAMA */}
                {activeTab === 'notion' && (
                  <NotionSchedulePanel
                    store={store}
                    onUpdateSection={handleUpdateSection}
                    onOpenStudio={(sec) => {
                      window.shuAPI?.openStudio(sec);
                      setExpanded(false);
                    }}
                  />
                )}

                {/* TAB: HÁBITOS & TIMERS */}
                {activeTab === 'timers' && (
                  <HabitsTimersPanel
                    store={store}
                    timerRemaining={timerRemaining}
                    timerLabel={timerLabel}
                    timerRunning={timerRunning}
                    onStartTimer={(sec, label) => {
                      setTimerRemaining(sec);
                      setTimerLabel(label);
                      setTimerRunning(true);
                    }}
                    onToggleTimer={() => setTimerRunning((r) => !r)}
                    onResetTimer={() => {
                      setTimerRunning(false);
                      setTimerRemaining(0);
                      setTimerLabel('');
                    }}
                    onUpdateSection={handleUpdateSection}
                  />
                )}

                {/* TAB: CELULAR & ARQUIVOS */}
                {activeTab === 'mobile' && (
                  <FilesMobilePanel
                    store={store}
                    mobileInfo={mobileInfo}
                    onOpenStudio={(sec) => {
                      window.shuAPI?.openStudio(sec);
                      setExpanded(false);
                    }}
                  />
                )}

                {/* TAB: COPIADOS */}
                {activeTab === 'clipboard' && (
                  <ClipboardPanel
                    store={store}
                    onAskShu={(prompt) => {
                      setActiveTab('chat');
                      handleSendToShu(prompt);
                    }}
                  />
                )}

                {/* TAB: ROTINAS */}
                {activeTab === 'routines' && <RoutinesPanel store={store} />}

                {/* TAB: MEU PC */}
                {activeTab === 'pc' && (
                  <MyPcPanel
                    stats={stats}
                    diagnostic={diagnostic}
                    onStartDiagnostic={() => window.shuAPI?.runDiagnostic()}
                  />
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>
    </div>
  );
};
