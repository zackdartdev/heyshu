import { useEffect, useState } from 'react';
import type { BrainCatalog, StoreData, SystemStats } from '../types';

interface Props {
  store: StoreData;
  connectedPhones: number;
  update: (section: string, patch: unknown) => Promise<void>;
  go: (section: 'models' | 'mobile' | 'reports') => void;
}

const LOW_DISK_GB = 10;
const BUSY_PERCENT = 85;

/** One plain sentence about the PC, instead of making the person read gauges. */
function healthText(s: SystemStats): string {
  if (s.disk.freeGB < LOW_DISK_GB) return `O disco está quase cheio: restam ${s.disk.freeGB} GB.`;
  if (s.memPercent > BUSY_PERCENT) return 'A memória está quase toda em uso. Fechar alguns apps ajuda.';
  if (s.cpuPercent > BUSY_PERCENT) return 'O processador está trabalhando bastante agora.';
  return 'Seu PC está bem.';
}

export function DashboardSection({ store, connectedPhones, update, go }: Props) {
  const [stats, setStats] = useState<SystemStats | null>(null);
  const [catalog, setCatalog] = useState<BrainCatalog | null>(null);

  useEffect(() => {
    const api = window.shuAPI;
    api?.getSystemStats().then(setStats);
    api?.brainCatalog().then(setCatalog);
    return api?.on('system-stats', setStats);
  }, []);

  const open = store.tasks.filter((t) => !t.done);
  const schedule = store.schedule.filter((s) => !s.done);
  const chats = store.chats ?? [];
  const recent = chats.filter((c) => c.messages.length > 0).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 3);
  const model = catalog?.models.find((m) => m.id === catalog.activeModel)?.label;
  const complete = (id: string) => update('tasks', store.tasks.map((t) => (t.id === id ? { ...t, done: true, completedAt: new Date().toISOString() } : t)));

  return (
    <div className="cf-pane">
      <span className={`cf-status ${model || !catalog ? '' : 'soon'}`}>{!catalog ? 'Verificando…' : model ? `${model} rodando neste PC` : 'Nenhum modelo baixado'}</span>
      <h3>Olá, {store.profile.userName}.</h3>
      <p className="lead">{stats ? healthText(stats) : 'Verificando o seu PC…'}</p>

      <div className="cf-mock">
        <div className="cf-kpis">
          <div className="cf-kpi"><strong>{stats ? `${Math.round(stats.memPercent)}%` : '…'}</strong><span>da memória em uso</span></div>
          <div className="cf-kpi"><strong>{stats ? `${Math.round(stats.cpuPercent)}%` : '…'}</strong><span>do processador</span></div>
          <div className="cf-kpi"><strong>{stats ? `${stats.disk.freeGB} GB` : '…'}</strong><span>livres no disco</span></div>
        </div>
      </div>

      <div className="cf-mock">
        <b>Hoje</b>
        {open.length === 0 && schedule.length === 0 && <span className="sub">Nada pendente. Diga “cria uma tarefa” para começar.</span>}
        {schedule.slice(0, 4).map((s) => (
          <div key={s.id} className="cf-row"><b>{s.title}</b><span className="sub">{s.time}</span></div>
        ))}
        {open.slice(0, 6).map((t) => (
          <div key={t.id} className="cf-row">
            <b>{t.title}</b>
            <button type="button" className="cf-ghost" aria-label={`Concluir: ${t.title}`} onClick={() => complete(t.id)}>Concluir</button>
          </div>
        ))}
      </div>

      <div className="cf-mock">
        {!model && catalog && <button type="button" className="cf-row" onClick={() => go('models')}><b>Baixar um modelo para conversar</b><span className="sub">Escolher</span></button>}
        <button type="button" className="cf-row" onClick={() => go('reports')}><b>Pedir um relatório</b><span className="sub">Dia, semana ou PC</span></button>
        <button type="button" className="cf-row" onClick={() => go('mobile')}><b>Celular</b><span className="sub">{connectedPhones ? `${connectedPhones} conectado` : 'Conectar'}</span></button>
        {recent.map((c) => (
          <button key={c.id} type="button" className="cf-row" onClick={() => window.shuAPI?.openChat()}><b>{c.title}</b><span className="sub">Conversa</span></button>
        ))}
      </div>

      <div className="cf-mock">
        <label className="cf-row">
          <span><b>Como a Shu deve te chamar?</b></span>
          <input value={store.profile.userName} onChange={(e) => update('profile', { userName: e.target.value })} className="studio-input" style={{ width: 220 }} />
        </label>
      </div>
    </div>
  );
}
