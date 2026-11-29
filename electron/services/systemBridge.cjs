const os = require('os');
const fs = require('fs');
const path = require('path');
const { exec, execFile } = require('child_process');
const { shell, desktopCapturer, clipboard, nativeImage } = require('electron');

function runPowerShell(script, timeout = 8000) {
  return new Promise((resolve) => {
    const encoded = Buffer.from(script, 'utf16le').toString('base64');
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded],
      { timeout, windowsHide: true, maxBuffer: 1024 * 1024 * 4 },
      (err, stdout, stderr) => {
        if (err) {
          resolve({ ok: false, stdout: stdout?.trim() || '', stderr: stderr?.trim() || err.message });
        } else {
          resolve({ ok: true, stdout: stdout?.trim() || '', stderr: stderr?.trim() || '' });
        }
      }
    );
  });
}

let prevCpuInfo = null;

function sampleCpuPercent() {
  const cpus = os.cpus();
  let idle = 0;
  let total = 0;
  for (const cpu of cpus) {
    for (const type of Object.keys(cpu.times)) {
      total += cpu.times[type];
    }
    idle += cpu.times.idle;
  }
  if (!prevCpuInfo) {
    prevCpuInfo = { idle, total };
    return 12;
  }
  const idleDiff = idle - prevCpuInfo.idle;
  const totalDiff = total - prevCpuInfo.total;
  prevCpuInfo = { idle, total };
  if (totalDiff <= 0) return 8;
  return Math.max(1, Math.min(100, Math.round((1 - idleDiff / totalDiff) * 100)));
}

async function getSystemStats() {
  const totalMem = os.totalmem();
  const freeMem = os.freemem();
  const usedMem = totalMem - freeMem;
  const memPercent = Math.round((usedMem / totalMem) * 100);
  const cpuPercent = sampleCpuPercent();
  const uptimeSeconds = os.uptime();
  const cpus = os.cpus();

  let disk = { freeGB: 0, totalGB: 0, usedPercent: 0 };
  try {
    const res = await runPowerShell(
      `$d = Get-PSDrive C; [PSCustomObject]@{Free=[math]::Round($d.Free/1GB,1); Used=[math]::Round($d.Used/1GB,1)} | ConvertTo-Json -Compress`,
      4000
    );
    if (res.ok && res.stdout) {
      const parsed = JSON.parse(res.stdout);
      const totalGB = Math.round((parsed.Free + parsed.Used) * 10) / 10;
      disk = {
        freeGB: parsed.Free,
        totalGB,
        usedPercent: totalGB > 0 ? Math.round((parsed.Used / totalGB) * 100) : 0,
      };
    }
  } catch {}

  let battery = { percent: 100, charging: true };
  try {
    const bRes = await runPowerShell(
      `$b = Get-CimInstance Win32_Battery | Select-Object -First 1; if ($b) { [PSCustomObject]@{percent=$b.EstimatedChargeRemaining; status=$b.BatteryStatus} | ConvertTo-Json -Compress }`,
      3000
    );
    if (bRes.ok && bRes.stdout) {
      const b = JSON.parse(bRes.stdout);
      battery = { percent: Number(b.percent ?? 100), charging: b.status === 2 || b.status === 6 };
    }
  } catch {}

  return {
    cpuModel: cpus[0]?.model || 'Intel Core Ultra X7',
    cpuCores: cpus.length,
    cpuPercent,
    memUsedGB: +(usedMem / 1024 ** 3).toFixed(1),
    memTotalGB: +(totalMem / 1024 ** 3).toFixed(1),
    memPercent,
    disk,
    battery,
    uptimeHours: +(uptimeSeconds / 3600).toFixed(1),
    hostname: os.hostname(),
  };
}

async function runPcDiagnostic(onProgress) {
  const steps = [
    { id: 'ram', label: 'Olhando a memória', detail: '' },
    { id: 'cpu', label: 'Vendo quem usa o processador', detail: '' },
    { id: 'startup', label: 'Programas que abrem com o PC', detail: '' },
    { id: 'temp', label: 'Procurando arquivos temporários', detail: '' },
    { id: 'disk', label: 'Medindo o disco C:', detail: '' },
    { id: 'recycle', label: 'Conferindo a lixeira', detail: '' },
  ];

  const report = { score: 100, findings: [], summary: '' };

  const emit = (idx, percent, statusText) => {
    if (onProgress) {
      onProgress({
        percent,
        currentStep: idx,
        steps: steps.map((s, i) => ({
          ...s,
          status: i < idx ? 'done' : i === idx ? 'active' : 'pending',
        })),
        statusText,
      });
    }
  };

  // Step 0: RAM
  emit(0, 12, 'Analisando uso de RAM...');
  const totalMem = os.totalmem();
  const usedMem = totalMem - os.freemem();
  const memPct = Math.round((usedMem / totalMem) * 100);
  steps[0].detail = `${memPct}% em uso (${(usedMem / 1024 ** 3).toFixed(1)} GB / ${(totalMem / 1024 ** 3).toFixed(1)} GB)`;
  if (memPct > 82) {
    report.score -= 15;
    report.findings.push(`Memória RAM alta (${memPct}%). Feche abas ou apps pesados em segundo plano.`);
  }

  // Step 1: Top CPU processes
  emit(1, 30, 'Inspecionando processos ativos...');
  const topProcRes = await runPowerShell(
    `Get-Process | Sort-Object WorkingSet64 -Descending | Select-Object -First 4 Name, @{N='MB';E={[math]::Round($_.WorkingSet64/1MB)}} | ConvertTo-Json -Compress`,
    5000
  );
  let topProcs = [];
  try {
    if (topProcRes.ok && topProcRes.stdout) {
      const parsed = JSON.parse(topProcRes.stdout);
      topProcs = Array.isArray(parsed) ? parsed : [parsed];
    }
  } catch {}
  steps[1].detail = topProcs.length
    ? topProcs.slice(0, 3).map((p) => `${p.Name} (${p.MB}MB)`).join(', ')
    : 'Processos estáveis';

  // Step 2: Startup apps
  emit(2, 48, 'Verificando inicialização do Windows...');
  const startRes = await runPowerShell(
    `$items = Get-ItemProperty 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run' -ErrorAction SilentlyContinue; ($items.PSObject.Properties | Where-Object { $_.Name -notlike 'PS*' }).Count`,
    4000
  );
  const startupCount = parseInt(startRes.stdout, 10) || 0;
  steps[2].detail = `${startupCount} programas na inicialização do usuário`;
  if (startupCount > 10) {
    report.score -= 10;
    report.findings.push(`${startupCount} apps iniciam com o Windows — desativar os desnecessários acelera o boot.`);
  }

  // Step 3: Temp files
  emit(3, 66, 'Escaneando pasta TEMP...');
  let tempMB = 0;
  try {
    const tempDir = os.tmpdir();
    const entries = fs.readdirSync(tempDir);
    let totalBytes = 0;
    for (const entry of entries.slice(0, 400)) {
      try {
        const st = fs.statSync(path.join(tempDir, entry));
        if (st.isFile()) totalBytes += st.size;
      } catch {}
    }
    tempMB = Math.round(totalBytes / (1024 * 1024));
  } catch {}
  steps[3].detail = `~${tempMB} MB em arquivos temporários`;
  if (tempMB > 500) {
    report.score -= 10;
    report.findings.push(`${tempMB} MB de arquivos temporários podem ser limpos com segurança.`);
  }

  // Step 4: Disk
  emit(4, 82, 'Medindo espaço livre no SSD...');
  const diskRes = await runPowerShell(
    `$d = Get-PSDrive C; [PSCustomObject]@{Free=[math]::Round($d.Free/1GB,1); Used=[math]::Round($d.Used/1GB,1)} | ConvertTo-Json -Compress`,
    4000
  );
  let freeGB = 0;
  try {
    if (diskRes.ok && diskRes.stdout) {
      const d = JSON.parse(diskRes.stdout);
      freeGB = d.Free;
      const pct = Math.round((d.Used / (d.Free + d.Used)) * 100);
      steps[4].detail = `${d.Free} GB livres (${pct}% usado)`;
      if (pct > 88) {
        report.score -= 15;
        report.findings.push(`SSD C: com ${pct}% ocupado (${d.Free} GB livres).`);
      }
    }
  } catch {}

  // Step 5: Recycle Bin
  emit(5, 95, 'Conferindo a lixeira...');
  const recRes = await runPowerShell(
    `$sh = New-Object -ComObject Shell.Application; $rb = $sh.NameSpace(0xA); $rb.Items().Count`,
    4000
  );
  const recycleCount = parseInt(recRes.stdout, 10) || 0;
  steps[5].detail = `${recycleCount} itens na lixeira`;
  if (recycleCount > 40) {
    report.score -= 5;
    report.findings.push(`Lixeira possui ${recycleCount} itens acumulados.`);
  }

  report.score = Math.max(40, Math.min(100, report.score));
  report.steps = steps.map((s) => ({ ...s, status: 'done' }));
  report.summary =
    report.score >= 85
      ? `Seu Galaxy Book 6 Pro está voando! Saúde geral ${report.score}/100 com ${freeGB} GB livres.`
      : `Saúde ${report.score}/100. Encontrei ${report.findings.length} pontos que podemos otimizar.`;

  if (onProgress) {
    onProgress({
      percent: 100,
      currentStep: steps.length,
      steps: report.steps,
      statusText: 'Verificação concluída!',
      report,
    });
  }
  return report;
}

async function cleanTempFiles() {
  const tempDir = os.tmpdir();
  let removed = 0;
  let freedBytes = 0;
  try {
    const entries = fs.readdirSync(tempDir);
    for (const entry of entries) {
      const full = path.join(tempDir, entry);
      try {
        const st = fs.statSync(full);
        if (st.isFile() && Date.now() - st.mtimeMs > 1000 * 60 * 30) {
          fs.unlinkSync(full);
          removed++;
          freedBytes += st.size;
        }
      } catch {}
    }
  } catch {}
  return { removed, freedMB: +(freedBytes / (1024 * 1024)).toFixed(1) };
}

async function captureScreenshot() {
  const sources = await desktopCapturer.getSources({
    types: ['screen'],
    thumbnailSize: { width: 1920, height: 1200 },
  });
  if (!sources.length) return { ok: false, error: 'Nenhuma tela capturada' };
  const img = sources[0].thumbnail;
  clipboard.writeImage(img);
  const picsDir = path.join(os.homedir(), 'Pictures', 'ShuCaptures');
  if (!fs.existsSync(picsDir)) fs.mkdirSync(picsDir, { recursive: true });
  const fileName = `shu-capture-${new Date().toISOString().replace(/[:.]/g, '-')}.png`;
  const filePath = path.join(picsDir, fileName);
  fs.writeFileSync(filePath, img.toPNG());
  return { ok: true, filePath, fileName };
}

async function getActiveWindowInfo() {
  const script = `
Add-Type @"
using System;
using System.Runtime.InteropServices;
using System.Text;
public class WinFocus {
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern int GetWindowText(IntPtr hWnd, StringBuilder text, int count);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out RECT rect);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint pid);
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left; public int Top; public int Right; public int Bottom; }
}
"@
$hwnd = [WinFocus]::GetForegroundWindow()
$sb = New-Object System.Text.StringBuilder 256
[void][WinFocus]::GetWindowText($hwnd, $sb, 256)
$rect = New-Object WinFocus+RECT
[void][WinFocus]::GetWindowRect($hwnd, [ref]$rect)
$pidOut = 0
[void][WinFocus]::GetWindowThreadProcessId($hwnd, [ref]$pidOut)
$procName = (Get-Process -Id $pidOut -ErrorAction SilentlyContinue).ProcessName
[PSCustomObject]@{
  title = $sb.ToString()
  process = $procName
  width = ($rect.Right - $rect.Left)
  height = ($rect.Bottom - $rect.Top)
  top = $rect.Top
  left = $rect.Left
} | ConvertTo-Json -Compress
`;
  const res = await runPowerShell(script, 2500);
  if (res.ok && res.stdout) {
    try {
      return JSON.parse(res.stdout);
    } catch {}
  }
  return null;
}

function openAppOrCommand(target) {
  const lower = String(target || '').toLowerCase().trim();
  const appMap = {
    spotify: 'start spotify:',
    chrome: 'start chrome',
    google: 'start https://www.google.com',
    youtube: 'start https://www.youtube.com',
    notion: 'start https://www.notion.so',
    vscode: 'code',
    'vs code': 'code',
    calculadora: 'start calc',
    calc: 'start calc',
    explorer: 'start explorer',
    arquivos: 'start explorer',
    desktop: 'start explorer shell:Desktop',
    downloads: 'start explorer shell:Downloads',
    whatsapp: 'start whatsapp:',
    terminal: 'start wt',
    configuracoes: 'start ms-settings:',
    notepad: 'start notepad',
    bloco: 'start notepad',
  };

  if (/^https?:\/\//i.test(target)) {
    shell.openExternal(target);
    return { ok: true, launched: target };
  }

  const mapped = appMap[lower];
  if (mapped) {
    exec(mapped, { windowsHide: true });
    return { ok: true, launched: lower };
  }

  if (fs.existsSync(target)) {
    shell.openPath(target);
    return { ok: true, launched: target };
  }

  exec(`start "" "${target.replace(/"/g, '')}"`, { windowsHide: true });
  return { ok: true, launched: target };
}

async function lockScreen() {
  exec('rundll32.exe user32.dll,LockWorkStation', { windowsHide: true });
  return { ok: true };
}

async function showDesktop() {
  await runPowerShell(`(New-Object -ComObject Shell.Application).ToggleDesktop()`, 3000);
  return { ok: true };
}

async function setSystemVolume(level) {
  const clamped = Math.max(0, Math.min(100, Number(level) || 0));
  const script = `
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
[Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAudioEndpointVolume {
  int f(); int g(); int h(); int i();
  int SetMasterVolumeLevelScalar(float fLevel, System.Guid pguidEventContext);
  int j();
  int GetMasterVolumeLevelScalar(out float pfLevel);
  int k(); int l(); int m(); int n();
  int SetMute([MarshalAs(UnmanagedType.Bool)] bool bMute, System.Guid pguidEventContext);
}
[Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDevice { int Activate(ref System.Guid id, int clsCtx, int activationParams, out IAudioEndpointVolume aev); }
[Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDeviceEnumerator { int f(); int GetDefaultAudioEndpoint(int dataFlow, int role, out IMMDevice endpoint); }
[ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class MMDeviceEnumeratorComObject { }
public class AudioCtrl {
  public static void SetVol(float v) {
    var enumerator = new MMDeviceEnumeratorComObject() as IMMDeviceEnumerator;
    IMMDevice dev;
    enumerator.GetDefaultAudioEndpoint(0, 1, out dev);
    var iid = typeof(IAudioEndpointVolume).GUID;
    IAudioEndpointVolume aev;
    dev.Activate(ref iid, 23, 0, out aev);
    aev.SetMasterVolumeLevelScalar(v, System.Guid.Empty);
    if (v > 0) aev.SetMute(false, System.Guid.Empty);
  }
}
"@
[AudioCtrl]::SetVol(${(clamped / 100).toFixed(2)}f)
`;
  const res = await runPowerShell(script, 4000);
  return { ok: res.ok, volume: clamped };
}

async function getSystemVolume() {
  const script = `
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
[Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAudioEndpointVolume {
  int f(); int g(); int h(); int i();
  int SetMasterVolumeLevelScalar(float fLevel, System.Guid pguidEventContext);
  int j();
  int GetMasterVolumeLevelScalar(out float pfLevel);
}
[Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDevice { int Activate(ref System.Guid id, int clsCtx, int activationParams, out IAudioEndpointVolume aev); }
[Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDeviceEnumerator { int f(); int GetDefaultAudioEndpoint(int dataFlow, int role, out IMMDevice endpoint); }
[ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class MMDeviceEnumeratorComObject { }
public class AudioRead {
  public static int GetVol() {
    var enumerator = new MMDeviceEnumeratorComObject() as IMMDeviceEnumerator;
    IMMDevice dev;
    enumerator.GetDefaultAudioEndpoint(0, 1, out dev);
    var iid = typeof(IAudioEndpointVolume).GUID;
    IAudioEndpointVolume aev;
    dev.Activate(ref iid, 23, 0, out aev);
    float v;
    aev.GetMasterVolumeLevelScalar(out v);
    return (int)Math.Round(v * 100);
  }
}
"@
[AudioRead]::GetVol()
`;
  const res = await runPowerShell(script, 3000);
  const vol = parseInt(res.stdout, 10);
  return Number.isFinite(vol) ? vol : 50;
}

async function sendMediaKey(action) {
  const keyMap = {
    playpause: 0xB3,
    next: 0xB0,
    prev: 0xB1,
    stop: 0xB2,
    mute: 0xAD,
  };
  const vk = keyMap[action];
  if (!vk) return { ok: false };
  const script = `
Add-Type @"
using System;
using System.Runtime.InteropServices;
public class MediaKey {
  [DllImport("user32.dll")] public static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, UIntPtr dwExtraInfo);
  public static void Tap(byte vk) {
    keybd_event(vk, 0, 0, UIntPtr.Zero);
    keybd_event(vk, 0, 2, UIntPtr.Zero);
  }
}
"@
[MediaKey]::Tap(${vk})
`;
  await runPowerShell(script, 3000);
  return { ok: true, action };
}

async function getNowPlaying() {
  const script = `
$ErrorActionPreference = 'SilentlyContinue'
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation\`1' })[0]
function Await($WinRtTask, $ResultType) {
  $asTask = $asTaskGeneric.MakeGenericMethod($ResultType)
  $netTask = $asTask.Invoke($null, @($WinRtTask))
  $netTask.Wait(2000) | Out-Null
  return $netTask.Result
}
[Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager,Windows.Media.Control,ContentType=WindowsRuntime] | Out-Null
$mgr = Await ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager])
if ($mgr) {
  $session = $mgr.GetCurrentSession()
  if ($session) {
    $props = Await ($session.TryGetMediaPropertiesAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties])
    $info = $session.GetPlaybackInfo()
    [PSCustomObject]@{
      title = $props.Title
      artist = $props.Artist
      album = $props.AlbumTitle
      app = $session.SourceAppUserModelId
      status = $info.PlaybackStatus.ToString()
    } | ConvertTo-Json -Compress
  }
}
`;
  const res = await runPowerShell(script, 4500);
  if (res.ok && res.stdout) {
    try {
      const parsed = JSON.parse(res.stdout);
      if (parsed && parsed.title) {
        return {
          hasMedia: true,
          title: parsed.title,
          artist: parsed.artist || 'Reproduzindo no Windows',
          album: parsed.album || '',
          app: parsed.app || 'Windows Media',
          isPlaying: parsed.status === 'Playing' || parsed.status === '4',
        };
      }
    } catch {}
  }
  return {
    hasMedia: false,
    title: 'Nenhuma mídia tocando',
    artist: 'Spotify, YouTube ou Windows Media',
    album: '',
    app: '',
    isPlaying: false,
  };
}

module.exports = {
  runPowerShell,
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
