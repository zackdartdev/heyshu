import { formatBytes } from '../components/IslandPanels';
import type { MobileConnectionInfo, StoreData } from '../types';

interface Props {
  store: StoreData;
  info: MobileConnectionInfo | null;
  setInfo: (info: MobileConnectionInfo) => void;
  update: (section: string, patch: unknown) => Promise<void>;
}

export function MobileSection({ store, info, setInfo, update }: Props) {
  const count = info?.connectedClients || 0;
  const revoke = async (id: string) => {
    await window.shuAPI?.revokeMobileDevice(id);
    window.shuAPI?.getMobileInfo().then(setInfo);
  };

  return (
    <div className="cf-pane">
      <span className={`cf-status ${count ? '' : 'plain'}`}>{count ? `${count} conectado` : 'Nenhum celular conectado'}</span>
      <h3>ShuDrop e celular</h3>
      <p className="lead">Aponte a câmera do celular para o código, no mesmo Wi-Fi. Dá para trocar arquivos e controlar o PC, sem instalar nada.</p>

      <div className="cf-mock" style={{ flexDirection: 'row', alignItems: 'center', gap: 24, padding: 20 }}>
        {info?.qrDataUrl && <img src={info.qrDataUrl} alt="Código QR para conectar o celular" style={{ width: 176, height: 176, borderRadius: 14 }} />}
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 10, minWidth: 0 }}>
          <span className="sub" style={{ overflowWrap: 'anywhere' }}>{info?.url}</span>
          <p className="cf-note">O código vale 5 minutos e conecta um celular.</p>
          <button type="button" className="cf-subtle" onClick={() => window.shuAPI?.newMobileQr().then(setInfo)}>Gerar outro código</button>
        </div>
      </div>

      <div className="cf-mock">
        {(info?.devices || []).map((d) => (
          <div key={d.id} className="cf-row"><b>{d.name}</b><button type="button" className="cf-ghost" onClick={() => revoke(d.id)}>Remover acesso</button></div>
        ))}
        <div className="cf-row">
          <div style={{ minWidth: 0 }}><b>Enviar para o celular</b><div className="sub" style={{ overflowWrap: 'anywhere' }}>O que chega fica em {info?.transfersDir}</div></div>
          <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
            <button type="button" className="cf-ghost" onClick={() => window.shuAPI?.openTransfersFolder()}>Abrir pasta</button>
            <button type="button" className="cf-primary" onClick={() => window.shuAPI?.pickFiles()}>Escolher arquivos</button>
          </div>
        </div>
        <label className="cf-row">
          <div><b>Usar fora do Wi-Fi</b><div className="sub">Opcional. Endereço do seu túnel (Cloudflare ou Tailscale) para a porta {info?.port || 47821}.</div></div>
          <input className="studio-input" style={{ width: 240 }} placeholder="https://…" defaultValue={store.mobile.remoteUrl || ''} onBlur={(e) => update('mobile', { remoteUrl: e.target.value.trim() })} />
        </label>
      </div>

      {store.transfers.length > 0 && (
        <div className="cf-mock">
          {store.transfers.slice(0, 20).map((t) => (
            <button key={t.id} type="button" className="cf-row" onClick={() => window.shuAPI?.openPath(t.filePath)}><b style={{ overflowWrap: 'anywhere' }}>{t.fileName}</b><span className="sub" style={{ flexShrink: 0 }}>{formatBytes(t.size)}</span></button>
          ))}
        </div>
      )}
    </div>
  );
}
