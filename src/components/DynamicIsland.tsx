import React, { useEffect, useRef, useState } from 'react';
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
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Volume2,
  Upload,
  X,
  Music2,
  CheckCircle2,
  Camera,
  ChevronUp,
  ChevronLeft,
  LayoutGrid,
  ArrowUp,
} from 'lucide-react';
import {
  DiagnosticProgress,
  MediaInfo,
  MobileConnectionInfo,
  ShuMood,
  StoreData,
  SystemStats,
} from '../types';
import { MemoryGraph } from './MemoryGraph';
import {
  ClipboardPanel,
  FilesMobilePanel,
  HabitsTimersPanel,
  MyPcPanel,
  NotionSchedulePanel,
  RoutinesPanel,
} from './IslandPanels';
import '../styles/island.css';
import { startMic, stopMic, playSamples, saySystem, micLevel } from '../voice/mic';
import { ReactionFace, type ReactionFaceHandle } from '../reactions/ReactionFace';
import { createReactionQueue } from '../reactions/queue';
import { reactionForVoice, reactionForMood, reactionForStats, reactionForTool } from '../reactions/events';

/** Views of the expanded notch. "home", "music" and "grid" are the site's own views. */
type IslandTab =
  | 'home'
  | 'music'
  | 'grid'
  | 'memory'
  | 'notion'
  | 'timers'
  | 'mobile'
  | 'clipboard'
  | 'routines'
  | 'pc';

/** A panel that throws shows a short message instead of taking the whole island down. */
class PanelBoundary extends React.Component<{ children: React.ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(err: unknown) {
    console.error('[island panel]', err);
  }
  render() {
    return this.state.failed ? <p className="home-reply">Este painel não carregou. Volte e abra de novo.</p> : this.props.children;
  }
}

/** 15 bars driven by the real microphone level (only rendered while the mic is open). */
function LiveWave() {
  const box = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    let raf = 0;
    let level = 0;
    const N = 15;
    const tick = (t: number) => {
      level += (micLevel.value - level) * 0.35;
      const bars = box.current?.children;
      if (bars) {
        for (let i = 0; i < N; i++) {
          const center = 1 - (Math.abs(i - (N - 1) / 2) / ((N - 1) / 2)) * 0.6;
          const jitter = 0.7 + 0.3 * Math.sin(t / 70 + i * 1.7);
          const v = Math.max(0.12, Math.min(1, level * 9 * center * jitter));
          (bars[i] as HTMLElement).style.transform = `scaleY(${v.toFixed(3)})`;
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);
  return (
    <span className="live-wave" ref={box} aria-hidden>
      {Array.from({ length: 15 }, (_, i) => <i key={i} />)}
    </span>
  );
}

/** "Dom 29 Nov 18:07", as in the site's notch toolbar. */
function notchClock(d = new Date()) {
  const day = d.toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '');
  const month = d.toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '');
  const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
  return `${cap(day)} ${d.getDate()} ${cap(month)} ${d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`;
}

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
  const [clock, setClock] = useState(() => notchClock());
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
  /** The answer to what was just asked from the notch; cleared when the notch closes. */
  const [homeReply, setHomeReply] = useState<{ text: string } | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [compactHidden, setCompactHidden] = useState(false);
  const [hoveringTop, setHoveringTop] = useState(false);
  /** Normal mode: main says when the mouse is near the notch (always true in overlay mode). */
  const [revealed, setRevealed] = useState(true);
  /** The microphone is open (dictation, command or wake word): shown as a red dot, always. */
  const [micOpen, setMicOpen] = useState(false);
  const faceRef = useRef<ReactionFaceHandle>(null);
  /** Latest reaction asked for while the face was hidden; replayed when it shows again. */
  const reactionQueue = useRef(createReactionQueue());
  const faceVisibleRef = useRef(false);
  const lastBattery = useRef<{ battery?: number; charging?: boolean } | null>(null);
  const lastInteraction = useRef(Date.now());
  const clickTimer = useRef<number | null>(null);
  const [look, setLook] = useState({ x: 0, y: 0 });

  // Active Countdown Timer
  const [timerRemaining, setTimerRemaining] = useState(0);
  const [timerLabel, setTimerLabel] = useState('');
  const [timerRunning, setTimerRunning] = useState(false);

  const chatEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const toastTimerRef = useRef<number | null>(null);
  const islandRef = useRef<HTMLDivElement>(null);
  const lastShapeRef = useRef<string>('');

  /** Clips the native window to the notch, including the 18px concave ears on both sides. */
  const syncWindowShape = (w: number, h: number, r: number, ears = 0) => {
    const winW = window.innerWidth || 920;
    const width = Math.max(20, Math.ceil(w));
    const height = Math.max(6, Math.ceil(h));
    const x = Math.max(0, Math.floor((winW - width) / 2));
    const key = `${x}:${width}:${height}:${r}:${ears}`;
    if (key === lastShapeRef.current) return;
    lastShapeRef.current = key;
    window.shuAPI?.setIslandShape({ x, y: 0, width, height, radius: r, ears });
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
      api.on('system-stats', (s) => {
        setStats(s);
        const now = s?.battery ? { battery: s.battery.percent, charging: s.battery.charging } : null;
        const r = reactionForStats(now, lastBattery.current);
        if (now) lastBattery.current = now;
        if (r) react(r);
      }),
      api.on('island-react', (name) => react(String(name))),
      api.on('island-look', ({ x, y }) => faceRef.current?.look(x, y)),
      api.on('chat-stream', (ev) => {
        if (ev.kind === 'start') react('Pensando');
        else if (ev.kind === 'tool' && ev.tool) react(reactionForTool(ev.tool.name, !!ev.tool.result?.ok));
        else if (ev.kind === 'done' && !ev.message?.tools?.length) react(reactionForMood(ev.message?.mood) || 'Feliz');
        else if (ev.kind === 'error') react('Erro');
      }),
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
      api.on('island-reveal', (value) => setRevealed(!!value)),
      api.on('voice-mic', ({ on }) => {
        setMicOpen(!!on);
        if (on) {
          startMic((chunk) => window.shuAPI?.sendPcm(chunk))
            // only now is it worth speaking: switch "Um instante…" to the real label
            .then(() => setLiveTranscript((t) => (t === 'Um instante…' ? 'Ouvindo…' : t === 'Um instante… (ditado)' ? 'Ditando… solte o Ctrl direito para colar' : t)))
            .catch((err) => window.shuAPI?.voiceMicError(String(err?.name || err)));
        } else {
          stopMic();
        }
      }),
      api.on('voice-state', (ev) => {
        const vr = reactionForVoice(ev);
        if (vr && vr !== 'Ouvindo' && vr !== 'Ditando') react(vr);
        const LABEL: Record<string, string> = {
          listening: 'Um instante…',
          dictating: 'Um instante… (ditado)',
          transcribing: 'Transcrevendo…',
        };
        if (ev.state === 'woke') {
          setMood('surprised');
          return;
        }
        if (ev.state in LABEL) {
          setListening(true);
          setLiveTranscript(LABEL[ev.state]);
          setMood('listening');
          return;
        }
        if (ev.state === 'thinking') {
          setListening(true);
          setLiveTranscript(ev.text ? `“${ev.text}”` : 'Pensando…');
          setMood('thinking');
          return;
        }
        setListening(false);
        setLiveTranscript('');
        if (ev.error) {
          const ERR: Record<string, [string, string?]> = {
            'no-model': ['Baixe a voz da Shu', 'ShuStudio → Voz e ditado'],
            'no-consent': ['O microfone está desligado', 'Ligue em ShuStudio → Privacidade'],
            mic: ['Não consegui usar o microfone', 'Verifique a permissão do microfone no Windows'],
            empty: ['Não ouvi nada'],
            paste: ['Ditado copiado', 'Cole com Ctrl+V'],
          };
          const [title, subtitle] = ERR[ev.error] || ['A voz falhou', ev.error];
          setMood('curious');
          showToast({ title, subtitle });
          setTimeout(() => setMood('idle'), 2400);
          return;
        }
        if (ev.reply) {
          setHomeReply({ text: ev.reply });
          setMood(ev.mood || 'happy');
          showToast({ title: ev.reply.length > 60 ? `${ev.reply.slice(0, 58)}…` : ev.reply });
          setTimeout(() => setMood('idle'), 3200);
        } else if (ev.text) {
          showToast({ title: 'Ditado colado', subtitle: ev.text.length > 40 ? `${ev.text.slice(0, 38)}…` : ev.text });
          setMood('happy');
          setTimeout(() => setMood('idle'), 1800);
        } else {
          setMood('idle');
        }
      }),
      api.on('voice-play', ({ samples, sampleRate }) => {
        setMood('speaking');
        playSamples(samples, sampleRate).finally(() => setMood('idle'));
      }),
      api.on('voice-say', ({ text, lang }) => {
        setMood('speaking');
        saySystem(text, lang).finally(() => setMood('idle'));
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
    if (!expanded) setHomeReply(null);
  }, [expanded]);

  // Clock ticker
  useEffect(() => {
    const id = setInterval(() => {
      setClock(notchClock());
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
          react('Timer acabou');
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

  /** Spoken reply: main uses the local Piper voice, or the system voice as a fallback. */
  const speakText = (text: string) => {
    if (store?.shu.ttsEnabled === false) return;
    window.shuAPI?.voiceSpeak(text);
  };

  const handleSendToShu = async (customText?: string) => {
    const msg = (customText ?? input).trim();
    if (!msg || sending || !window.shuAPI) return;
    if (!customText) setInput('');
    setSending(true);
    setMood('thinking');
    try {
      const reply = await window.shuAPI.askShu(msg);
      setHomeReply({ text: reply.text });
      setMood(reply.mood || 'happy');
      react(reactionForMood(reply.mood) || 'Feliz');
      if (store?.shu.ttsEnabled !== false) speakText(reply.text);
      setTimeout(() => setMood('idle'), 2600);
    } catch {
      setMood('curious');
    } finally {
      setSending(false);
    }
  };

  /** Voice command with the local Whisper pipeline (same as double-tapping Right Ctrl). */
  const startVoiceCapture = () => {
    window.shuAPI?.voiceCommand();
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
      react('Arquivo recebido');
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
    faceRef.current?.look(nx, ny);
    lastInteraction.current = Date.now();
  };

  const shu = store?.shu;
  const greeting = (() => {
    const h = new Date().getHours();
    if (h < 12) return 'Bom dia';
    if (h < 18) return 'Boa tarde';
    return 'Boa noite';
  })();

  const isCollapsedPill = !expanded;
  const revealMode = shu?.islandMode === 'reveal';
  const busy = listening || !!toast || dragOver;
  // Normal mode: fully hidden until the mouse comes near the notch (toasts and voice still show)
  const isRevealHidden = isCollapsedPill && revealMode && !revealed && !busy;
  const isSleekHidden = isRevealHidden || (isCollapsedPill && compactHidden && !hoveringTop && !busy);
  const playing = media.hasMedia && media.isPlaying;
  const timerFormatted = `${String(Math.floor(timerRemaining / 60)).padStart(2, '0')}:${String(timerRemaining % 60).padStart(2, '0')}`;
  const recentReply = homeReply;

  // Compact content, in the site's priority order
  const compact: 'drop' | 'listening' | 'toast' | 'timer' | 'music' | 'idle' = dragOver
    ? 'drop'
    : listening
    ? 'listening'
    : toast
    ? 'toast'
    : timerRemaining > 0
    ? 'timer'
    : playing
    ? 'music'
    : 'idle';

  // Sizes copied from the site's .shu-notch[data-state] rules
  const idleSize = shu?.islandSize === 'small' ? [184, 46] : shu?.islandSize === 'large' ? [244, 60] : [214, 54];
  const COMPACT: Record<typeof compact, [number, number]> = {
    drop: [382, 54],
    listening: [396, 54],
    toast: [382, 54],
    timer: [282, 54],
    music: [352, 54],
    idle: [hoveringTop ? idleSize[0] + 18 : idleSize[0], hoveringTop ? idleSize[1] + 4 : idleSize[1]],
  };
  const EXPANDED: Record<IslandTab, [number, number]> = {
    home: [530, 236],
    music: [530, 220],
    grid: [550, 268],
    memory: [680, 430],
    notion: [680, 430],
    timers: [640, 400],
    mobile: [640, 400],
    clipboard: [600, 380],
    routines: [600, 380],
    pc: [640, 400],
  };
  const [targetWidth, targetHeight] = expanded ? EXPANDED[activeTab] : isRevealHidden ? [1, 1] : isSleekHidden ? [104, 6] : COMPACT[compact];
  const targetRadius = expanded ? 28 : isSleekHidden ? 4 : 22;
  const ears = isSleekHidden ? 0 : 18;

  useEffect(() => {
    if (isRevealHidden) {
      lastShapeRef.current = 'hidden';
      window.shuAPI?.setIslandShape({ x: 0, y: 0, width: 1, height: 1, hidden: true });
      return;
    }
    // Growing from the hidden pixel: start the shape at the current (tiny) size; the
    // ResizeObserver below then follows the CSS morph frame by frame.
    const el = islandRef.current;
    if (el) syncWindowShape(el.offsetWidth, el.offsetHeight, targetRadius, ears);
  }, [targetWidth, targetHeight, targetRadius, ears, isRevealHidden]);

  // Follow the CSS morph so the window shape never clips the animating notch
  useEffect(() => {
    const el = islandRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((entries) => {
      if (isRevealHidden) return;
      for (const entry of entries) {
        const box = entry.borderBoxSize?.[0];
        const w = box ? box.inlineSize : entry.contentRect.width;
        const h = box ? box.blockSize : entry.contentRect.height;
        // Follow the real animated size, so on Windows (where the window shape draws the notch)
        // the morph is visible instead of jumping to the final size.
        syncWindowShape(w, h, targetRadius, ears);
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [targetWidth, targetHeight, targetRadius, ears, isRevealHidden]);

  const faceVisible = !expanded && !isSleekHidden && compact === 'idle';
  faceVisibleRef.current = faceVisible;

  /** Plays a reaction now if the face is showing, otherwise keeps it for when it shows again. */
  function react(name: string | null) {
    if (!name) return;
    lastInteraction.current = Date.now();
    if (faceVisibleRef.current && faceRef.current) faceRef.current.play(name);
    else reactionQueue.current.hold(name);
  }

  function onFaceReady() {
    const name = reactionQueue.current.take();
    if (name) setTimeout(() => faceRef.current?.play(name), 350);
  }

  // Once a day: "Olá" the first time the island shows
  useEffect(() => {
    const today = new Date().toDateString();
    let helloTimer = 0;
    let last = '';
    try { last = localStorage.getItem('shu-hello-day') || ''; } catch {}
    if (last !== today) {
      helloTimer = window.setTimeout(() => {
        // Only counts as said when the face is there to say it; otherwise it waits for next launch
        if (!faceVisibleRef.current) return;
        try { localStorage.setItem('shu-hello-day', today); } catch {}
        react('Olá');
      }, 1500);
    }
    // 10 min without anything happening → bored; late at night → sleepy, once an hour
    const id = window.setInterval(() => {
      const now = new Date();
      const idleMs = Date.now() - lastInteraction.current;
      if (idleMs > 10 * 60 * 1000) react('Entediada');
      if ((now.getHours() >= 23 || now.getHours() < 6) && now.getMinutes() === 0) react('Sonolenta');
    }, 60 * 1000);
    return () => {
      window.clearInterval(id);
      window.clearTimeout(helloTimer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // A click still waiting to become a double click dies with the idle face (a toast may replace it)
  useEffect(
    () => () => {
      if (clickTimer.current) window.clearTimeout(clickTimer.current);
      clickTimer.current = null;
    },
    [faceVisible],
  );

  const open = (tab: IslandTab) => {
    setActiveTab(tab);
    setExpanded(true);
    if (tab === 'home') setTimeout(() => inputRef.current?.focus(), 160);
  };
  const openStudio = (sec: string) => {
    window.shuAPI?.openStudio(sec);
    setExpanded(false);
  };

  const eyeShift = { transform: `translate(${(look.x * 7).toFixed(1)}px, ${(look.y * 3).toFixed(1)}px)` };
  const Eyes = ({ cls = '' }: { cls?: string }) => (
    <>
      <span className={`shu-eye ${cls}`} />
      <span className={`shu-eye ${cls}`} />
    </>
  );

  const GRID: Array<{ id: IslandTab | 'chat' | 'studio' | 'shot' | 'hide'; label: string; icon: any; badge?: number | string; danger?: boolean }> = [
    { id: 'chat', label: 'Shu Chat', icon: MessageSquare },
    { id: 'music', label: 'Música', icon: Music2 },
    { id: 'timers', label: 'Timer', icon: Timer },
    { id: 'notion', label: 'Agenda', icon: CalendarDays, badge: store?.tasks.filter((x) => !x.done).length || undefined },
    { id: 'memory', label: 'Memória', icon: Brain, badge: store?.memories.length || undefined },
    { id: 'mobile', label: 'Celular', icon: Smartphone, badge: (mobileInfo?.connectedClients || 0) > 0 ? '●' : undefined },
    { id: 'clipboard', label: 'Copiados', icon: ClipboardList },
    { id: 'routines', label: 'Rotinas', icon: Zap },
    { id: 'pc', label: 'Meu PC', icon: Monitor },
    { id: 'shot', label: 'Print', icon: Camera },
    { id: 'studio', label: 'ShuStudio', icon: Settings },
    { id: 'hide', label: 'Recolher', icon: ChevronUp, danger: true },
  ];
  const PANEL_TITLE: Partial<Record<IslandTab, string>> = {
    memory: 'Memória',
    notion: 'Agenda e tarefas',
    timers: 'Hábitos e timer',
    mobile: 'Celular e arquivos',
    clipboard: 'Copiados',
    routines: 'Rotinas',
    pc: 'Meu PC',
  };

  const onGrid = async (id: (typeof GRID)[number]['id']) => {
    if (id === 'chat') { window.shuAPI?.openChat(); setExpanded(false); return; }
    if (id === 'studio') return openStudio('home');
    if (id === 'hide') return setExpanded(false);
    if (id === 'shot') {
      const res = await window.shuAPI?.captureScreenshot();
      setExpanded(false);
      if (res?.ok) showToast({ title: 'Print salvo e copiado', subtitle: res.fileName, filePath: res.filePath });
      return;
    }
    open(id);
  };

  const glow = expanded
    ? activeTab === 'music' ? 'music' : activeTab === 'timers' ? 'timer' : activeTab === 'pc' ? 'system' : undefined
    : compact === 'music' ? 'music' : compact === 'timer' ? 'timer' : compact === 'listening' ? 'listening' : undefined;
  const islandMood = listening ? 'listening' : sending ? 'thinking' : mood;

  return (
    <div className={`isl w-full h-full flex flex-col items-center justify-start pointer-events-none ${shu?.blinkEnabled === false ? 'no-blink' : ''}`}>
      <div className="isl-anchor">
        <div
          ref={islandRef}
          className={`shu-notch ${expanded ? 'expanded' : ''}`}
          data-glow={glow}
          data-mood={islandMood}
          style={{ width: targetWidth, height: targetHeight, borderRadius: `0 0 ${targetRadius}px ${targetRadius}px` }}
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
        >
          {!isSleekHidden && <span className="notch-ear left" />}
          {!isSleekHidden && <span className="notch-ear right" />}
          <div className="clip">
            <div className="notch-ambient-glow" />

            {/* ========== COLLAPSED ========== */}
            {!expanded && !isSleekHidden && (
              <div
                key={`c-${compact}`}
                className="notch-view"
                onClick={() => {
                  // single click opens; a double click tickles Shu instead (spec §8.1: Cócegas)
                  if (compact !== 'idle') return open('home');
                  if (clickTimer.current) return;
                  clickTimer.current = window.setTimeout(() => { clickTimer.current = null; open('home'); }, 240);
                }}
                onDoubleClick={() => {
                  if (clickTimer.current) { window.clearTimeout(clickTimer.current); clickTimer.current = null; }
                  react('Cócegas');
                }}
              >
                {compact === 'idle' ? (
                  <div className="notch-idle-view" style={{ height: '100%', position: 'relative' }}>
                    {micOpen && <span className="mic-dot" aria-label="Microfone aberto" style={{ position: 'absolute', right: 20, top: '50%', transform: 'translateY(-50%)', zIndex: 4 }} />}
                    <ReactionFace ref={faceRef} intensity={shu?.reactionIntensity ?? 1} blink={shu?.blinkEnabled !== false} onReady={onFaceReady} />
                  </div>
                ) : (
                  <div className="notch-compact-bar">
                    <div className="compact-left">
                      {micOpen && <span className="mic-dot" aria-label="Microfone aberto" />}
                      {compact === 'listening' && micOpen ? <LiveWave /> : <span className="compact-eyes"><Eyes /></span>}
                      {compact === 'drop' && <span className="compact-text">Solte para enviar ao celular</span>}
                      {compact === 'listening' && <span className="compact-text">{liveTranscript || 'Ouvindo…'}</span>}
                      {compact === 'toast' && toast && (
                        <span
                          className="compact-text"
                          onClick={(e) => {
                            if (toast.filePath) {
                              e.stopPropagation();
                              window.shuAPI?.openPath(toast.filePath);
                              setToast(null);
                            }
                          }}
                        >
                          {toast.title}
                          {toast.subtitle && <span className="compact-sub"> {toast.subtitle}</span>}
                        </span>
                      )}
                      {compact === 'timer' && <span className="compact-text">{timerLabel || 'Timer'}</span>}
                      {compact === 'music' && (
                        <span className="compact-text">
                          {media.title}
                          {media.artist && <span className="compact-sub"> {media.artist}</span>}
                        </span>
                      )}
                    </div>
                    {compact === 'listening' && (
                      <button
                        type="button"
                        className="tb-btn"
                        aria-label="Parar de ouvir"
                        onClick={(e) => {
                          e.stopPropagation();
                          startVoiceCapture();
                        }}
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                    {compact === 'music' && (
                      <span className="eq-bars"><span /><span /><span /><span /><span /></span>
                    )}
                    {compact === 'timer' && <span className="compact-mono">{timerFormatted}</span>}
                    {compact === 'toast' && <CheckCircle2 className="w-4 h-4 shrink-0" style={{ color: '#4ade80' }} />}
                    {compact === 'drop' && <Upload className="w-4 h-4 shrink-0" />}
                  </div>
                )}
              </div>
            )}

            {/* ========== EXPANDED ========== */}
            {expanded && store && (
              <div key={`e-${activeTab}`} className="notch-view">
                <div className="notch-expanded-shell">
                  <div className="notch-toolbar">
                    <div className="toolbar-group">
                      {activeTab === 'home' || activeTab === 'music' || activeTab === 'grid' ? (
                        <>
                          <button type="button" className={`tb-btn ${activeTab === 'home' ? 'active' : ''}`} aria-label="Início" title="Início" onClick={() => open('home')}>
                            <Home className="w-3.5 h-3.5" />
                          </button>
                          <button type="button" className={`tb-btn ${activeTab === 'music' ? 'active' : ''}`} aria-label="Música" title="Música" onClick={() => open('music')}>
                            <Music2 className="w-3.5 h-3.5" />
                          </button>
                          <button type="button" className={`tb-btn ${listening ? 'rec' : ''}`} aria-label="Falar com a Shu" title="Falar com a Shu" onClick={startVoiceCapture}>
                            {listening ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                          </button>
                        </>
                      ) : (
                        <>
                          <button type="button" className="tb-btn" aria-label="Voltar" title="Voltar" onClick={() => open('grid')}>
                            <ChevronLeft className="w-3.5 h-3.5" />
                          </button>
                          <span className="notch-title">{PANEL_TITLE[activeTab]}</span>
                        </>
                      )}
                    </div>
                    <div className="toolbar-group">
                      <span className="notch-clock">{clock}</span>
                      <button type="button" className="tb-btn" aria-label="Shu Chat" title="Shu Chat" onClick={() => onGrid('chat')}>
                        <MessageSquare className="w-3.5 h-3.5" />
                      </button>
                      <button type="button" className={`tb-btn ${activeTab === 'grid' ? 'active' : ''}`} aria-label="Apps" title="Apps" onClick={() => open('grid')}>
                        <LayoutGrid className="w-3.5 h-3.5" />
                      </button>
                      <button type="button" className="tb-btn" aria-label="Recolher (Esc)" title="Recolher (Esc)" onClick={() => setExpanded(false)}>
                        <ChevronUp className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {activeTab === 'home' && (
                    <div className="notch-home-body">
                      <div className="home-avatar" data-mood={islandMood}>
                        <Eyes />
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <p className="home-title">
                          {sending ? 'Pensando…' : listening ? 'Estou ouvindo.' : `${greeting}, ${store.profile.userName}.`}
                        </p>
                        {recentReply && !sending && <p className="home-reply">{recentReply.text}</p>}
                        {!recentReply && (
                          <div className="home-chips">
                            <button type="button" className="n-chip" onClick={() => window.shuAPI?.mediaKey('playpause')}>Tocar música</button>
                            <button type="button" className="n-chip" onClick={() => { setTimerRemaining(25 * 60); setTimerLabel('Foco'); setTimerRunning(true); setExpanded(false); }}>Timer de 25 min</button>
                            <button type="button" className="n-chip" onClick={() => onGrid('chat')}>Abrir Shu Chat</button>
                            <button type="button" className="n-chip" onClick={() => open('mobile')}>Enviar arquivo</button>
                          </div>
                        )}
                        <form
                          className="n-input"
                          onSubmit={(e) => {
                            e.preventDefault();
                            handleSendToShu();
                          }}
                        >
                          <input
                            ref={inputRef}
                            value={input}
                            onChange={(e) => setInput(e.target.value)}
                            placeholder='Pergunte ou peça: "abre o Spotify", "timer de 10 min"'
                            aria-label="Pedir algo para a Shu"
                          />
                          <button type="submit" className="tb-btn solid" aria-label="Enviar" disabled={sending || !input.trim()}>
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                        </form>
                      </div>
                    </div>
                  )}

                  {activeTab === 'music' && (
                    <div style={{ display: 'flex', flexDirection: 'column', flex: 1 }}>
                      <div className="music-main">
                        <div className="album-art"><Music2 className="w-7 h-7" style={{ color: 'rgba(255,255,255,.85)' }} /></div>
                        <div className="music-info">
                          <p className="music-title">{media.hasMedia ? media.title : 'Nada tocando agora'}</p>
                          <p className="music-artist">{media.hasMedia ? media.artist : 'Spotify, YouTube ou o player do sistema'}</p>
                          {media.app && <p className="music-app">{media.app}</p>}
                        </div>
                        <div className="music-controls">
                          <button type="button" className="mc-btn" aria-label="Anterior" onClick={() => window.shuAPI?.mediaKey('prev')}><SkipBack className="w-4 h-4" /></button>
                          <button type="button" className="mc-btn play" aria-label={media.isPlaying ? 'Pausar' : 'Tocar'} onClick={() => window.shuAPI?.mediaKey('playpause')}>
                            {media.isPlaying ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current" />}
                          </button>
                          <button type="button" className="mc-btn" aria-label="Próxima" onClick={() => window.shuAPI?.mediaKey('next')}><SkipForward className="w-4 h-4" /></button>
                        </div>
                      </div>
                      <div className="music-volume">
                        <Volume2 className="w-3.5 h-3.5" />
                        <input
                          type="range"
                          className="isl-range"
                          min={0}
                          max={100}
                          value={volume}
                          aria-label="Volume"
                          onChange={(e) => {
                            const v = Number(e.target.value);
                            setVolume(v);
                            window.shuAPI?.setVolume(v);
                          }}
                        />
                        <span style={{ width: 32, textAlign: 'right' }}>{volume}%</span>
                      </div>
                    </div>
                  )}

                  {activeTab === 'grid' && (
                    <div className="notch-grid">
                      {GRID.map((g) => {
                        const Icon = g.icon;
                        return (
                          <button key={g.id} type="button" className={`grid-tile ${g.danger ? 'danger' : ''}`} onClick={() => onGrid(g.id)}>
                            {g.badge !== undefined && <span className="badge">{g.badge}</span>}
                            <Icon className="w-4 h-4" />
                            {g.label}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {PANEL_TITLE[activeTab] && (
                    <div className="notch-body isl-panel">
                      <PanelBoundary key={activeTab}>
                      {activeTab === 'memory' && (
                        <MemoryGraph
                          memories={store.memories}
                          userName={store.profile.userName}
                          accentColor={shu?.eyeColor || '#FFFFFF'}
                          onAddMemory={(text, category) => {
                            handleUpdateSection('memories', [
                              ...store.memories,
                              { id: `m_${Date.now()}`, text, category, createdAt: new Date().toISOString() },
                            ]);
                          }}
                          onDeleteMemory={(id) => handleUpdateSection('memories', store.memories.filter((m) => m.id !== id))}
                        />
                      )}
                      {activeTab === 'notion' && <NotionSchedulePanel store={store} onUpdateSection={handleUpdateSection} onOpenStudio={openStudio} />}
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
                      {activeTab === 'mobile' && <FilesMobilePanel store={store} mobileInfo={mobileInfo} onOpenStudio={openStudio} />}
                      {activeTab === 'clipboard' && (
                        <ClipboardPanel
                          store={store}
                          onAskShu={(prompt) => {
                            open('home');
                            handleSendToShu(prompt);
                          }}
                        />
                      )}
                      {activeTab === 'routines' && <RoutinesPanel store={store} />}
                      {activeTab === 'pc' && <MyPcPanel stats={stats} diagnostic={diagnostic} onStartDiagnostic={() => window.shuAPI?.runDiagnostic()} />}
                      </PanelBoundary>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
