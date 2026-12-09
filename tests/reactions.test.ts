import { describe, it, expect } from 'vitest';
import { REACTION_NAMES, REACTION_GROUPS } from '../src/reactions/catalog';
import { ENGINE_REACTIONS } from '../src/reactions/engine';
import { createReactionQueue, PENDING_TTL_MS } from '../src/reactions/queue';
import { reactionForVoice, reactionForMood, reactionForStats, reactionForTool } from '../src/reactions/events';

describe('reaction catalog', () => {
  it('has the 45 reactions of the site in 7 groups', () => {
    expect(REACTION_NAMES).toHaveLength(45);
    expect(new Set(REACTION_NAMES).size).toBe(45);
    expect(Object.keys(REACTION_GROUPS)).toEqual(['Pensando', 'Escutando', 'Concluído', 'Emoções', 'Energia', 'Sistema', 'Interação']);
    expect([...ENGINE_REACTIONS].sort()).toEqual([...REACTION_NAMES].sort());
  });
});

describe('reaction queue', () => {
  it('outlasts the 7 s timer toast, keeps only the latest and plays it once', () => {
    let t = 0;
    const q = createReactionQueue(() => t);
    q.hold('Feliz');
    q.hold('Timer acabou');
    t = 7000;
    expect(q.take()).toBe('Timer acabou');
    expect(q.take()).toBeNull();
  });

  it('drops a reaction that waited too long', () => {
    let t = 0;
    const q = createReactionQueue(() => t);
    q.hold('Feliz');
    t = PENDING_TTL_MS + 1;
    expect(q.take()).toBeNull();
  });
});

describe('event → reaction', () => {
  const valid = (r: string | null) => r === null || REACTION_NAMES.includes(r);

  it('maps voice states', () => {
    expect(reactionForVoice({ state: 'woke' })).toBe('Acordou');
    expect(reactionForVoice({ state: 'listening' })).toBe('Ouvindo');
    expect(reactionForVoice({ state: 'dictating' })).toBe('Ditando');
    expect(reactionForVoice({ state: 'thinking', text: 'oi' })).toBe('Pensando');
    expect(reactionForVoice({ state: 'idle', text: 'Olá, mundo.' })).toBe('Feito');
    expect(reactionForVoice({ state: 'idle', reply: 'São 10h.', mood: 'happy' })).toBe('Feliz');
    expect(reactionForVoice({ state: 'idle', reply: 'Feito.' })).toBe('Feito');
    expect(reactionForVoice({ state: 'idle', error: 'empty' })).toBe('Confusa');
    expect(reactionForVoice({ state: 'idle', error: 'mic' })).toBe('Erro');
    expect(reactionForVoice({ state: 'transcribing' })).toBe(null);
  });

  it('maps model moods and tools to existing reactions', () => {
    for (const m of ['happy', 'curious', 'surprised', 'sleepy', 'thinking', 'idle', 'unknown']) expect(valid(reactionForMood(m))).toBe(true);
    expect(reactionForMood('happy')).toBe('Feliz');
    expect(reactionForTool('add_task', true)).toBe('Tarefa criada');
    expect(reactionForTool('add_memory', true)).toBe('Anotado');
    expect(reactionForTool('media', true)).toBe('Tocando música');
    expect(reactionForTool('open_app', true)).toBe('Feito');
    expect(reactionForTool('open_app', false)).toBe('Erro');
  });

  it('battery crossing: fires once when dropping below 15%, and when the charger connects', () => {
    expect(reactionForStats({ battery: 14, charging: false }, { battery: 16, charging: false })).toBe('Bateria fraca');
    expect(reactionForStats({ battery: 13, charging: false }, { battery: 14, charging: false })).toBe(null);
    expect(reactionForStats({ battery: 40, charging: true }, { battery: 40, charging: false })).toBe('Carregando');
    expect(reactionForStats({ battery: 40, charging: true }, { battery: 40, charging: true })).toBe(null);
    expect(reactionForStats({ battery: 50 }, null)).toBe(null);
    expect(reactionForStats(null, { battery: 50 })).toBe(null);
  });
});
