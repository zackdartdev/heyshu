// macOS implementation of the platform bridge (same interface as win32.cjs).
const os = require('os');
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const { shell, desktopCapturer, clipboard } = require('electron');
const { resolveLaunchTarget } = require('../services/safeLaunch.cjs');

const UNSUPPORTED = { ok: false, error: 'Indisponível no macOS por enquanto.' };

function run(cmd, args, timeout = 4000) {
  return new Promise((resolve) => {
    execFile(cmd, args, { timeout }, (err, stdout, stderr) => {
      resolve({ ok: !err, stdout: String(stdout || '').trim(), stderr: String(stderr || '').trim() });
    });
  });
}
const osa = (script, timeout) => run('osascript', ['-e', script], timeout);

let prevCpu = null;
function sampleCpuPercent() {
  let idle = 0;
  let total = 0;
  for (const cpu of os.cpus()) {
    for (const v of Object.values(cpu.times)) total += v;
    idle += cpu.times.idle;
  }
  if (!prevCpu) {
    prevCpu = { idle, total };
    return 10;
  }
  const di = idle - prevCpu.idle;
  const dt = total - prevCpu.total;
  prevCpu = { idle, total };
  return dt <= 0 ? 8 : Math.max(1, Math.min(100, Math.round((1 - di / dt) * 100)));
}

async function getSystemStats() {
  const totalMem = os.totalmem();
  const usedMem = totalMem - os.freemem();
  let disk = { freeGB: 0, totalGB: 0, usedPercent: 0 };
  const df = await run('df', ['-k', '/']);
  const cols = df.stdout.split('\n')[1]?.trim().split(/\s+/);
  if (cols && cols.length > 4) {
    const totalGB = +(Number(cols[1]) / 1024 ** 2).toFixed(1);
    const freeGB = +(Number(cols[3]) / 1024 ** 2).toFixed(1);
    disk = { freeGB, totalGB, usedPercent: totalGB ? Math.round(((totalGB - freeGB) / totalGB) * 100) : 0 };
  }
  let battery = { percent: 100, charging: true };
  const batt = await run('pmset', ['-g', 'batt']);
  const m = batt.stdout.match(/(\d+)%;\s*([a-z ]+);/i);
  if (m) battery = { percent: Number(m[1]), charging: /charging|charged|finishing/i.test(m[2]) && !/discharging/i.test(m[2]) };
  const cpus = os.cpus();
  return {
    cpuModel: cpus[0]?.model || 'CPU',
    cpuCores: cpus.length,
    cpuPercent: sampleCpuPercent(),
    memUsedGB: +(usedMem / 1024 ** 3).toFixed(1),
    memTotalGB: +(totalMem / 1024 ** 3).toFixed(1),
    memPercent: Math.round((usedMem / totalMem) * 100),
    disk,
    battery,
    uptimeHours: +(os.uptime() / 3600).toFixed(1),
    hostname: os.hostname(),
  };
}

async function runPcDiagnostic(onProgress = () => {}) {
  const steps = ['Memória', 'Processador', 'Disco', 'Bateria'];
  const stats = await getSystemStats();
  steps.forEach((label, i) => onProgress({ step: i + 1, total: steps.length, label, done: i === steps.length - 1 }));
  const issues = [];
  if (stats.memPercent > 85) issues.push('Memória quase cheia: feche apps que você não está usando.');
  if (stats.disk.usedPercent > 90) issues.push('Disco com menos de 10% livre.');
  if (!stats.battery.charging && stats.battery.percent < 15) issues.push('Bateria abaixo de 15%.');
  return { ok: true, stats, issues };
}

async function cleanTempFiles() {
  const tempDir = os.tmpdir();
  let removed = 0;
  let freedBytes = 0;
  try {
    for (const entry of fs.readdirSync(tempDir)) {
      const full = path.join(tempDir, entry);
      try {
        const st = fs.statSync(full);
        if (st.isFile() && Date.now() - st.mtimeMs > 30 * 60 * 1000) {
          fs.unlinkSync(full);
          removed++;
          freedBytes += st.size;
        }
      } catch {}
    }
  } catch {}
  return { removed, freedMB: +(freedBytes / 1024 ** 2).toFixed(1) };
}

async function captureScreenshot() {
  const sources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 1920, height: 1200 } });
  if (!sources.length) return { ok: false, error: 'Permita a gravação de tela para a Shu em Ajustes do Sistema → Privacidade.' };
  const img = sources[0].thumbnail;
  clipboard.writeImage(img);
  const dir = path.join(os.homedir(), 'Pictures', 'ShuCaptures');
  fs.mkdirSync(dir, { recursive: true });
  const fileName = `shu-capture-${new Date().toISOString().replace(/[:.]/g, '-')}.png`;
  const filePath = path.join(dir, fileName);
  fs.writeFileSync(filePath, img.toPNG());
  return { ok: true, filePath, fileName };
}

async function getActiveWindowInfo() {
  // Needs Accessibility permission; without it Shu simply skips fullscreen auto-hide.
  const res = await osa('tell application "System Events" to get name of first application process whose frontmost is true', 1500);
  return res.ok ? { title: '', process: res.stdout, width: 0, height: 0, top: 0, left: 0 } : null;
}

function openAppOrCommand(target, extraApps = {}) {
  const resolved = resolveLaunchTarget(target, extraApps, 'darwin');
  if (!resolved) {
    return { ok: false, error: `Não sei abrir "${String(target ?? '').slice(0, 60)}". Ensine esse app em ShuStudio → Funções.` };
  }
  const { kind, value } = resolved;
  if (kind === 'url' || kind === 'uri') shell.openExternal(value);
  else if (kind === 'path') {
    if (!fs.existsSync(value)) return { ok: false, error: `Não encontrei ${value}.` };
    shell.openPath(value);
  } else execFile('open', ['-a', value], () => {});
  return { ok: true, launched: value };
}

async function lockScreen() {
  await run('pmset', ['displaysleepnow']);
  return { ok: true };
}

async function showDesktop() {
  return UNSUPPORTED;
}

async function setSystemVolume(level) {
  const v = Math.max(0, Math.min(100, Math.round(Number(level) || 0)));
  await osa(`set volume output volume ${v}`);
  return { ok: true, level: v };
}

async function getSystemVolume() {
  const res = await osa('output volume of (get volume settings)');
  const n = parseInt(res.stdout, 10);
  return Number.isFinite(n) ? n : 50;
}

async function runningPlayer() {
  for (const app of ['Spotify', 'Music']) {
    const res = await osa(`application "${app}" is running`, 1500);
    if (res.stdout === 'true') return app;
  }
  return null;
}

async function sendMediaKey(action) {
  const app = await runningPlayer();
  if (!app) return { ok: false, error: 'Nenhum player aberto (Spotify ou Música).' };
  const cmd = { playpause: 'playpause', next: 'next track', prev: 'previous track' }[action];
  if (!cmd) return { ok: false, error: 'Ação de mídia desconhecida' };
  await osa(`tell application "${app}" to ${cmd}`);
  return { ok: true };
}

async function getNowPlaying() {
  const app = await runningPlayer();
  if (!app) return { hasMedia: false, isPlaying: false, title: '', artist: '', album: '', app: '' };
  const res = await osa(`tell application "${app}" to (player state as string) & "||" & (name of current track) & "||" & (artist of current track) & "||" & (album of current track)`, 2000);
  const [state, title, artist, album] = res.stdout.split('||');
  return { hasMedia: Boolean(title), isPlaying: state === 'playing', title: title || '', artist: artist || '', album: album || '', app };
}

module.exports = {
  runPowerShell: async () => UNSUPPORTED,
  getSystemStats,
  runPcDiagnostic,
  cleanTempFiles,
  captureScreenshot,
  getActiveWindowInfo,
  openAppOrCommand,
  lockScreen,
  showDesktop,
  setSystemVolume,
  getSystemVolume,
  sendMediaKey,
  getNowPlaying,
};
