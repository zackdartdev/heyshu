export type ShuMood =
  | 'idle'
  | 'listening'
  | 'thinking'
  | 'speaking'
  | 'happy'
  | 'focused'
  | 'curious'
  | 'sleepy'
  | 'surprised'
  | 'working';

export type ShuAccessory =
  | 'none'
  | 'halo'
  | 'headphones'
  | 'cat-ears'
  | 'crown'
  | 'visor-cap'
  | 'spark';

export type ShuVisorStyle = 'cyber' | 'kawaii' | 'minimal' | 'aurora';

export interface ShuConfig {
  theme?: 'amoled' | 'graphite' | 'light';
  language?: 'pt-BR' | 'en';
  reactionIntensity?: number;
  name: string;
  tagline: string;
  personality: string;
  bodyColor: string;
  accentColor: string;
  eyeColor: string;
  visorStyle: ShuVisorStyle;
  accessory: ShuAccessory;
  islandSize: 'small' | 'medium' | 'large';
  /** overlay: always visible over every app. reveal: hidden until the mouse nears the notch. */
  islandMode?: 'overlay' | 'reveal';
  wakeWordEnabled?: boolean;
  voice?: string | null;
  animationsEnabled: boolean;
  blinkEnabled: boolean;
  eyeTrackingEnabled: boolean;
  soundEffectsEnabled: boolean;
  autoHideFullscreen: boolean;
  oledPureBlack: boolean;
  voiceEnabled: boolean;
  ttsEnabled: boolean;
  wakeWord: string;
  startWithWindows: boolean;
  hotkeyToggle: string;
  hotkeyVoice: string;
}

export interface TaskItem {
  id: string;
  title: string;
  done: boolean;
  completedAt?: string;
  priority: 'low' | 'medium' | 'high';
  source: 'local' | 'notion' | 'mobile';
  due?: string;
  url?: string;
  notionId?: string;
  status?: string;
  createdAt: string;
}

export interface ScheduleItem {
  id: string;
  title: string;
  time: string;
  endTime?: string;
  category: string;
  color: string;
  done: boolean;
  notes?: string;
}

export interface HabitItem {
  id: string;
  title: string;
  doneToday: boolean;
  streak: number;
}

export interface MemoryItem {
  id: string;
  text: string;
  category: string;
  createdAt: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: string;
  provider?: string;
  latencyMs?: number;
}

export interface TransferItem {
  id: string;
  fileName: string;
  storedName: string;
  filePath: string;
  size: number;
  mime?: string;
  direction: 'phone-to-pc' | 'pc-to-phone';
  timestamp: string;
}

export interface RoutineItem {
  id: string;
  name: string;
  icon: string;
  description: string;
  actions: Array<{ type: string; value?: string | number; label?: string }>;
}

export interface CustomFunctionItem {
  id: string;
  name: string;
  trigger: string;
  actionType: 'url' | 'app';
  target: string;
}

export interface ClipboardItem {
  id: string;
  text: string;
  timestamp: string;
}

export interface StoreData {
  profile: {
    userName: string;
    deviceLabel: string;
    xp: number;
    level: number;
  };
  shu: ShuConfig;
  ai: {
    mode: 'auto' | 'manual' | 'local';
    selectedProvider: 'gemini' | 'groq' | 'openai' | 'claude' | 'ollama';
    providers: {
      gemini: { apiKey: string; model: string; enabled: boolean };
      groq: { apiKey: string; model: string; enabled: boolean };
      openai: { apiKey: string; model: string; enabled: boolean };
      claude: { apiKey: string; model: string; enabled: boolean };
      ollama: { endpoint: string; model: string; enabled: boolean };
    };
  };
  notion: {
    token: string;
    tasksDatabaseId: string;
    scheduleDatabaseId: string;
    connected: boolean;
    workspaceName: string;
    lastSync: string | null;
    cachedPages: Array<{ id: string; title: string; url: string; lastEdited?: string; status?: string }>;
  };
  tasks: TaskItem[];
  schedule: ScheduleItem[];
  reminders: Array<{ id: string; title: string; time: string; active: boolean }>;
  habits: HabitItem[];
  routines: RoutineItem[];
  customFunctions: CustomFunctionItem[];
  chats?: { id: string; title: string; updatedAt: string; messages: unknown[] }[];
  consent?: { version: string | null; acceptedAt: string | null; mic: boolean };
  memories: MemoryItem[];
  chatHistory: ChatMessage[];
  clipboardHistory: ClipboardItem[];
  transfers: TransferItem[];
  mobile: {
    port: number;
    devices: { id: string; name: string; createdAt: string; lastSeen: string }[];
    remoteUrl: string;
  };
}

export interface SystemStats {
  cpuModel: string;
  cpuCores: number;
  cpuPercent: number;
  memUsedGB: number;
  memTotalGB: number;
  memPercent: number;
  disk: { freeGB: number; totalGB: number; usedPercent: number };
  battery: { percent: number; charging: boolean };
  uptimeHours: number;
  hostname: string;
}

export interface MediaInfo {
  hasMedia: boolean;
  title: string;
  artist: string;
  album: string;
  app: string;
  isPlaying: boolean;
}

export interface DiagnosticProgress {
  percent: number;
  currentStep: number;
  statusText: string;
  steps: Array<{
    id: string;
    label: string;
    detail: string;
    status: 'pending' | 'active' | 'done';
  }>;
  report?: {
    score: number;
    findings: string[];
    summary: string;
  };
}

export interface MobileConnectionInfo {
  ip: string;
  port: number;
  url: string;
  remoteUrl: string;
  qrDataUrl: string;
  pairingExpiresAt?: number;
  devices?: { id: string; name: string; createdAt: string; lastSeen: string }[];
  connectedClients: number;
  transfersDir: string;
}

export type ModelFit = 'ok' | 'tight' | 'too-big';

export interface ModelEntry {
  id: string;
  tier: string;
  label: string;
  bytes: number;
  installed: boolean;
  partialBytes: number;
  downloading: boolean;
  fits: ModelFit;
  recommended: boolean;
}

export interface BrainCatalog {
  ramGB: number;
  vramGB: number;
  gpu: string | false | null;
  activeModel: string | null;
  recommended: string;
  models: ModelEntry[];
}

export interface BrainProgress {
  id: string;
  received?: number;
  total?: number;
  state: 'downloading' | 'done' | 'cancelled' | 'error';
  error?: 'checksum' | 'network' | 'disk' | 'aborted';
}

export interface ToolCall {
  name: string;
  args: Record<string, unknown>;
  result: { ok: boolean; result?: string; error?: string };
}

export interface ShuChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: string;
  thought?: string;
  tools?: ToolCall[];
  model?: string;
  mood?: string;
  aborted?: boolean;
  unverified?: boolean;
  latencyMs?: number;
}

export interface ShuChatSummary {
  id: string;
  title: string;
  updatedAt: string;
  model: string | null;
}

export interface ShuChatThread extends ShuChatSummary {
  think: boolean;
  createdAt: string;
  messages: ShuChatMessage[];
}

export interface ChatStreamEvent {
  chatId: string;
  requestId: string;
  kind: 'start' | 'token' | 'thought' | 'tool' | 'done' | 'error';
  text?: string;
  tool?: ToolCall;
  message?: ShuChatMessage;
  userMessage?: ShuChatMessage;
  model?: string;
}

export interface McpServerStatus {
  id: string;
  name: string;
  transport: 'stdio' | 'http';
  target: string;
  enabled: boolean;
  hasToken: boolean;
  state: 'off' | 'connecting' | 'on' | 'error';
  error: string | null;
  tools: { name: string; description: string; enabled: boolean; ask: boolean }[];
}

export interface IntegrationsStatus {
  folders: { id: string; path: string }[];
  mcp: McpServerStatus[];
  google: { available: boolean; connected: boolean };
}

export type ReportType = 'today' | 'week' | 'pc';

export interface ReportSummary {
  id: string;
  type: ReportType;
  title: string;
  createdAt: string;
}

export interface VoiceStatus {
  ramGB: number;
  asr: string;
  voice: string;
  voices: { id: string; label: string; installed: boolean; bytes: number }[];
  models: Record<string, boolean>;
  sizes: Record<string, number>;
  ready: { asr: boolean; wake: boolean; vad: boolean; tts: boolean };
  downloading: boolean;
  hook: boolean;
}

declare global {
  interface Window {
    shuAPI?: {
      setIgnoreMouseEvents: (ignore: boolean) => void;
      setIslandShape: (rect: { x: number; y: number; width: number; height: number; radius?: number; ears?: number; hidden?: boolean }) => void;
      openStudio: (section?: string) => void;
      closeStudio: () => void;
      minimizeStudio: () => void;
      maximizeStudio: () => void;
      expandIsland: (expanded: boolean) => void;
      getStore: () => Promise<StoreData>;
      updateSection: (section: string, patch: unknown) => Promise<unknown>;
      setStartup: (enabled: boolean) => Promise<{ ok: boolean }>;
      askShu: (text: string) => Promise<ChatMessage & { mood?: ShuMood }>;
      testAi: (provider: string, prompt?: string) => Promise<ChatMessage>;
      notionTest: (token: string) => Promise<{ ok: boolean; workspaceName?: string; databases?: Array<{ id: string; title: string }>; pages?: Array<{ id: string; title: string; url: string }>; error?: string }>;
      notionSync: () => Promise<{ ok: boolean; error?: string; databases?: Array<{ id: string; title: string }> }>;
      notionCreate: (payload: { title: string; databaseId?: string; due?: string }) => Promise<{ ok: boolean; error?: string }>;
      getSystemStats: () => Promise<SystemStats>;
      runDiagnostic: () => Promise<unknown>;
      cleanTemp: () => Promise<{ removed: number; freedMB: number }>;
      captureScreenshot: () => Promise<{ ok: boolean; fileName?: string; filePath?: string }>;
      openApp: (target: string) => Promise<{ ok: boolean }>;
      showDesktop: () => Promise<{ ok: boolean }>;
      lockScreen: () => Promise<{ ok: boolean }>;
      openPath: (p: string) => Promise<string>;
      pickFiles: () => Promise<TransferItem[]>;
      getNowPlaying: () => Promise<MediaInfo>;
      mediaKey: (action: 'playpause' | 'next' | 'prev' | 'mute') => Promise<{ ok: boolean }>;
      getVolume: () => Promise<number>;
      setVolume: (level: number) => Promise<{ ok: boolean; volume: number }>;
      copyText: (text: string) => Promise<{ ok: boolean }>;
      getMobileInfo: () => Promise<MobileConnectionInfo>;
      newMobileQr: () => Promise<MobileConnectionInfo>;
      getMobileDevices: () => Promise<{ id: string; name: string; createdAt: string; lastSeen: string }[]>;
      revokeMobileDevice: (deviceId: string) => Promise<{ ok: boolean }>;
      sendFileToPhone: (filePath: string) => Promise<{ ok: boolean; entry?: TransferItem; error?: string }>;
      getPathForFile: (file: File) => string;
      openTransfersFolder: () => Promise<string>;
      runRoutine: (routineId: string) => Promise<{ ok: boolean }>;
      sendPcm: (samples: Float32Array) => void;
      voiceMicError: (message: string) => void;
      voiceCommand: () => Promise<boolean>;
      voiceSpeak: (text: string) => Promise<void>;
      voiceStatus: () => Promise<VoiceStatus>;
      voiceDownload: (ids: string[]) => Promise<{ ok: boolean; error?: string }>;
      voiceCancelDownload: () => Promise<{ ok: boolean }>;
      voiceApplySettings: () => Promise<{ ok: boolean; wake: boolean }>;
      integrationsStatus: () => Promise<IntegrationsStatus>;
      integrationsAction: (action: string, arg?: unknown) => Promise<{ ok: boolean; cancelled?: boolean; error?: string }>;
      reportsList: () => Promise<ReportSummary[]>;
      reportsRead: (id: string) => Promise<{ id: string; markdown: string } | null>;
      reportsCreate: (type: ReportType) => Promise<{ ok: boolean; id?: string; written?: boolean; error?: string }>;
      reportsRemove: (id: string) => Promise<{ ok: boolean }>;
      reportsExport: (payload: { id: string; html: string }) => Promise<{ ok: boolean; cancelled?: boolean; path?: string; error?: string }>;
      privacyExport: () => Promise<{ ok: boolean; cancelled?: boolean; path?: string }>;
      privacyDeleteAll: () => Promise<{ ok: boolean; cancelled?: boolean }>;
      openChat: () => void;
      reactOnIsland: (name: string) => void;
      chatWindow: (action: 'close' | 'minimize' | 'maximize') => void;
      brainCatalog: () => Promise<BrainCatalog>;
      brainDownload: (id: string) => Promise<{ ok: boolean; error?: string }>;
      brainCancelDownload: (id: string) => Promise<{ ok: boolean }>;
      brainDeleteModel: (id: string) => Promise<{ ok: boolean; error?: string }>;
      brainSetActive: (id: string) => Promise<{ ok: boolean; error?: string }>;
      chatList: () => Promise<ShuChatSummary[]>;
      chatGet: (id: string) => Promise<ShuChatThread | null>;
      chatCreate: (opts?: { model?: string; think?: boolean }) => Promise<ShuChatThread>;
      chatDelete: (id: string) => Promise<{ ok: boolean }>;
      chatSetModel: (chatId: string, model: string) => Promise<{ ok: boolean }>;
      chatSend: (payload: { chatId: string; text: string; think: boolean; attachments?: { name: string; text: string }[] }) => Promise<{ ok: boolean; error?: string; requestId?: string }>;
      chatAbort: (requestId: string) => Promise<{ ok: boolean }>;
      on: (channel: string, callback: (data: any) => void) => () => void;
    };
  }
}
