import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import '@fontsource/inter/400.css';
import '@fontsource/inter/500.css';
import '@fontsource/inter/600.css';
import '@fontsource/inter/700.css';
import '@fontsource/plus-jakarta-sans/600.css';
import '@fontsource/plus-jakarta-sans/700.css';
import '@fontsource/plus-jakarta-sans/800.css';
import '@fontsource/jetbrains-mono/400.css';
import '@fontsource/jetbrains-mono/500.css';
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
