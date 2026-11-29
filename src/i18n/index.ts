import { ptBR, type MessageKey } from './pt-BR';
import { en } from './en';

export type Lang = 'pt-BR' | 'en';
export type { MessageKey };

const DICTS: Record<Lang, Record<string, string>> = { 'pt-BR': ptBR, en };
let current: Lang = 'pt-BR';

export function setLang(lang: unknown): Lang {
  current = lang === 'en' ? 'en' : 'pt-BR';
  return current;
}

export const getLang = (): Lang => current;

/** Translates a key, filling {placeholders}. Falls back to PT-BR, then to the key itself. */
export function t(key: MessageKey | string, vars?: Record<string, string | number>): string {
  const template = DICTS[current][key] ?? DICTS['pt-BR'][key] ?? key;
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (m, name) => (name in vars ? String(vars[name]) : m));
}
