/** Which reaction a real app event plays (spec §8.1). Pure functions, unit-tested. */

export interface VoiceEvent {
  state: string;
  text?: string;
  reply?: string;
  mood?: string;
  error?: string;
}

const MOODS: Record<string, string> = {
  happy: 'Feliz',
  curious: 'Curiosa',
  surprised: 'Surpresa',
  sleepy: 'Sonolenta',
  thinking: 'Pensando',
  focused: 'Modo foco',
  working: 'Processando',
};

export function reactionForMood(mood?: string): string | null {
  return (mood && MOODS[mood]) || null;
}

export function reactionForVoice(ev: VoiceEvent): string | null {
  switch (ev.state) {
    case 'woke':
      return 'Acordou';
    case 'listening':
      return 'Ouvindo';
    case 'dictating':
      return 'Ditando';
    case 'thinking':
      return 'Pensando';
    case 'idle':
      if (ev.error) return ev.error === 'empty' ? 'Confusa' : 'Erro';
      if (ev.reply) return ev.mood && ev.mood !== 'happy' ? reactionForMood(ev.mood) || 'Feito' : ev.mood === 'happy' ? 'Feliz' : 'Feito';
      if (ev.text) return 'Feito';
      return null;
    default:
      return null;
  }
}

const TOOLS: Record<string, string> = {
  add_task: 'Tarefa criada',
  add_memory: 'Anotado',
  media: 'Tocando música',
  start_timer: 'Feito',
  screenshot: 'Feito',
  lock_screen: 'Dormindo',
  show_desktop: 'Olhar de lado',
};

export function reactionForTool(name: string, ok: boolean): string {
  if (!ok) return 'Erro';
  return TOOLS[name] || 'Feito';
}

export interface BatteryState {
  battery?: number;
  charging?: boolean;
}

/** Fires only on transitions, never on every poll. */
export function reactionForStats(now: BatteryState | null, prev: BatteryState | null): string | null {
  if (!now || !prev || typeof now.battery !== 'number' || typeof prev.battery !== 'number') return null;
  if (now.charging && !prev.charging) return 'Carregando';
  if (!now.charging && now.battery < 15 && prev.battery >= 15) return 'Bateria fraca';
  return null;
}
