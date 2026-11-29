import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';
import { applyTheme } from './theme/applyTheme';

// Theme first, so the first frame is already the right black
applyTheme('amoled');
const api = (window as any).shuAPI;
if (api?.getStore) {
  api.getStore().then((d: any) => applyTheme(d?.shu?.theme, d?.shu?.eyeColor)).catch(() => {});
  api.on?.('store-updated', (d: any) => applyTheme(d?.shu?.theme, d?.shu?.eyeColor));
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
