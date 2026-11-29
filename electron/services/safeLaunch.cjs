const os = require('os');
const path = require('path');

/**
 * Resolves what Shu may open from free text (voice, LLM tool calls, phone, routines).
 * Free text never reaches a shell: only http(s) URLs, allow-listed URI schemes,
 * allow-listed app names and paths the user configured are returned.
 */
const home = () => os.homedir();

const KNOWN_APPS = {
  spotify: { kind: 'uri', win: 'spotify:', mac: 'spotify:' },
  whatsapp: { kind: 'uri', win: 'whatsapp:', mac: 'whatsapp:' },
  chrome: { kind: 'app', win: 'chrome', mac: 'Google Chrome' },
  edge: { kind: 'app', win: 'msedge', mac: 'Microsoft Edge' },
  vscode: { kind: 'app', win: 'code', mac: 'Visual Studio Code' },
  'vs code': { kind: 'app', win: 'code', mac: 'Visual Studio Code' },
  calculadora: { kind: 'app', win: 'calc', mac: 'Calculator' },
  calc: { kind: 'app', win: 'calc', mac: 'Calculator' },
  explorer: { kind: 'app', win: 'explorer', mac: 'Finder' },
  arquivos: { kind: 'app', win: 'explorer', mac: 'Finder' },
  terminal: { kind: 'app', win: 'wt', mac: 'Terminal' },
  notepad: { kind: 'app', win: 'notepad', mac: 'TextEdit' },
  bloco: { kind: 'app', win: 'notepad', mac: 'TextEdit' },
  'bloco de notas': { kind: 'app', win: 'notepad', mac: 'TextEdit' },
  configuracoes: { kind: 'uri', win: 'ms-settings:', macApp: 'System Settings' },
  configurações: { kind: 'uri', win: 'ms-settings:', macApp: 'System Settings' },
  settings: { kind: 'uri', win: 'ms-settings:', macApp: 'System Settings' },
  google: { kind: 'url', win: 'https://www.google.com/', mac: 'https://www.google.com/' },
  youtube: { kind: 'url', win: 'https://www.youtube.com/', mac: 'https://www.youtube.com/' },
  notion: { kind: 'url', win: 'https://www.notion.so/', mac: 'https://www.notion.so/' },
  gmail: { kind: 'url', win: 'https://mail.google.com/', mac: 'https://mail.google.com/' },
  downloads: { kind: 'path', dir: 'Downloads' },
  desktop: { kind: 'path', dir: 'Desktop' },
  'área de trabalho': { kind: 'path', dir: 'Desktop' },
  documentos: { kind: 'path', dir: 'Documents' },
};

const SAFE_URI_SCHEMES = ['spotify:', 'ms-settings:', 'mailto:', 'steam:', 'discord:', 'whatsapp:'];
const SHELL_CHARS = /[&|;<>^%`$"'\r\n]/;

function resolveLaunchTarget(input, extraApps = {}, platform = process.platform) {
  const raw = String(input ?? '').trim();
  if (!raw) return null;
  const key = raw.toLowerCase();
  const isMac = platform === 'darwin';

  for (const [name, target] of Object.entries(extraApps || {})) {
    if (name.toLowerCase().trim() === key && typeof target === 'string' && target.trim()) {
      // A taught target may itself be a known app, URL or URI ("spotify", "discord:"); only
      // fall back to treating it as a file path when nothing else matches.
      return resolveLaunchTarget(target, {}, platform) || { kind: 'path', value: target.trim() };
    }
  }

  const known = KNOWN_APPS[key];
  if (known) {
    if (known.kind === 'path') return { kind: 'path', value: path.join(home(), known.dir) };
    if (isMac && known.macApp) return { kind: 'app', value: known.macApp };
    return { kind: known.kind, value: isMac ? known.mac : known.win };
  }

  // http(s) URLs only ever go to shell.openExternal, so query strings with & % ' are fine
  if (/^https?:\/\//i.test(raw)) {
    try {
      const u = new URL(raw);
      return u.protocol === 'http:' || u.protocol === 'https:' ? { kind: 'url', value: u.href } : null;
    } catch {
      return null;
    }
  }

  if (SHELL_CHARS.test(raw)) return null;

  const scheme = SAFE_URI_SCHEMES.find((s) => key.startsWith(s));
  if (scheme) return { kind: 'uri', value: raw };

  if (/^[a-z0-9-]+(\.[a-z0-9-]+)+(\/\S*)?$/i.test(raw)) {
    try {
      const u = new URL('https://' + raw);
      return { kind: 'url', value: u.href.replace(/\/$/, raw.includes('/') ? '' : '/') };
    } catch {
      return null;
    }
  }

  return null;
}

module.exports = { resolveLaunchTarget, KNOWN_APPS, SAFE_URI_SCHEMES };
