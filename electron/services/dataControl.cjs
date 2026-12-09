/** "Export my data" and "Delete everything" (PRIVACY.md section 7, LGPD art. 18). */
const { mapSecrets } = require('./secrets.cjs');

const STORE_FILE = 'shu-island-store.json';

/** Everything the user created, without credentials: those belong to other services. */
function buildExport(data, now = new Date(), reports = []) {
  const clean = mapSecrets(data, () => '');
  const devices = (data.mobile?.devices || []).map(({ keyHash, ...device }) => device);
  return { app: 'HeyShu', exportedAt: now.toISOString(), data: { ...clean, mobile: { ...data.mobile, devices } }, reports };
}

/** Entries of the app data folder that "Delete everything" removes. Downloads/ShuDrop is never touched. */
function wipeTargets(entries, { includeModels }) {
  return entries.filter((name) => name.startsWith(STORE_FILE) || name === 'reports' || (includeModels && (name === 'models' || name === 'voice')));
}

module.exports = { buildExport, wipeTargets };
