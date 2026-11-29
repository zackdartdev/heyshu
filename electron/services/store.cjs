const fs = require('fs');
const path = require('path');
const os = require('os');
const { app } = require('electron');

const DEFAULT_DATA = {
  profile: {
    userName: 'Usuário',
    deviceLabel: 'Galaxy Book 6 Pro 16" • Core Ultra X7',
    xp: 120,
    level: 1,
  },
  shu: {
    name: 'Shu',
    tagline: 'Assistente Pessoal Inteligente',
    personality:
      'Você é a Shu, uma assistente pessoal brasileira inteligente, carismática, objetiva e levemente bem-humorada. Você vive na Dynamic Island de um Samsung Galaxy Book 6 Pro 16" (Intel Core Ultra X7). Responda em português do Brasil de forma concisa, natural e útil. Quando executar uma ação no PC, confirme de forma leve e clara.',
    bodyColor: '#0F172A',
    accentColor: '#38BDF8',
    eyeColor: '#38BDF8',
    visorStyle: 'cyber', // cyber | kawaii | minimal | aurora
    accessory: 'halo', // none | halo | headphones | cat-ears | crown | visor-cap | spark
    islandSize: 'medium', // small | medium | large
    animationsEnabled: true,
    blinkEnabled: true,
    eyeTrackingEnabled: true,
    soundEffectsEnabled: true,
    autoHideFullscreen: true,
    oledPureBlack: true,
    voiceEnabled: true,
    ttsEnabled: true,
    wakeWord: 'ei shu',
    startWithWindows: false,
    hotkeyToggle: 'Alt+Space',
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
      text: 'Galaxy Book 6 Pro 16" • Intel Core Ultra X7',
      category: 'setup',
      createdAt: new Date().toISOString(),
    },
    {
      id: 'm_2',
      text: 'Usa Notion para gerenciar projetos e cronograma',
      category: 'ferramentas',
      createdAt: new Date().toISOString(),
    },
    {
      id: 'm_3',
      text: 'A assistente principal se chama Shu e roda na Dynamic Island',
      category: 'shu',
      createdAt: new Date().toISOString(),
    },
    {
      id: 'm_4',
      text: 'Transfere arquivos e controla o PC direto pelo celular',
      category: 'rotina',
      createdAt: new Date().toISOString(),
    },
  ],
  chatHistory: [
    {
      id: 'c1',
      role: 'assistant',
      text: 'Oi! Eu sou a Shu ✨ Sua Dynamic Island nativa no Galaxy Book 6 Pro está ativa. Pode falar comigo, arrastar arquivos pra mim, conectar seu Notion ou escanear o QR Code no celular!',
      timestamp: new Date().toISOString(),
      provider: 'Shu Core',
    },
  ],
  clipboardHistory: [],
  transfers: [],
  mobile: {
    port: 47821,
    pin: String(Math.floor(1000 + Math.random() * 9000)),
    requirePin: false,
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
    this.transfersDir = path.join(os.homedir(), 'Downloads', 'ShuTransfers');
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
        this.data = this.deepMerge(structuredClone(DEFAULT_DATA), parsed);
      } else {
        this.data = structuredClone(DEFAULT_DATA);
        this.save();
      }
    } catch (err) {
      console.error('[Store] Failed to load store, resetting defaults:', err);
      this.data = structuredClone(DEFAULT_DATA);
      this.save();
    }
    return this.data;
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
      fs.writeFileSync(this.dataPath, JSON.stringify(this.data, null, 2), 'utf-8');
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
