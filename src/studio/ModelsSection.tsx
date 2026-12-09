import { useCallback, useEffect, useState } from 'react';
import { ModelsPanel } from '../chat/ModelsPanel';
import type { BrainCatalog, BrainProgress } from '../types';

/** The model list of Shu Chat, inside ShuStudio. */
export function ModelsSection() {
  const [catalog, setCatalog] = useState<BrainCatalog | null>(null);
  const [progress, setProgress] = useState<Record<string, BrainProgress>>({});
  const refresh = useCallback(() => {
    window.shuAPI?.brainCatalog().then(setCatalog);
  }, []);

  useEffect(() => {
    refresh();
    return window.shuAPI?.on('brain-progress', (p: BrainProgress) => {
      setProgress((prev) => ({ ...prev, [p.id]: p }));
      if (p.state !== 'downloading') refresh();
    });
  }, [refresh]);

  return <ModelsPanel catalog={catalog} progress={progress} onChanged={refresh} />;
}
