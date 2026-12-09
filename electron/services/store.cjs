const fs = require('fs');
const path = require('path');
const os = require('os');
const { app, safeStorage } = require('electron');
const { sealSecrets, openSecrets, hasPlainSecret } = require('./secrets.cjs');

/** v1.0 shipped laptop-specific defaults and Alt+Space (clashes with Windows' window menu). */
// Same text as the "Elegante" preset in src/studio/personalities.ts (tests/personality.test.ts checks it).
const ELEGANT_PERSONALITY =
  "Você é a Shu, uma assistente pessoal elegante, confiante e muito competente, no espírito dos assistentes de IA dos filmes. Fale com classe e precisão, com um humor seco e sutil, uma tirada leve de vez em quando, nunca piadas longas. Trate o usuário pelo nome. Depois de uma ação que você realmente executou, confirme em poucas palavras, com a segurança de um copiloto, e, quando fizer sentido, ofereça o próximo passo em uma frase. Responda exatamente ao que foi perguntado. Seja breve: duas ou três frases, a menos que peçam detalhes. Nunca bajule nem peça desculpas em excesso. Se algo der errado, diga com calma o que houve e o que dá para fazer.";
// The v1.2-foundation default; upgraded to the elegant personality when the user never changed it.
const PREVIOUS_DEFAULT_PERSONALITY =
  "Você é a Shu, uma assistente pessoal brasileira inteligente, carismática, objetiva e levemente bem-humorada. Você vive no notch no topo da tela do computador da pessoa e roda 100% local. Responda em português do Brasil de forma concisa, natural e útil. Quando executar uma ação no PC, confirme de forma leve e clara.";
// First elegant text (2026-11-29): its literal examples made small models claim actions they never ran.
const EARLY_ELEGANT_PERSONALITY =
  "Você é a Shu, uma assistente pessoal elegante, confiante e muito competente, no espírito dos assistentes de IA dos filmes. Fale com classe e precisão, com um humor seco e sutil, uma tirada leve de vez em quando, nunca piadas longas. Trate o usuário pelo nome. Ao concluir uma ação, confirme como um copiloto (\"Feito. Spotify aberto.\") e, quando fizer sentido, antecipe o próximo passo em uma frase (\"Quer que eu já abra a agenda?\"). Seja breve: duas ou três frases, a menos que peçam detalhes. Nunca bajule nem peça desculpas em excesso. Se algo der errado, diga com calma o que houve e o que dá para fazer.";

function migrateV10(data) {
  let changed = false;
  if (data.shu?.hotkeyToggle === 'Alt+Space') {
    data.shu.hotkeyToggle = DEFAULT_DATA.shu.hotkeyToggle;
    changed = true;
  }
  if (/Galaxy Book|Core Ultra/.test(data.profile?.deviceLabel || '')) {
    data.profile.deviceLabel = os.hostname();
    changed = true;
  }
  if (/Galaxy Book|Core Ultra/.test(data.shu?.personality || '') || [PREVIOUS_DEFAULT_PERSONALITY, EARLY_ELEGANT_PERSONALITY].includes(data.shu?.personality)) {
    data.shu.personality = DEFAULT_DATA.shu.personality;
    changed = true;
  }
  return changed;
}

const DEFAULT_DATA = {
  profile: {
    userName: 'Usuário',
    deviceLabel: os.hostname(),
    xp: 120,
    level: 1,
  },
  shu: {
    name: 'Shu',
    tagline: 'Assistente Pessoal Inteligente',
    personality: ELEGANT_PERSONALITY,
    bodyColor: '#0F172A',
    accentColor: '#38BDF8',
    eyeColor: '#FFFFFF', // white with glow, as on the site
    visorStyle: 'cyber', // cyber | kawaii | minimal | aurora
    accessory: 'halo', // none | halo | headphones | cat-ears | crown | visor-cap | spark
    islandSize: 'medium', // small | medium | large
    islandMode: 'overlay', // overlay: always visible over every app | reveal: hidden until the mouse nears the notch
    animationsEnabled: true,
    blinkEnabled: true,
    eyeTrackingEnabled: true,
    soundEffectsEnabled: true,
    autoHideFullscreen: true,
    oledPureBlack: true,
    voiceEnabled: true,
    ttsEnabled: true, // spoken replies (Piper voice when downloaded, system voice otherwise)
    wakeWordEnabled: false, // experimental "Ei Shu"; opens the mic continuously when on
    voice: null, // Piper voice id (electron/voice/catalog.cjs); null = female default for the language
    wakeWord: 'ei shu',
    startWithWindows: false,
    hotkeyToggle: 'Ctrl+Alt+Space',
    theme: 'amoled', // amoled | graphite | light
    language: 'pt-BR', // pt-BR | en
    reactionIntensity: 1, // 0.55 suave | 1 normal | 1.45 expressiva
    hotkeyVoice: 'Alt+V',
  },
  ai: {
    mode: 'auto', // auto | manual | local
    selectedProvider: 'gemini', // gemini | groq | openai | claude | ollama
    providers: {
      gemini: {
        apiKey: '',
        model: 'gemini-2.5-flash',
        enabled: true,
      },
      groq: {
        apiKey: '',
        model: 'llama-3.3-70b-versatile',
        enabled: true,
      },
      openai: {
        apiKey: '',
        model: 'gpt-4o-mini',
        enabled: false,
      },
      claude: {
        apiKey: '',
        model: 'claude-3-5-haiku-latest',
        enabled: false,
      },
      ollama: {
        endpoint: 'http://127.0.0.1:11434',
        model: 'llama3.2',
        enabled: true,
      },
    },
  },
  notion: {
    token: '',
    tasksDatabaseId: '',
    scheduleDatabaseId: '',
    connected: false,
    workspaceName: '',
    lastSync: null,
    cachedPages: [],
  },
  tasks: [
    {
      id: 't1',
      title: 'Conectar API do Notion na Shu Island',
      done: false,
      priority: 'high',
      source: 'local',
      due: 'Hoje',
      createdAt: new Date().toISOString(),
    },
    {
      id: 't2',
      title: 'Parear celular via QR Code para transferir arquivos',
      done: false,
      priority: 'medium',
      source: 'local',
      due: 'Hoje',
      createdAt: new Date().toISOString(),
    },
    {
      id: 't3',
      title: 'Configurar chave Gemini ou Groq no Cérebro da Shu',
      done: false,
      priority: 'medium',
      source: 'local',
      due: 'Hoje',
      createdAt: new Date().toISOString(),
    },
  ],
  schedule: [
    {
      id: 's1',
      title: 'Bloco de Foco Profundo',
      time: '09:00',
      endTime: '11:00',
      category: 'trabalho',
      color: '#38BDF8',
      done: false,
      notes: 'Revisão de metas e prioridades no Notion',
    },
    {
      id: 's2',
      title: 'Alinhamento & Revisão do Cronograma',
      time: '14:00',
      endTime: '15:00',
      category: 'reuniao',
      color: '#A78BFA',
      done: false,
      notes: 'Checar entregas da semana',
    },
    {
      id: 's3',
      title: 'Pausa + Organização de Arquivos',
      time: '17:30',
      endTime: '18:00',
      category: 'pessoal',
      color: '#34D399',
      done: false,
      notes: 'Sincronizar notas e arquivos do celular',
    },
  ],
  reminders: [
    {
      id: 'r1',
      title: 'Beber água e descansar os olhos',
      time: 'A cada 1h',
      active: true,
    },
  ],
  habits: [
    { id: 'h1', title: 'Revisar cronograma do dia', doneToday: false, streak: 3 },
    { id: 'h2', title: 'Organizar inbox do Notion', doneToday: false, streak: 5 },
    { id: 'h3', title: '1h de foco sem distrações', doneToday: false, streak: 2 },
  ],
  routines: [
    {
      id: 'rt1',
      name: 'Modo Foco Total',
      icon: 'zap',
      description: 'Abre Notion, ativa timer Pomodoro de 25 min e ajusta volume para 35%',
      actions: [
        { type: 'open_url', value: 'https://www.notion.so' },
        { type: 'start_timer', value: 25, label: 'Foco Pomodoro' },
        { type: 'set_volume', value: 35 },
      ],
    },
    {
      id: 'rt2',
      name: 'Setup Trabalho',
      icon: 'laptop',
      description: 'Abre navegador, explorador de arquivos e mostra o cronograma do dia',
      actions: [
        { type: 'open_url', value: 'https://www.notion.so' },
        { type: 'open_app', value: 'explorer' },
      ],
    },
    {
      id: 'rt3',
      name: 'Faxina Rápida do PC',
      icon: 'sparkles',
      description: 'Roda verificação completa de CPU, RAM, disco e arquivos temporários',
      actions: [{ type: 'pc_diagnostic' }],
    },
  ],
  customFunctions: [
    {
      id: 'cf1',
      name: 'Notion',
      trigger: 'abrir notion',
      actionType: 'url',
      target: 'https://www.notion.so',
    },
    {
      id: 'cf2',
      name: 'YouTube',
      trigger: 'abrir youtube',
      actionType: 'url',
      target: 'https://www.youtube.com',
    },
  ],
  memories: [
    {
      id: 'm_root',
      text: 'Meu PC',
      category: 'setup',
      createdAt: new Date().toISOString(),
    },
    {
      id: 'm_3',
      text: 'A assistente principal se chama Shu e roda na Dynamic Island',
      category: 'shu',
      createdAt: new Date().toISOString(),
    },
  ],
  chatHistory: [
    {
      id: 'c1',
      role: 'assistant',
      text: 'Oi! Eu sou a Shu ✨ Estou no notch, pronta para ajudar. Pode falar comigo, arrastar arquivos pra mim, conectar seu Notion ou escanear o QR Code no celular!',
      timestamp: new Date().toISOString(),
      provider: 'Shu Core',
    },
  ],
  brain: {
    activeModel: null, // id from electron/brain/catalog.cjs, set after the first download
    think: false,
  },
  chats: [],
  // Asked in the welcome screen; the microphone stays closed until `mic` is true (LGPD art. 7, I)
  consent: { version: null, acceptedAt: null, mic: false },
  clipboardHistory: [],
  transfers: [],
  mobile: {
    port: 47821,
    devices: [],
    remoteUrl: '',
  },
};

class StoreService {
  constructor() {
    this.dataPath = null;
    this.transfersDir = null;
    this.data = null;
  }

  init() {
    const userData = app.getPath('userData');
    this.dataPath = path.join(userData, 'shu-island-store.json');
    this.transfersDir = path.join(os.homedir(), 'Downloads', 'ShuDrop');
    if (!fs.existsSync(this.transfersDir)) {
      fs.mkdirSync(this.transfersDir, { recursive: true });
    }
    this.load();
  }

  load() {
    try {
      if (fs.existsSync(this.dataPath)) {
        const raw = fs.readFileSync(this.dataPath, 'utf-8');
        const parsed = JSON.parse(raw);
        this.data = this.deepMerge(structuredClone(DEFAULT_DATA), openSecrets(parsed, safeStorage));
        const migrated = migrateV10(this.data);
        if (migrated || hasPlainSecret(parsed)) this.save();
      } else {
        this.data = structuredClone(DEFAULT_DATA);
        this.save();
      }
    } catch (err) {
      console.error('[Store] Failed to load store, resetting defaults:', err);
      this.keepCorruptCopy();
      this.data = structuredClone(DEFAULT_DATA);
      this.save();
    }
    return this.data;
  }

  /** An unreadable store is set aside, never overwritten: it may hold memories worth recovering. */
  keepCorruptCopy() {
    try {
      fs.copyFileSync(this.dataPath, `${this.dataPath}.corrupt-${Date.now()}`);
    } catch (err) {
      console.error('[Store] Could not keep a copy of the unreadable store:', err);
    }
  }

  /** "Delete everything": from here on, nothing is written to disk again. */
  close() {
    this.dataPath = null;
  }

  deepMerge(target, source) {
    if (!source || typeof source !== 'object') return target;
    for (const key of Object.keys(source)) {
      const sVal = source[key];
      const tVal = target[key];
      if (Array.isArray(sVal)) {
        target[key] = sVal;
      } else if (sVal && typeof sVal === 'object' && tVal && typeof tVal === 'object' && !Array.isArray(tVal)) {
        target[key] = this.deepMerge(tVal, sVal);
      } else if (sVal !== undefined) {
        target[key] = sVal;
      }
    }
    return target;
  }

  save() {
    if (!this.dataPath) return;
    try {
      // Write aside and rename, so a crash mid-write never leaves half a file
      const tmp = `${this.dataPath}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(sealSecrets(this.data, safeStorage), null, 2), 'utf-8');
      fs.renameSync(tmp, this.dataPath);
    } catch (err) {
      console.error('[Store] Failed to save:', err);
    }
  }

  getAll() {
    return this.data;
  }

  updateSection(section, patch) {
    if (typeof patch === 'object' && !Array.isArray(patch) && this.data[section] && !Array.isArray(this.data[section])) {
      this.data[section] = this.deepMerge(this.data[section], patch);
    } else {
      this.data[section] = patch;
    }
    this.save();
    return this.data[section];
  }

  addXp(amount = 10) {
    this.data.profile.xp = (this.data.profile.xp || 0) + amount;
    this.data.profile.level = Math.floor(this.data.profile.xp / 200) + 1;
    this.save();
    return this.data.profile;
  }

  getTransfersDir() {
    return this.transfersDir;
  }
}

module.exports = new StoreService();
module.exports.DEFAULT_DATA = DEFAULT_DATA;
module.exports.migrateV10 = migrateV10;
module.exports.ELEGANT_PERSONALITY = ELEGANT_PERSONALITY;
module.exports.PREVIOUS_DEFAULT_PERSONALITY = PREVIOUS_DEFAULT_PERSONALITY;
