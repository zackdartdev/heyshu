import { THEMES, isThemeName, type ThemeName, type TokenName } from './tokens';

const cssVar = (token: TokenName) => `--shu-${token.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase())}`;

/**
 * Returns the CSS custom properties for a theme, e.g. { '--shu-surface0': '#000000', '--shu-text-muted': ... }.
 * The user's eye colour only colours the eyes (`--shu-eye`, `--shu-eye-glow`), as on the site;
 * buttons and highlights keep the theme accent.
 */
export function themeVars(name: ThemeName, eyeColor?: string): Record<string, string> {
  const t = THEMES[name];
  const vars: Record<string, string> = {};
  for (const key of Object.keys(t) as TokenName[]) vars[cssVar(key)] = t[key];
  const eye = eyeColor && /^#[0-9a-f]{6}$/i.test(eyeColor) ? eyeColor.toUpperCase() : '#FFFFFF';
  vars['--shu-eye'] = eye;
  vars['--shu-eye-glow'] = `${eye}73`;
  return vars;
}

/** Applies a theme to the document root. Unknown names fall back to AMOLED. */
export function applyTheme(name: unknown, eyeColor?: string, root: HTMLElement = document.documentElement): ThemeName {
  const theme: ThemeName = isThemeName(name) ? name : 'amoled';
  for (const [k, v] of Object.entries(themeVars(theme, eyeColor))) root.style.setProperty(k, v);
  root.dataset.theme = theme;
  root.style.colorScheme = theme === 'light' ? 'light' : 'dark';
  return theme;
}
