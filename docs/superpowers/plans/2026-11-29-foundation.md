# Foundation (v1.2 phase 2) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the existing Shu Island prototype safe and portable enough to build v1.2 on: tests, safe app launching, authenticated ShuDrop, a platform bridge for Windows + macOS, AMOLED theme tokens, i18n, and generic (not owner-specific) defaults.

**Architecture:** Pure logic lives in small CommonJS modules under `electron/services/` (main process) and TypeScript modules under `src/` (renderer), each covered by Vitest. Existing large files are only touched where they call into the new modules.

**Tech Stack:** Electron 35 (CJS main), React 19 + TS, Vite 6, Vitest 3.

**Spec:** `docs/superpowers/specs/2026-11-29-heyshu-design.md` (§7, §8, §13.2, §15.5, §15.6)

## Global Constraints

- Core works offline; no telemetry; no network calls added in this phase.
- The LLM/remote callers must never reach a shell with an interpolated string (spec §7: "replaced with `execFile`/`shell.openExternal` and validation").
- ShuDrop: "QR carries a one-time token → long-lived device key stored hashed", "per-device revoke", "upload size limit, filename sanitizing" (§15.5).
- Island surface `#000000`; surfaces `#000000 / #0B0B0D / #141417 / #1C1C21`; hairline `rgba(255,255,255,0.08)`; text `#F5F5F7` and `rgba(245,245,247,0.64)` (§8).
- Themes: AMOLED black (default), graphite, light (§15.6).
- Hotkeys default: `Ctrl+Alt+Space` show/hide island (§13.2).
- UI language PT-BR first, EN complete for onboarding, settings, errors (§13.5).
- Product name "Shu Island", executable "HeyShu", appId `dev.zackdartdev.heyshu`.

## Review Focus

1. A phone on the same Wi-Fi that never paired calls `/api/action` → must get 401 (test in Task 3).
2. A pairing code used twice, or after 5 minutes → second/late use rejected (Task 3).
3. A voice/LLM target like `notepad & del C:\x` or `javascript:alert(1)` → nothing launches (Task 2).
4. An uploaded file named `..\..\evil.exe` or 2 GB → saved sanitized inside `ShuDrop/`, oversize rejected with 413 (Task 3).
5. Switching theme to light keeps text readable: every theme defines every token (Task 5).

---

### Task 1: Test harness

**Files:**
- Modify: `package.json` (devDependency `vitest@^3`, script `"test": "vitest run"`)
- Create: `vitest.config.ts` (environment `node`, include `tests/**/*.test.{ts,js}`)
- Test: `tests/smoke.test.ts`

- [ ] Step 1: `tests/smoke.test.ts` asserts `1 + 1 === 2`.
- [ ] Step 2: `npm test` → 1 passed.
- [ ] Step 3: Commit `chore: add vitest`.

### Task 2: Safe launcher

**Files:**
- Create: `electron/services/safeLaunch.cjs`
- Modify: `electron/services/systemBridge.cjs` (`openAppOrCommand` uses it)
- Test: `tests/safeLaunch.test.ts`

**Interfaces:**
- Produces: `resolveLaunchTarget(input: string, extraApps?: Record<string,string>) -> { kind: 'url'|'uri'|'app', value: string } | null`; `KNOWN_APPS: Record<string, { win?: string; mac?: string }>`.

- [ ] Step 1: Tests:
  - `resolveLaunchTarget('https://youtube.com')` → `{ kind: 'url', value: 'https://youtube.com/' }`
  - `resolveLaunchTarget('spotify')` → `{ kind: 'uri', value: 'spotify:' }`
  - `resolveLaunchTarget('notepad')` → `{ kind: 'app', value: 'notepad.exe' }` (win mapping)
  - `resolveLaunchTarget('notepad & del C:\\x')`, `'javascript:alert(1)'`, `'file:///C:/Windows'`, `'cmd /c calc'` → `null`
  - user app `resolveLaunchTarget('meu app', { 'meu app': 'C:\\Apps\\x.exe' })` → `{ kind: 'app', value: 'C:\\Apps\\x.exe' }`
- [ ] Step 2: Run, expect FAIL (module missing).
- [ ] Step 3: Implement. URLs: only `http:`/`https:` via `new URL`. URIs: allowlist (`spotify:`, `ms-settings:`, `mailto:`, `steam:`, `discord:`). Apps: lowercase lookup in `KNOWN_APPS` (+ `extraApps`); free text containing any of `&|;<>^%\`$"'` or newline → `null`. In `systemBridge.openAppOrCommand` launch `url`/`uri` with `shell.openExternal`, `app` with `execFile` (`cmd` never used).
- [ ] Step 4: `npm test` → PASS.
- [ ] Step 5: Commit `fix: launch apps through an allowlist, never a shell string`.

### Task 3: ShuDrop pairing and hardening

**Files:**
- Create: `electron/services/pairing.cjs`
- Modify: `electron/services/mobileServer.cjs` (auth middleware on every `/api/*` and WebSocket; `limits.fileSize` 512 MB; files to `Downloads/ShuDrop`), `electron/services/store.cjs` (`mobile.devices: []`, transfers dir name `ShuDrop`), `mobile/index.html` (reads `#k=` code from QR URL, calls `/api/pair`, stores key in `localStorage`, sends `Authorization: Bearer <key>`)
- Test: `tests/pairing.test.ts`

**Interfaces:**
- Produces: `createPairing({ now?: number }) -> { code: string, expiresAt: number }`; `redeemPairing(state, code, deviceName, now?) -> { deviceId, key } | null`; `verifyKey(state, key) -> device | null`; `revokeDevice(state, deviceId) -> boolean`; `state = { pending: [], devices: [{ id, name, keyHash, createdAt, lastSeen }] }`; `sanitizeFileName(name: string) -> string`.

- [ ] Step 1: Tests:
  - code is 32+ url-safe chars; redeem once → `{ deviceId, key }`; redeem again → `null`
  - redeem at `expiresAt + 1` → `null` (TTL 5 min = 300000 ms)
  - `verifyKey` with the returned key → device; with random key → `null`; stored `keyHash` ≠ key
  - after `revokeDevice`, `verifyKey` → `null`
  - `sanitizeFileName('..\\..\\evil.exe')` → `'evil.exe'`; `'a<b>.txt'` → `'a_b_.txt'`; `''` → `'arquivo'`
- [ ] Step 2: Run, expect FAIL.
- [ ] Step 3: Implement with `crypto.randomBytes(24).toString('base64url')`, sha256 hashes, `crypto.timingSafeEqual`. Server: `POST /api/pair {code, name}` is the only open route; QR encodes `http://<ip>:<port>/mobile#k=<code>`; 401 JSON `{ ok:false, error:'Celular não pareado' }` otherwise; multer 413 on oversize.
- [ ] Step 4: `npm test` → PASS. Manual: `curl http://127.0.0.1:47821/api/status` → 401.
- [ ] Step 5: Commit `feat(shudrop): pair phones with one-time QR codes and hashed device keys`.

### Task 4: Platform bridge

**Files:**
- Create: `electron/platform/index.cjs` (exports the bridge for `process.platform`), `electron/platform/darwin.cjs`
- Move: Windows functions from `electron/services/systemBridge.cjs` into `electron/platform/win32.cjs`; `systemBridge.cjs` becomes `module.exports = require('../platform/index.cjs')`
- Test: `tests/platform.test.ts`

**Interfaces:**
- Produces (both platforms): `getSystemStats, getNowPlaying, sendMediaKey(action), getSystemVolume, setSystemVolume(level), openAppOrCommand(target), captureScreenshot, showDesktop, lockScreen, getActiveWindowInfo, runPcDiagnostic(onProgress), cleanTempFiles`.

- [ ] Step 1: Test: `Object.keys(require win32)` and `darwin` both contain every name above.
- [ ] Step 2: FAIL. Step 3: implement darwin with `osascript` (volume, media for Music/Spotify, lock via `pmset displaysleepnow`), `open`, `screencapture -x`; unsupported → `{ ok:false, error:'Indisponível no macOS' }`. Step 4: PASS.
- [ ] Step 5: Commit `refactor: split system bridge into win32 and darwin`.

### Task 5: Theme tokens

**Files:**
- Create: `src/theme/tokens.ts`, `src/theme/applyTheme.ts`
- Modify: `src/index.css` (use vars), `src/components/ShuStudio.tsx` and `DynamicIsland.tsx` (replace hard-coded `#090B10`, `#050811`, `#0F172A` backgrounds with vars), `electron/main.cjs` (studio `backgroundColor: '#000000'`), `electron/services/store.cjs` (`shu.theme: 'amoled'`)
- Test: `tests/theme.test.ts`

**Interfaces:**
- Produces: `type ThemeName = 'amoled'|'graphite'|'light'`; `THEMES: Record<ThemeName, Record<TokenName, string>>` with tokens `surface0..surface3, hairline, text, textMuted, accent, danger, success, warning`; `applyTheme(name, accent?)` sets `--shu-<token>` on `document.documentElement`.

- [ ] Step 1: Tests: every theme has the same key set; `THEMES.amoled.surface0 === '#000000'`, `surface1 '#0B0B0D'`, `surface2 '#141417'`, `surface3 '#1C1C21'`, `text '#F5F5F7'`; light `surface0 === '#FFFFFF'`.
- [ ] Step 2: FAIL. Step 3: implement; graphite surfaces `#121214/#1A1A1E/#232328/#2C2C32`; light `#FFFFFF/#F6F7F9/#ECEEF2/#E2E5EA`, text `#0A0B0E`. Step 4: PASS; `npm run build:renderer` succeeds.
- [ ] Step 5: Commit `feat: AMOLED, graphite and light theme tokens`.

### Task 6: i18n

**Files:**
- Create: `src/i18n/pt-BR.ts`, `src/i18n/en.ts`, `src/i18n/index.ts`
- Test: `tests/i18n.test.ts`

**Interfaces:**
- Produces: `type Lang = 'pt-BR'|'en'`; `t(key: string, vars?: Record<string,string|number>) -> string`; `setLang(lang)`; `getLang()`. Missing key in `en` falls back to `pt-BR`, missing in both returns the key.

- [ ] Step 1: Tests: `en` and `pt-BR` have identical key sets; `t('island.timer.started', { min: 5 })` in pt-BR → `'Timer de 5 min iniciado.'`, en → `'5 min timer started.'`; unknown key → key.
- [ ] Step 2: FAIL. Step 3: implement with `{name}` interpolation; seed keys for onboarding, settings section titles, errors used in Tasks 2–3. Step 4: PASS.
- [ ] Step 5: Commit `feat: i18n with PT-BR and EN`.

### Task 7: Generic defaults and hotkey

**Files:**
- Modify: `electron/services/store.cjs` (personality without "Galaxy Book"/"Core Ultra" hard-coding; `profile.deviceLabel` from `os.hostname()`; `hotkeyToggle: 'Ctrl+Alt+Space'`; `wakeWord: 'ei shu'`), `electron/main.cjs` (register `store.shu.hotkeyToggle`, fallback `Ctrl+Alt+Space`; tray title "Shu Island"; diagnostic text "Verificando seu PC…"), `electron/services/aiBrain.cjs` (replies say "seu PC" instead of "Galaxy Book")
- Test: `tests/defaults.test.ts`

- [ ] Step 1: Test: `JSON.stringify(require('electron/services/store.cjs').DEFAULT_DATA)` does not match `/Galaxy Book|Core Ultra/`; `DEFAULT_DATA.shu.hotkeyToggle === 'Ctrl+Alt+Space'`. (Export `DEFAULT_DATA`; mock `electron` with `vi.mock`.)
- [ ] Step 2: FAIL. Step 3: implement. Step 4: PASS; `npm run build:renderer` succeeds.
- [ ] Step 5: Commit `chore: generic defaults for public distribution`.
