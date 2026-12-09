import type { StoreData } from '../types';

export function SystemSection({ store, update }: { store: StoreData; update: (section: string, patch: unknown) => Promise<void> }) {
  const { autoHideFullscreen, startWithWindows } = store.shu;
  const rows = [
    ['Abrir junto com o computador', 'A Shu aparece assim que você entra.', !!startWithWindows, () => window.shuAPI?.setStartup(!startWithWindows)],
    ['Sair da frente em tela cheia', 'Em vídeos e jogos, a ilha se recolhe. Passe o mouse no topo para ela voltar.', autoHideFullscreen !== false, () => update('shu', { autoHideFullscreen: autoHideFullscreen === false })],
  ] as const;

  return (
    <div className="cf-pane">
      <h3>Sistema</h3>
      <p className="lead">Como a Shu convive com o resto do computador.</p>
      <div className="cf-mock">
        {rows.map(([title, hint, on, toggle]) => (
          <div key={title} className="cf-row">
            <div><b>{title}</b><div className="sub">{hint}</div></div>
            <button type="button" role="switch" aria-checked={on} aria-label={title} className="switch" onClick={() => toggle()} />
          </div>
        ))}
      </div>
    </div>
  );
}
