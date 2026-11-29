import React from 'react';
import type { BrainCatalog, BrainProgress, ModelEntry } from '../types';
import { t, getLang } from '../i18n';

export function formatBytes(bytes: number): string {
  const gb = bytes / 1024 ** 3;
  const value = gb >= 1 ? gb.toFixed(1) : (bytes / 1024 ** 2).toFixed(0);
  return `${getLang() === 'en' ? value : value.replace('.', ',')} ${gb >= 1 ? 'GB' : 'MB'}`;
}

function gpuName(c: BrainCatalog) {
  if (!c.gpu) return t('models.gpu.cpu');
  return c.gpu === 'cuda' ? 'NVIDIA' : c.gpu === 'metal' ? 'Apple' : 'Vulkan';
}

function gpuSub(c: BrainCatalog) {
  if (!c.gpu) return t('models.gpu.none');
  return c.vramGB >= 1 ? t('models.gpu.dedicated', { vram: Math.round(c.vramGB) }) : t('models.gpu.integrated');
}

const FIT: Record<ModelEntry['fits'], { cls: string; key: string }> = {
  ok: { cls: '', key: 'models.fit.ok' },
  tight: { cls: 'soon', key: 'models.fit.tight' },
  'too-big': { cls: 'bad', key: 'models.fit.tooBig' },
};

interface Props {
  catalog: BrainCatalog | null;
  progress: Record<string, BrainProgress>;
  onChanged: () => void;
}

/** Built like the site's "ShuStudio" pane: status pill, title, KPIs, then .cf-row items. */
export function ModelsPanel({ catalog, progress, onChanged }: Props) {
  const api = window.shuAPI;
  if (!catalog) return <div className="cf-pane"><span className="cf-typing"><span /><span /><span /></span></div>;

  const act = async (fn: () => Promise<unknown> | undefined) => {
    await fn();
    onChanged();
  };
  const active = catalog.models.find((m) => m.id === catalog.activeModel);

  return (
    <div className="cf-pane" style={{ paddingTop: 8 }}>
      <span className="cf-status">{t('models.status')}</span>
      <h3>{t('models.title')}</h3>
      <p className="lead">{t('models.body')}</p>

      <div className="cf-mock">
        <div className="cf-kpis">
          <div className="cf-kpi"><strong>{catalog.ramGB} GB</strong><span>{t('models.kpi.ram')}</span></div>
          <div className="cf-kpi"><strong>{gpuName(catalog)}</strong><span>{gpuSub(catalog)}</span></div>
          <div className="cf-kpi"><strong>{active?.label || '—'}</strong><span>{t('models.kpi.active')}</span></div>
        </div>
      </div>

      <div className="cf-mock">
        {catalog.models.map((m) => {
          const p = progress[m.id];
          const downloading = m.downloading || p?.state === 'downloading';
          const pct = downloading && p?.total ? Math.min(100, ((p.received || 0) / p.total) * 100) : 0;
          const isActive = catalog.activeModel === m.id;
          const failed = p?.state === 'error' && p.error && p.error !== 'aborted';
          return (
            <div key={m.id} className="cf-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 8, padding: '12px 14px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
                    <b style={{ fontSize: 14 }}>{m.label}</b>
                    <span className="sub">{m.tier}, {formatBytes(m.bytes)}</span>
                  </div>
                  <div style={{ display: 'flex', gap: 6, marginTop: 6, flexWrap: 'wrap', minHeight: 0 }}>
                    {isActive && <span className="cf-status plain">{t('models.active')}</span>}
                    {m.recommended && <span className="cf-status">{t('models.recommended')}</span>}
                    {m.fits !== 'ok' && <span className={`cf-status ${FIT[m.fits].cls}`}>{t(FIT[m.fits].key)}</span>}
                  </div>
                </div>

                <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                  {m.installed ? (
                    <>
                      {!isActive && <button type="button" className="cf-subtle" onClick={() => act(() => api?.brainSetActive(m.id))}>{t('models.use')}</button>}
                      <button type="button" className="cf-ghost" onClick={() => act(() => api?.brainDeleteModel(m.id))}>{t('models.delete')}</button>
                    </>
                  ) : downloading ? (
                    <button type="button" className="cf-ghost" onClick={() => act(() => api?.brainCancelDownload(m.id))}>{t('models.cancel')}</button>
                  ) : (
                    <button type="button" className={m.recommended ? 'cf-primary' : 'cf-subtle'} onClick={() => { api?.brainDownload(m.id); onChanged(); }}>
                      {m.partialBytes > 0
                        ? t('models.resume', { done: formatBytes(m.partialBytes), size: formatBytes(m.bytes) })
                        : t('models.download', { size: formatBytes(m.bytes) })}
                    </button>
                  )}
                </div>
              </div>

              {downloading && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <div className="cf-bar" style={{ flex: 1 }}><div style={{ width: `${pct}%` }} /></div>
                  <span className="sub" style={{ width: 40, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{pct.toFixed(0)}%</span>
                </div>
              )}
              {failed && <p className="cf-note warn">{t(`models.error.${p.error}`)}</p>}
            </div>
          );
        })}
      </div>

      <p className="cf-note" style={{ maxWidth: 560 }}>{t('models.source')}</p>
    </div>
  );
}
