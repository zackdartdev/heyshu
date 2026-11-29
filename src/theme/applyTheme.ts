import { THEMES, isThemeName, type ThemeName, type TokenName } from './tokens';

const cssVar = (token: TokenName) => `--shu-${token.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase())}`;

/** Returns the CSS custom properties for a theme, e.g. { '--shu-surface0': '#000000', '--shu-text-muted': ... }. */
export function themeVars(name: ThemeName, accent?: string): Record<string, string> {
  const t = THEMES[name];
  const vars: Record<string, string> = {};
  for (const key of Object.keys(t) as TokenName[]) vars[cssVar(key)] = t[key];
  if (accent && /^#[0-9a-f]{6}$/i.test(accent)) vars[cssVar('accent')] = accent;
  return vars;
}

/** Applies a theme to the document root. Unknown names fall back to AMOLED. */
export function applyTheme(name: unknown, accent?: string, root: HTMLElement = document.documentElement): ThemeName {
  const theme: ThemeName = isThemeName(name) ? name : 'amoled';
  for (const [k, v] of Object.entries(themeVars(theme, accent))) root.style.setProperty(k, v);
  root.dataset.theme = theme;
  root.style.colorScheme = theme === 'light' ? 'light' : 'dark';
  return theme;
}
