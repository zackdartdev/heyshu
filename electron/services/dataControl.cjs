/** "Export my data" and "Delete everything" (PRIVACY.md section 7, LGPD art. 18). */
const { mapSecrets } = require('./secrets.cjs');

const STORE_FILE = 'shu-island-store.json';

/** Everything the user created, without credentials: those belong to other services. */
function buildExport(data, now = new Date(), reports = []) {
  // The clipboard often holds passwords and codes: it never leaves in a plain file
  const { clipboardHistory, ...clean } = mapSecrets(data, () => '');
  const { remoteUrl, pending, ...mobile } = data.mobile || {};
  const devices = (data.mobile?.devices || []).map(({ keyHash, ...device }) => device);
  return { app: 'HeyShu', exportedAt: now.toISOString(), data: { ...clean, mobile: { ...mobile, devices } }, reports };
}

/** Entries of the app data folder that "Delete everything" removes. Downloads/ShuDrop is never touched. */
function wipeTargets(entries, { includeModels }) {
  return entries.filter((name) => name.startsWith(STORE_FILE) || name === 'reports' || (includeModels && (name === 'models' || name === 'voice')));
}

module.exports = { buildExport, wipeTargets };
