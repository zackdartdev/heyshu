import { describe, it, expect } from 'vitest';
import { THEMES } from '../src/theme/tokens';
import { themeVars } from '../src/theme/applyTheme';

describe('theme tokens', () => {
  it('every theme defines every token', () => {
    const keys = Object.keys(THEMES.amoled).sort();
    for (const t of Object.values(THEMES)) expect(Object.keys(t).sort()).toEqual(keys);
  });

  it('AMOLED uses the calibrated blacks from the design', () => {
    expect(THEMES.amoled.surface0).toBe('#000000');
    expect(THEMES.amoled.surface1).toBe('#0B0B0D');
    expect(THEMES.amoled.surface2).toBe('#141417');
    expect(THEMES.amoled.surface3).toBe('#1C1C21');
    expect(THEMES.amoled.text).toBe('#F5F5F7');
    expect(THEMES.amoled.hairline).toBe('rgba(255,255,255,0.08)');
  });

  it('light theme is light', () => {
    expect(THEMES.light.surface0).toBe('#FFFFFF');
    expect(THEMES.light.text).toBe('#0A0B0E');
  });

  it('maps tokens to CSS variables; the eye colour only colours the eyes, as on the site', () => {
    const vars = themeVars('amoled', '#7dd3fc');
    expect(vars['--shu-surface0']).toBe('#000000');
    expect(vars['--shu-text-muted']).toBe('rgba(245,245,247,0.64)');
    expect(vars['--shu-accent']).toBe('#FFFFFF');
    expect(vars['--shu-eye']).toBe('#7DD3FC');
    expect(vars['--shu-eye-glow']).toBe('#7DD3FC73');
    expect(themeVars('amoled')['--shu-eye']).toBe('#FFFFFF');
    expect(themeVars('amoled', 'red; background:url(x)')['--shu-eye']).toBe('#FFFFFF');
  });
});
