import React, { useState } from 'react';
import { motion } from 'framer-motion';
import {
  CheckCircle2,
  Circle,
  Plus,
  RefreshCw,
  ExternalLink,
  Calendar,
  Clock,
  Flame,
  Play,
  Pause,
  RotateCcw,
  Upload,
  FolderOpen,
  Smartphone,
  ArrowDownLeft,
  ArrowUpRight,
  Copy,
  Check,
  Sparkles,
  Cpu,
  HardDrive,
  BatteryCharging,
  Monitor,
  Camera,
  Calculator,
  Lock,
  Trash2,
  Zap,
  Laptop,
  Send,
  FileText,
} from 'lucide-react';
import {
  DiagnosticProgress,
  MobileConnectionInfo,
  StoreData,
  SystemStats,
} from '../types';

export function formatBytes(bytes: number) {
  if (!bytes) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/* ==================== NOTION & CRONOGRAMA PANEL ==================== */
export const NotionSchedulePanel: React.FC<{
  store: StoreData;
  onUpdateSection: (sec: string, patch: unknown) => Promise<void>;
  onOpenStudio: (sec: string) => void;
}> = ({ store, onUpdateSection, onOpenStudio }) => {
  const [subTab, setSubTab] = useState<'schedule' | 'tasks' | 'notion'>('schedule');
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [syncToNotion, setSyncToNotion] = useState(true);
  const [newSchedTitle, setNewSchedTitle] = useState('');
  const [newSchedTime, setNewSchedTime] = useState('15:00');
  const [syncing, setSyncing] = useState(false);

  const handleSyncNotion = async () => {
    if (!window.shuAPI) return;
    setSyncing(true);
    await window.shuAPI.notionSync();
    setSyncing(false);
  };

  const handleAddTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTaskTitle.trim()) return;
    const title = newTaskTitle.trim();
    setNewTaskTitle('');
    if (syncToNotion && store.notion.connected && store.notion.tasksDatabaseId && window.shuAPI) {
      const res = await window.shuAPI.notionCreate({ title });
      if (res.ok) return;
    }
    const updated = [
      {
        id: `t_${Date.now()}`,
        title,
        done: false,
        priority: 'medium' as const,
        source: 'local' as const,
        due: 'Hoje',
        createdAt: new Date().toISOString(),
      },
      ...store.tasks,
    ];
    await onUpdateSection('tasks', updated);
  };

  const toggleTask = async (id: string) => {
    const updated = store.tasks.map((t) => (t.id === id ? { ...t, done: !t.done } : t));
    await onUpdateSection('tasks', updated);
  };

  const handleAddSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSchedTitle.trim()) return;
    const colors = ['#38BDF8', '#A78BFA', '#34D399', '#FBBF24', '#FB7185'];
    const updated = [
      ...store.schedule,
      {
        id: `s_${Date.now()}`,
        title: newSchedTitle.trim(),
        time: newSchedTime,
        endTime: '',
        category: 'foco',
        color: colors[store.schedule.length % colors.length],
        done: false,
      },
    ].sort((a, b) => a.time.localeCompare(b.time));
    setNewSchedTitle('');
    await onUpdateSection('schedule', updated);
  };

  const toggleSchedule = async (id: string) => {
    const updated = store.schedule.map((s) => (s.id === id ? { ...s, done: !s.done } : s));
    await onUpdateSection('schedule', updated);
  };

  return (
    <div className="flex flex-col h-full gap-2.5">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1 bg-white/5 p-1 rounded-xl border border-white/8">
          {[
            { id: 'schedule', label: 'Cronograma' },
            { id: 'tasks', label: `Tarefas (${store.tasks.filter((t) => !t.done).length})` },
            { id: 'notion', label: 'Notion' },
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => setSubTab(t.id as any)}
              className={`px-3 py-1 rounded-lg text-xs font-medium transition-all cursor-pointer ${
                subTab === t.id
                  ? 'bg-white/14 text-white shadow-sm'
                  : 'text-white/55 hover:text-white/85'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5">
          {store.notion.connected ? (
            <button
              onClick={handleSyncNotion}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/25 text-emerald-300 text-[11px] font-medium cursor-pointer"
            >
              <RefreshCw className={`w-3 h-3 ${syncing ? 'animate-spin' : ''}`} />
              Notion Sync
            </button>
          ) : (
            <button
              onClick={() => onOpenStudio('notion')}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/8 hover:bg-white/14 border border-white/12 text-white/75 text-[11px] font-medium cursor-pointer"
            >
              Conectar Notion
            </button>
          )}
        </div>
      </div>

      {subTab === 'schedule' && (
        <div className="flex-1 flex flex-col gap-2 min-h-0">
          <form onSubmit={handleAddSchedule} className="flex gap-2">
            <input
              type="time"
              value={newSchedTime}
              onChange={(e) => setNewSchedTime(e.target.value)}
              className="bg-white/6 border border-white/10 rounded-xl px-2.5 py-1.5 text-xs text-white font-mono-num focus:outline-none focus:border-cyan-400/50"
            />
            <input
              value={newSchedTitle}
              onChange={(e) => setNewSchedTitle(e.target.value)}
              placeholder="Novo bloco no cronograma..."
              className="flex-1 bg-white/6 border border-white/10 rounded-xl px-3 py-1.5 text-xs text-white placeholder:text-white/35 focus:outline-none focus:border-cyan-400/50"
            />
            <button
              type="submit"
              className="px-3 py-1.5 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/30 text-cyan-300 text-xs font-medium cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </form>

          <div className="flex-1 overflow-y-auto space-y-1.5 pr-1">
            {store.schedule.map((item) => (
              <div
                key={item.id}
                onClick={() => toggleSchedule(item.id)}
                className={`group flex items-center gap-3 p-2.5 rounded-xl border transition-all cursor-pointer ${
                  item.done
                    ? 'bg-white/[0.02] border-white/5 opacity-55'
                    : 'bg-white/[0.045] hover:bg-white/[0.08] border-white/8'
                }`}
              >
                <div
                  className="w-1 h-8 rounded-full shrink-0"
                  style={{ backgroundColor: item.color || '#38BDF8' }}
                />
                <div className="w-14 shrink-0 font-mono-num text-xs font-semibold text-white/80">
                  {item.time}
                  {item.endTime ? <div className="text-[10px] text-white/40">{item.endTime}</div> : null}
                </div>
                <div className="flex-1 min-w-0">
                  <p className={`text-xs font-medium truncate ${item.done ? 'line-through text-white/50' : 'text-white'}`}>
                    {item.title}
                  </p>
                  {item.notes && <p className="text-[11px] text-white/45 truncate">{item.notes}</p>}
                </div>
                {item.done ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                ) : (
                  <Circle className="w-4 h-4 text-white/25 group-hover:text-cyan-400 shrink-0" />
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {subTab === 'tasks' && (
        <div className="flex-1 flex flex-col gap-2 min-h-0">
          <form onSubmit={handleAddTask} className="flex gap-2">
            <input
              value={newTaskTitle}
              onChange={(e) => setNewTaskTitle(e.target.value)}
              placeholder="Nova tarefa... (Enter para adicionar)"
              className="flex-1 bg-white/6 border border-white/10 rounded-xl px-3 py-1.5 text-xs text-white placeholder:text-white/35 focus:outline-none focus:border-cyan-400/50"
            />
            {store.notion.connected && (
              <button
                type="button"
                onClick={() => setSyncToNotion(!syncToNotion)}
                className={`px-2.5 rounded-xl border text-[11px] font-medium cursor-pointer ${
                  syncToNotion
                    ? 'bg-emerald-500/20 border-emerald-400/35 text-emerald-300'
                    : 'bg-white/5 border-white/10 text-white/45'
                }`}
                title="Enviar direto para o Notion"
              >
                Notion
              </button>
            )}
            <button
              type="submit"
              className="px-3 py-1.5 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/30 text-cyan-300 text-xs font-medium cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </form>

          <div className="flex-1 overflow-y-auto space-y-1.5 pr-1">
            {store.tasks.map((t) => (
              <div
                key={t.id}
                onClick={() => toggleTask(t.id)}
                className={`flex items-center gap-2.5 p-2.5 rounded-xl border transition-all cursor-pointer ${
                  t.done
                    ? 'bg-white/[0.02] border-white/5 opacity-55'
                    : 'bg-white/[0.045] hover:bg-white/[0.08] border-white/8'
                }`}
              >
                {t.done ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                ) : (
                  <Circle className="w-4 h-4 text-white/30 shrink-0" />
                )}
                <div className="flex-1 min-w-0">
                  <p className={`text-xs truncate ${t.done ? 'line-through text-white/45' : 'text-white'}`}>
                    {t.title}
                  </p>
                </div>
                <span
                  className={`text-[10px] px-2 py-0.5 rounded-full ${
                    t.source === 'notion'
                      ? 'bg-white/12 text-white'
                      : t.source === 'mobile'
                      ? 'bg-violet-500/20 text-violet-300'
                      : 'bg-white/6 text-white/50'
                  }`}
                >
                  {t.source === 'notion' ? 'Notion' : t.source === 'mobile' ? 'Celular' : t.due || 'Local'}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {subTab === 'notion' && (
        <div className="flex-1 flex flex-col gap-2 min-h-0">
          {!store.notion.connected ? (
            <div className="flex-1 rounded-2xl bg-white/[0.03] border border-dashed border-white/12 flex flex-col items-center justify-center p-5 text-center gap-2.5">
              <div className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center text-white font-bold text-lg">
                N
              </div>
              <p className="text-xs font-semibold text-white">Conecte seu Workspace do Notion</p>
              <p className="text-[11px] text-white/55 max-w-xs">
                Sincronize suas páginas, bancos de tarefas e cronograma direto na Dynamic Island.
              </p>
              <button
                onClick={() => onOpenStudio('notion')}
                className="mt-1 px-4 py-1.5 rounded-xl bg-white text-black text-xs font-semibold hover:bg-white/90 transition-colors cursor-pointer"
              >
                Configurar API do Notion
              </button>
            </div>
          ) : (
            <div className="flex-1 overflow-y-auto space-y-1.5 pr-1">
              <div className="flex items-center justify-between px-1 pb-1">
                <span className="text-[11px] text-emerald-400 font-medium">
                  Conectado: {store.notion.workspaceName}
                </span>
                <span className="text-[10px] text-white/40">
                  {store.notion.cachedPages.length} páginas
                </span>
              </div>
              {store.notion.cachedPages.map((p) => (
                <button
                  key={p.id}
                  onClick={() => window.shuAPI?.openApp(p.url)}
                  className="w-full flex items-center justify-between p-2.5 rounded-xl bg-white/[0.045] hover:bg-white/[0.09] border border-white/8 text-left transition-all cursor-pointer"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <FileText className="w-3.5 h-3.5 text-white/50 shrink-0" />
                    <span className="text-xs text-white truncate">{p.title}</span>
                  </div>
                  <ExternalLink className="w-3.5 h-3.5 text-white/40 shrink-0" />
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

/* ==================== HABITS & TIMERS PANEL ==================== */
export const HabitsTimersPanel: React.FC<{
  store: StoreData;
  timerRemaining: number;
  timerLabel: string;
  timerRunning: boolean;
  onStartTimer: (seconds: number, label: string) => void;
  onToggleTimer: () => void;
  onResetTimer: () => void;
  onUpdateSection: (sec: string, patch: unknown) => Promise<void>;
}> = ({
  store,
  timerRemaining,
  timerLabel,
  timerRunning,
  onStartTimer,
  onToggleTimer,
  onResetTimer,
  onUpdateSection,
}) => {
  const mm = String(Math.floor(timerRemaining / 60)).padStart(2, '0');
  const ss = String(timerRemaining % 60).padStart(2, '0');

  const toggleHabit = (id: string) => {
    const updated = store.habits.map((h) =>
      h.id === id
        ? { ...h, doneToday: !h.doneToday, streak: !h.doneToday ? h.streak + 1 : Math.max(0, h.streak - 1) }
        : h
    );
    onUpdateSection('habits', updated);
  };

  return (
    <div className="grid grid-cols-2 gap-3 h-full">
      {/* Timer Card */}
      <div className="rounded-2xl bg-white/[0.04] border border-white/8 p-3.5 flex flex-col justify-between">
        <div>
          <div className="flex items-center gap-1.5 text-xs font-semibold text-white/80">
            <Clock className="w-3.5 h-3.5 text-cyan-400" />
            Timers & Pomodoro
          </div>
          <p className="text-[11px] text-white/45 mt-0.5">{timerLabel || 'Pronto para focar'}</p>
        </div>

        <div className="text-center my-2">
          <div className="font-mono-num text-4xl font-bold tracking-tight text-white">
            {mm}:{ss}
          </div>
          <div className="flex items-center justify-center gap-2 mt-3">
            <button
              onClick={onToggleTimer}
              disabled={timerRemaining === 0}
              className="px-3.5 py-1.5 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/30 text-cyan-200 text-xs font-medium flex items-center gap-1.5 disabled:opacity-35 cursor-pointer"
            >
              {timerRunning ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              {timerRunning ? 'Pausar' : 'Continuar'}
            </button>
            <button
              onClick={onResetTimer}
              className="p-1.5 rounded-xl bg-white/6 hover:bg-white/12 text-white/70 cursor-pointer"
              title="Zerar"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-1.5">
          {[
            { m: 5, label: '5 min' },
            { m: 25, label: '25 min' },
            { m: 50, label: '50 min' },
          ].map((preset) => (
            <button
              key={preset.m}
              onClick={() => onStartTimer(preset.m * 60, `Foco ${preset.label}`)}
              className="py-1.5 rounded-lg bg-white/6 hover:bg-white/14 text-[11px] font-medium text-white/80 transition-colors cursor-pointer"
            >
              {preset.label}
            </button>
          ))}
        </div>
      </div>

      {/* Habits Card */}
      <div className="rounded-2xl bg-white/[0.04] border border-white/8 p-3.5 flex flex-col">
        <div className="flex items-center justify-between mb-2.5">
          <span className="text-xs font-semibold text-white/80 flex items-center gap-1.5">
            <Flame className="w-3.5 h-3.5 text-amber-400" />
            Hábitos de Hoje
          </span>
          <span className="text-[11px] text-white/45">
            {store.habits.filter((h) => h.doneToday).length}/{store.habits.length}
          </span>
        </div>

        <div className="space-y-1.5 overflow-y-auto flex-1">
          {store.habits.map((h) => (
            <div
              key={h.id}
              onClick={() => toggleHabit(h.id)}
              className={`flex items-center justify-between p-2.5 rounded-xl border transition-all cursor-pointer ${
                h.doneToday
                  ? 'bg-emerald-500/12 border-emerald-400/25'
                  : 'bg-white/[0.04] hover:bg-white/[0.08] border-white/8'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                {h.doneToday ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                ) : (
                  <Circle className="w-4 h-4 text-white/30 shrink-0" />
                )}
                <span className={`text-xs truncate ${h.doneToday ? 'text-emerald-200' : 'text-white'}`}>
                  {h.title}
                </span>
              </div>
              <span className="text-[10px] font-mono-num text-amber-300/90 flex items-center gap-0.5 shrink-0">
                <Flame className="w-3 h-3" /> {h.streak}d
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

/* ==================== FILES & MOBILE BRIDGE PANEL ==================== */
export const FilesMobilePanel: React.FC<{
  store: StoreData;
  mobileInfo: MobileConnectionInfo | null;
  onOpenStudio: (sec: string) => void;
}> = ({ store, mobileInfo, onOpenStudio }) => {
  const handlePickFiles = async () => {
    await window.shuAPI?.pickFiles();
  };

  return (
    <div className="grid grid-cols-[195px_1fr] gap-3 h-full">
      {/* Left QR + Drop Action */}
      <div className="rounded-2xl bg-white/[0.04] border border-white/8 p-3 flex flex-col items-center justify-between text-center">
        <div className="w-full flex items-center justify-between">
          <span className="text-[11px] font-semibold text-white/80 flex items-center gap-1">
            <Smartphone className="w-3.5 h-3.5 text-cyan-400" />
            Celular
          </span>
          <span
            className={`text-[10px] px-1.5 py-0.5 rounded-full ${
              (mobileInfo?.connectedClients || 0) > 0
                ? 'bg-emerald-500/20 text-emerald-300'
                : 'bg-white/8 text-white/50'
            }`}
          >
            {(mobileInfo?.connectedClients || 0) > 0 ? 'Conectado' : 'Aguardando'}
          </span>
        </div>

        {mobileInfo?.qrDataUrl ? (
          <div className="bg-black/70 p-2 rounded-xl border border-white/10 my-1">
            <img src={mobileInfo.qrDataUrl} alt="QR Code Celular" className="w-28 h-28" />
          </div>
        ) : (
          <div className="w-28 h-28 rounded-xl bg-white/5 animate-pulse" />
        )}

        <p className="text-[10px] text-white/50 font-mono-num truncate w-full">
          {mobileInfo?.url || 'Iniciando servidor...'}
        </p>
        <button
          onClick={() => window.shuAPI?.newMobileQr()}
          className="text-[10px] text-white/60 hover:text-white underline underline-offset-2"
        >
          QR vale 5 min e serve para 1 celular · gerar novo
        </button>

        <div className="w-full flex gap-1.5 mt-1">
          <button
            onClick={handlePickFiles}
            className="flex-1 py-1.5 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/30 text-cyan-200 text-[11px] font-medium flex items-center justify-center gap-1 cursor-pointer"
          >
            <Upload className="w-3 h-3" /> Enviar
          </button>
          <button
            onClick={() => onOpenStudio('mobile')}
            className="px-2 py-1.5 rounded-lg bg-white/8 hover:bg-white/14 text-white/75 text-[11px] cursor-pointer"
          >
            Ampliar
          </button>
        </div>
      </div>

      {/* Right Transfers List */}
      <div className="rounded-2xl bg-white/[0.04] border border-white/8 p-3 flex flex-col min-h-0">
        <div className="flex items-center justify-between mb-2">
          <div>
            <p className="text-xs font-semibold text-white">Shu AirDrop • PC ⇄ Celular</p>
            <p className="text-[10px] text-white/45">
              Arraste qualquer arquivo para a Dynamic Island para enviar ao celular
            </p>
          </div>
          <button
            onClick={() => window.shuAPI?.openTransfersFolder()}
            className="p-1.5 rounded-lg bg-white/6 hover:bg-white/14 text-white/70 cursor-pointer"
            title="Abrir pasta ShuDrop"
          >
            <FolderOpen className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto space-y-1.5 pr-1">
          {store.transfers.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center text-white/40 gap-1.5 py-6">
              <Upload className="w-6 h-6 opacity-40" />
              <p className="text-xs">Nenhum arquivo trocado ainda</p>
              <p className="text-[10px] max-w-[220px]">
                Arraste um PDF, foto ou vídeo para cá ou envie pelo app no celular.
              </p>
            </div>
          ) : (
            store.transfers.map((tr) => (
              <div
                key={tr.id}
                onClick={() => window.shuAPI?.openPath(tr.filePath)}
                className="flex items-center gap-2.5 p-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.09] border border-white/6 cursor-pointer transition-colors"
              >
                <div
                  className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                    tr.direction === 'phone-to-pc'
                      ? 'bg-emerald-500/20 text-emerald-300'
                      : 'bg-cyan-500/20 text-cyan-300'
                  }`}
                >
                  {tr.direction === 'phone-to-pc' ? (
                    <ArrowDownLeft className="w-3.5 h-3.5" />
                  ) : (
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-xs text-white truncate">{tr.fileName}</p>
                  <p className="text-[10px] text-white/45">
                    {tr.direction === 'phone-to-pc' ? 'Celular → PC' : 'PC → Celular'} • {formatBytes(tr.size)}
                  </p>
                </div>
                <ExternalLink className="w-3.5 h-3.5 text-white/35 shrink-0" />
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};

/* ==================== CLIPBOARD PANEL ==================== */
export const ClipboardPanel: React.FC<{
  store: StoreData;
  onAskShu: (text: string) => void;
}> = ({ store, onAskShu }) => {
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const handleCopy = async (id: string, text: string) => {
    await window.shuAPI?.copyText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1200);
  };

  return (
    <div className="flex flex-col h-full gap-2">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold text-white">Histórico de Copiados (Windows)</span>
        <span className="text-[11px] text-white/45">{store.clipboardHistory.length} itens</span>
      </div>
      <div className="flex-1 overflow-y-auto space-y-1.5 pr-1">
        {store.clipboardHistory.length === 0 ? (
          <div className="h-full flex items-center justify-center text-xs text-white/40">
            Copie qualquer texto (Ctrl+C) no Windows e ele aparecerá aqui instantaneamente.
          </div>
        ) : (
          store.clipboardHistory.map((item) => (
            <div
              key={item.id}
              className="flex items-center gap-2 p-2.5 rounded-xl bg-white/[0.04] border border-white/8 hover:border-white/16 transition-colors"
            >
              <p className="flex-1 text-xs text-white/85 line-clamp-2 break-all">{item.text}</p>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  onClick={() => handleCopy(item.id, item.text)}
                  className="p-1.5 rounded-lg bg-white/6 hover:bg-white/14 text-white/75 cursor-pointer"
                  title="Copiar novamente"
                >
                  {copiedId === item.id ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                </button>
                <button
                  onClick={() => onAskShu(`Resume ou explique isso que copiei: ${item.text.slice(0, 400)}`)}
                  className="p-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 cursor-pointer"
                  title="Perguntar para a Shu"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};

/* ==================== ROUTINES PANEL ==================== */
export const RoutinesPanel: React.FC<{ store: StoreData }> = ({ store }) => {
  const [runningId, setRunningId] = useState<string | null>(null);

  const trigger = async (id: string) => {
    setRunningId(id);
    await window.shuAPI?.runRoutine(id);
    setTimeout(() => setRunningId(null), 1200);
  };

  return (
    <div className="flex flex-col h-full gap-2.5">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold text-white">Rotinas Automatizadas</span>
        <span className="text-[11px] text-white/45">1 clique para acionar múltiplos apps</span>
      </div>
      <div className="grid grid-cols-1 gap-2 overflow-y-auto pr-1">
        {store.routines.map((rt) => (
          <div
            key={rt.id}
            className="flex items-center justify-between gap-3 p-3 rounded-2xl bg-white/[0.045] border border-white/8 hover:border-cyan-400/30 transition-all"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-cyan-500/15 border border-cyan-400/25 flex items-center justify-center text-cyan-300 shrink-0">
                {rt.icon === 'laptop' ? (
                  <Laptop className="w-4 h-4" />
                ) : rt.icon === 'sparkles' ? (
                  <Sparkles className="w-4 h-4" />
                ) : (
                  <Zap className="w-4 h-4" />
                )}
              </div>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-white">{rt.name}</p>
                <p className="text-[11px] text-white/50 truncate">{rt.description}</p>
              </div>
            </div>
            <button
              onClick={() => trigger(rt.id)}
              className="px-3 py-1.5 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/35 border border-cyan-400/30 text-cyan-200 text-xs font-medium shrink-0 cursor-pointer"
            >
              {runningId === rt.id ? 'Ativada ✓' : 'Executar'}
            </button>
          </div>
        ))}
      </div>
    </div>
  );
};

/* ==================== MEU PC (GALAXY BOOK 6 PRO) PANEL ==================== */
export const MyPcPanel: React.FC<{
  stats: SystemStats | null;
  diagnostic: DiagnosticProgress | null;
  onStartDiagnostic: () => void;
}> = ({ stats, diagnostic, onStartDiagnostic }) => {
  const [cleanMsg, setCleanMsg] = useState('');

  const handleClean = async () => {
    const res = await window.shuAPI?.cleanTemp();
    if (res) {
      setCleanMsg(`Limpeza concluída: ${res.removed} arquivos (${res.freedMB} MB)`);
      setTimeout(() => setCleanMsg(''), 3500);
    }
  };

  if (diagnostic && diagnostic.percent < 100) {
    const r = 46;
    const circ = 2 * Math.PI * r;
    const offset = circ - (diagnostic.percent / 100) * circ;
    return (
      <div className="flex items-center gap-6 h-full px-3">
        <div className="relative flex flex-col items-center justify-center shrink-0">
          <svg width="116" height="116" className="-rotate-90">
            <circle cx="58" cy="58" r={r} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="8" />
            <motion.circle
              cx="58"
              cy="58"
              r={r}
              fill="none"
              stroke="#34D399"
              strokeWidth="8"
              strokeLinecap="round"
              strokeDasharray={circ}
              animate={{ strokeDashoffset: offset }}
              transition={{ duration: 0.4 }}
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="font-mono-num text-xl font-bold text-white">{diagnostic.percent}%</span>
          </div>
        </div>

        <div className="flex-1 min-w-0">
          <h3 className="text-sm font-bold text-white mb-2">Verificando seu PC...</h3>
          <div className="space-y-1.5">
            {diagnostic.steps.map((s) => (
              <div key={s.id} className="flex items-center gap-2 text-xs">
                {s.status === 'done' ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                ) : s.status === 'active' ? (
                  <RefreshCw className="w-3.5 h-3.5 text-cyan-400 animate-spin shrink-0" />
                ) : (
                  <Circle className="w-3.5 h-3.5 text-white/25 shrink-0" />
                )}
                <span className={s.status === 'pending' ? 'text-white/40' : 'text-white/90'}>
                  {s.label}
                </span>
                {s.detail && <span className="text-[10px] text-white/45 truncate ml-auto">{s.detail}</span>}
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full gap-2.5">
      {/* Header + Scan CTA */}
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-sm font-bold text-white">Meu PC</h3>
          <p className="text-[11px] text-white/50">
            Disco: {stats?.disk.freeGB ?? '--'} GB livres • Ligado há {stats?.uptimeHours ?? '--'}h • {stats?.cpuModel?.split(' ').slice(0, 5).join(' ') || 'CPU'}
          </p>
        </div>
        <button
          onClick={onStartDiagnostic}
          className="px-3.5 py-2 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/35 text-emerald-300 text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-all"
        >
          <Sparkles className="w-3.5 h-3.5" />
          Verificar meu PC
        </button>
      </div>

      {/* Diagnostic summary banner if just finished */}
      {diagnostic?.report && (
        <div className="px-3 py-2 rounded-xl bg-emerald-500/10 border border-emerald-400/25 flex items-center justify-between text-xs">
          <span className="text-emerald-200">{diagnostic.report.summary}</span>
          <span className="font-mono-num font-bold text-emerald-300">{diagnostic.report.score}/100</span>
        </div>
      )}
      {cleanMsg && (
        <div className="px-3 py-1.5 rounded-xl bg-cyan-500/15 border border-cyan-400/25 text-xs text-cyan-200">
          {cleanMsg}
        </div>
      )}

      {/* Telemetry Bars */}
      <div className="grid grid-cols-3 gap-2">
        <div className="p-2.5 rounded-xl bg-white/[0.045] border border-white/8">
          <div className="flex items-center justify-between text-[11px] text-white/60 mb-1.5">
            <span className="flex items-center gap-1"><Cpu className="w-3 h-3 text-cyan-400" /> CPU</span>
            <span className="font-mono-num text-white font-semibold">{stats?.cpuPercent ?? 0}%</span>
          </div>
          <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-blue-500 transition-all duration-500"
              style={{ width: `${stats?.cpuPercent ?? 0}%` }}
            />
          </div>
        </div>

        <div className="p-2.5 rounded-xl bg-white/[0.045] border border-white/8">
          <div className="flex items-center justify-between text-[11px] text-white/60 mb-1.5">
            <span className="flex items-center gap-1"><HardDrive className="w-3 h-3 text-violet-400" /> Memória</span>
            <span className="font-mono-num text-white font-semibold">{stats?.memPercent ?? 0}%</span>
          </div>
          <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-violet-400 to-fuchsia-500 transition-all duration-500"
              style={{ width: `${stats?.memPercent ?? 0}%` }}
            />
          </div>
        </div>

        <div className="p-2.5 rounded-xl bg-white/[0.045] border border-white/8">
          <div className="flex items-center justify-between text-[11px] text-white/60 mb-1.5">
            <span className="flex items-center gap-1"><BatteryCharging className="w-3 h-3 text-emerald-400" /> Bateria</span>
            <span className="font-mono-num text-white font-semibold">{stats?.battery.percent ?? 100}%</span>
          </div>
          <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-teal-400 transition-all duration-500"
              style={{ width: `${stats?.battery.percent ?? 100}%` }}
            />
          </div>
        </div>
      </div>

      {/* Quick OS Actions Grid (like Video 1!) */}
      <div className="grid grid-cols-4 gap-2 mt-auto">
        {[
          { label: 'Área de trabalho', icon: Monitor, onClick: () => window.shuAPI?.showDesktop() },
          { label: 'Captura', icon: Camera, onClick: () => window.shuAPI?.captureScreenshot() },
          { label: 'Arquivos', icon: FolderOpen, onClick: () => window.shuAPI?.openApp('explorer') },
          { label: 'Calculadora', icon: Calculator, onClick: () => window.shuAPI?.openApp('calc') },
          { label: 'Limpar Temp', icon: Trash2, onClick: handleClean },
          { label: 'Notion Web', icon: Calendar, onClick: () => window.shuAPI?.openApp('https://www.notion.so') },
          { label: 'VS Code', icon: Send, onClick: () => window.shuAPI?.openApp('vscode') },
          { label: 'Bloquear PC', icon: Lock, onClick: () => window.shuAPI?.lockScreen() },
        ].map((btn) => {
          const Icon = btn.icon;
          return (
            <button
              key={btn.label}
              onClick={btn.onClick}
              className="flex flex-col items-center justify-center gap-1.5 py-2.5 px-2 rounded-xl bg-white/[0.045] hover:bg-white/[0.11] border border-white/8 text-white/80 hover:text-white transition-all cursor-pointer"
            >
              <Icon className="w-4 h-4 text-cyan-300" />
              <span className="text-[10.5px] font-medium truncate w-full text-center">{btn.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
};
