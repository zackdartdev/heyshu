/**
 * Encrypts integration tokens and API keys in the store file with the operating system
 * (Electron safeStorage: Windows DPAPI / macOS Keychain). In memory they stay plain.
 */
const PREFIX = 'enc:v1:';

/** Returns a copy of `data` with `fn` applied to every secret that has a value. */
function mapSecrets(data, fn) {
  const value = (v) => (typeof v === 'string' && v ? fn(v) : v);
  const out = { ...data };
  if (data.notion) out.notion = { ...data.notion, token: value(data.notion.token) };
  if (data.integrations) {
    const { mcp = [], google } = data.integrations;
    out.integrations = {
      ...data.integrations,
      mcp: mcp.map((s) => ({ ...s, token: value(s.token) })),
      google: google ? { ...google, token: value(google.token) } : google,
    };
  }
  const providers = data.ai?.providers;
  if (providers) {
    const mapped = Object.entries(providers).map(([id, p]) => [id, p && 'apiKey' in p ? { ...p, apiKey: value(p.apiKey) } : p]);
    out.ai = { ...data.ai, providers: Object.fromEntries(mapped) };
  }
  return out;
}

const canEncrypt = (crypt) => !!crypt?.isEncryptionAvailable?.();

/** Without the system's encryption, secrets live in memory only: they are never written in plain text. */
function sealSecrets(data, crypt) {
  if (!canEncrypt(crypt)) return mapSecrets(data, () => '');
  return mapSecrets(data, (v) => PREFIX + crypt.encryptString(v).toString('base64'));
}

function openSecrets(data, crypt, onLocked = () => {}) {
  return mapSecrets(data, (v) => {
    if (!v.startsWith(PREFIX)) return v; // written by an older version
    try {
      return crypt.decryptString(Buffer.from(v.slice(PREFIX.length), 'base64'));
    } catch {
      onLocked();
      return ''; // copied from another computer or user account: ask for it again
    }
  });
}

/** True when the file still holds a secret in plain text. */
function hasPlainSecret(data) {
  let plain = false;
  mapSecrets(data, (v) => {
    if (!v.startsWith(PREFIX)) plain = true;
    return v;
  });
  return plain;
}

/** Blanks plain-text secrets in a file too broken to parse. */
function redactRaw(raw) {
  return raw.replace(/("(?:apiKey|token)"\s*:\s*")(?!enc:v1:)[^"\r\n]+/g, '$1');
}

module.exports = { redactRaw, sealSecrets, openSecrets, hasPlainSecret, mapSecrets };
