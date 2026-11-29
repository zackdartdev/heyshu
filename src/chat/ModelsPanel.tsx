import React from 'react';
import type { BrainCatalog, BrainProgress, ModelEntry } from '../types';
import { t, getLang } from '../i18n';

export function formatBytes(bytes: number): string {
  const gb = bytes / 1024 ** 3;
  const value = gb >= 1 ? gb.toFixed(1) : (bytes / 1024 ** 2).toFixed(0);
  return `${getLang() === 'en' ? value : value.replace('.', ',')} ${gb >= 1 ? 'GB' : 'MB'}`;
}

function gpuText(c: BrainCatalog) {
  if (!c.gpu) return t('models.gpu.none');
  const name = c.gpu === 'cuda' ? 'NVIDIA' : c.gpu === 'metal' ? 'Apple' : 'Vulkan';
  return c.vramGB >= 1 ? t('models.gpu.some', { gpu: name, vram: Math.round(c.vramGB) }) : t('models.gpu.shared', { gpu: name });
}

const FIT_TONE: Record<ModelEntry['fits'], string> = {
  ok: 'text-[var(--shu-success)]',
  tight: 'text-[var(--shu-warning)]',
  'too-big': 'text-[var(--shu-danger)]',
};
const FIT_KEY = { ok: 'models.fit.ok', tight: 'models.fit.tight', 'too-big': 'models.fit.tooBig' } as const;

interface Props {
  catalog: BrainCatalog | null;
  progress: Record<string, BrainProgress>;
  onChanged: () => void;
}

export function ModelsPanel({ catalog, progress, onChanged }: Props) {
  const api = window.shuAPI;
  if (!catalog) return <div className="p-8 text-[var(--shu-text-muted)]">…</div>;

  const act = async (fn: () => Promise<unknown> | undefined) => {
    await fn();
    onChanged();
  };

  return (
    <div className="mx-auto w-full max-w-[680px] px-8 py-8">
      <h1 className="text-[22px] font-semibold tracking-[-0.01em]">{t('models.title')}</h1>
      <p className="mt-1.5 max-w-[56ch] text-[14px] text-[var(--shu-text-muted)]">{t('models.body')}</p>
      <p className="mt-3 text-[13px] text-[var(--shu-text-muted)]">{t('models.hardware', { ram: catalog.ramGB, gpu: gpuText(catalog) })}</p>

      <ul className="mt-6 divide-y divide-[var(--shu-hairline)] border-y border-[var(--shu-hairline)]">
        {catalog.models.map((m) => {
          const p = progress[m.id];
          const downloading = m.downloading || p?.state === 'downloading';
          const pct = downloading && p?.total ? Math.min(100, ((p.received || 0) / p.total) * 100) : 0;
          const active = catalog.activeModel === m.id;
          const failed = p?.state === 'error' && p.error && p.error !== 'aborted';
          return (
            <li key={m.id} className="py-4">
              <div className="flex items-center gap-4">
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline gap-2">
                    <span className="text-[15px] font-medium">{m.label}</span>
                    <span className="text-[13px] text-[var(--shu-text-muted)]">{m.tier}</span>
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-x-3 text-[12.5px]">
                    <span className="text-[var(--shu-text-muted)]">{formatBytes(m.bytes)}</span>
                    <span className={FIT_TONE[m.fits]}>{t(FIT_KEY[m.fits])}</span>
                    {m.recommended && <span className="text-[var(--shu-accent)]">{t('models.recommended')}</span>}
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  {m.installed ? (
                    <>
                      {active ? (
                        <span className="px-3 text-[13px] text-[var(--shu-text-muted)]">{t('models.active')}</span>
                      ) : (
                        <Btn onClick={() => act(() => api?.brainSetActive(m.id))}>{t('models.use')}</Btn>
                      )}
                      <Btn quiet onClick={() => act(() => api?.brainDeleteModel(m.id))}>{t('models.delete')}</Btn>
                    </>
                  ) : downloading ? (
                    <Btn quiet onClick={() => act(() => api?.brainCancelDownload(m.id))}>{t('models.cancel')}</Btn>
                  ) : (
                    <Btn primary={m.recommended} onClick={() => { api?.brainDownload(m.id); onChanged(); }}>
                      {m.partialBytes > 0
                        ? t('models.resume', { done: formatBytes(m.partialBytes), size: formatBytes(m.bytes) })
                        : t('models.download', { size: formatBytes(m.bytes) })}
                    </Btn>
                  )}
                </div>
              </div>

              {downloading && (
                <div className="mt-3 flex items-center gap-3">
                  <div className="h-[3px] flex-1 overflow-hidden rounded-full bg-[var(--shu-surface3)]">
                    <div className="h-full rounded-full bg-[var(--shu-accent)] transition-[width] duration-300" style={{ width: `${pct}%` }} />
                  </div>
                  <span className="w-12 text-right text-[12px] tabular-nums text-[var(--shu-text-muted)]">{pct.toFixed(0)}%</span>
                </div>
              )}
              {failed && <p className="mt-2 text-[12.5px] text-[var(--shu-danger)]">{t(`models.error.${p.error}`)}</p>}
            </li>
          );
        })}
      </ul>

      <p className="mt-5 max-w-[60ch] text-[12.5px] leading-relaxed text-[var(--shu-text-muted)]">{t('models.source')}</p>
    </div>
  );
}

function Btn({ children, onClick, primary, quiet }: { children: React.ReactNode; onClick: () => void; primary?: boolean; quiet?: boolean }) {
  const tone = primary
    ? 'bg-[var(--shu-accent)] text-[var(--shu-surface0)] hover:opacity-90'
    : quiet
      ? 'text-[var(--shu-text-muted)] hover:text-[var(--shu-text)] hover:bg-[var(--shu-surface2)]'
      : 'bg-[var(--shu-surface2)] hover:bg-[var(--shu-surface3)]';
  return (
    <button type="button" onClick={onClick} className={`h-8 rounded-full px-3.5 text-[13px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--shu-accent)] ${tone}`}>
      {children}
    </button>
  );
}
