import React, { useEffect, useState } from 'react';
import { DynamicIsland } from './components/DynamicIsland';
import { ShuStudio } from './components/ShuStudio';
import { ShuChat } from './chat/ShuChat';

export default function App() {
  const [route, setRoute] = useState(() => window.location.hash || '#/island');

  useEffect(() => {
    const onHash = () => setRoute(window.location.hash || '#/island');
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  if (route.startsWith('#/chat')) {
    return <ShuChat />;
  }

  if (route.startsWith('#/studio')) {
    return <ShuStudio />;
  }

  return <DynamicIsland />;
}
