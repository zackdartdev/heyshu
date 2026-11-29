# HeyShu — Design (v1.2.0)

Status: draft for owner approval · 2026-11-29

## 1. Intent and why

Shu is a free, offline-first voice assistant that lives in a black "dynamic island"
notch at the top of the screen on Windows (and macOS). It is meant to feel like a
personal Jarvis: always present, wakes on "Hey Shu" / "Ei, Shu", runs its own local
LLM, controls the PC, dictates into any app, and never sends data off the device
unless the user explicitly turns on an optional integration.

The owner will distribute an experimental build through GitHub Releases to a small
group of close testers, free of charge. The landing page (`Shu.html`, owner's
preview) is the product's public face and must only promise what the app does.

The existing prototype (`shu-island`, Electron 35 + React 19 + Vite 6 + Tailwind 4 +
framer-motion, ~6.6k lines) has the island window, Studio settings window, avatar
with moods, local regex command engine, Notion, cloud LLM providers and a mobile
companion server. It is "raw": wrong colors for the Galaxy Book 6 Pro AMOLED, voice
does not work (uses `webkitSpeechRecognition`, which Electron does not support),
Windows-only system calls, cloud-first AI.

## 2. Goals

1. **Fully offline core.** After first-run downloads, every core feature works with
   the network disconnected.
2. **Local LLM ladder** (see §15.2): six Qwen3 tiers from 0.6B to 30B-A3B, all Apache-2.0,
   GGUF, run in-process. Default chosen by hardware detection; Qwen3 4B on 8–16 GB machines.
3. **Wake word** "Hey Shu" / "Ei, Shu", always-listening when enabled, fully local.
4. **Voice commands** ("Ei Shu, abre o Spotify", Tony-Stark style) executed by the LLM
   through a fixed set of tools.
5. **Dictate into any app**: hold Right Ctrl (configurable; see §13), speak, release → cleaned text is pasted at
   the cursor of the focused app.
6. **Island UX:** always on top, auto-hides over fullscreen apps, user can hide/show
   it (hotkey, tray, voice). Fluid, reactive spring animations; eyes follow the mouse.
7. **Calibrated black for AMOLED** and user customization (eye color, island shape,
   animation intensity, accessories, name, personality).
8. **Optional Google integration** (Calendar + Tasks), off by default.
9. **Installer**: `HeyShu-Setup-<ver>.exe` (NSIS) installing `HeyShu.exe`; macOS `.dmg`.
10. **LGPD-aligned**: consent on first run, privacy policy + terms (PT-BR and EN),
    in-app export and delete of all data, no telemetry.
11. **Public GitHub repo** `zackdartdev/heyshu` in English: README, MIT LICENSE,
    CI that builds Windows + macOS and publishes releases.
12. **Landing page refined** to match what v1.2 actually ships.

## 3. Non-goals (v1.2)

- Code signing / notarization (testers accept SmartScreen / Gatekeeper warnings).
- Gmail integration (restricted scope → paid CASA security assessment).
- Notion and cloud LLM providers in the core (Notion stays as an optional connector).
- Auto-update (testers download new releases manually; can be added later).
- Linux.

## 4. Anti-goals (failure even if it "works")

- Any audio, transcript, prompt or personal data leaving the device without the
  user switching on a specific integration.
- The LLM being able to run arbitrary shell commands.
- Landing page claims the app cannot back up (unsupported features shown as available).
- Island that janks, flashes a white frame, steals focus while typing, or blocks
  fullscreen games/videos.
- Shipping secrets (Google client secret, tokens) in the repo.

## 5. Constraints

- Windows 10/11 x64 primary (owner's device: Galaxy Book 6 Pro 16", 3K AMOLED,
  Core Ultra X7 358H). macOS Apple Silicon secondary, built in CI on `macos-14`.
- Minimum tester hardware: 8 GB RAM (16 GB recommended), no dGPU required.
- Model files are downloaded on first run (not bundled) to keep the installer small;
  user consents and sees size before download. Downloads come from Hugging Face.
- Licenses: Qwen3-4B Apache-2.0; whisper.cpp MIT; Whisper weights MIT; Vosk
  Apache-2.0; app MIT. A `THIRD_PARTY_NOTICES.md` lists them.
- Google OAuth in "Testing" publishing status: up to 100 test users added manually by
  the owner in Google Cloud Console; no verification needed for testers.

## 6. Approaches considered

**LLM runtime**
- A. Require users to install Ollama (current code) — extra install, extra service,
  breaks "just works". Rejected.
- B. Bundle `llama-server` binary as a sidecar process — works, but per-platform
  binaries and process management by hand.
- **C. `node-llama-cpp` in the Electron main process (utility process)** — prebuilt
  binaries for Win (CPU/Vulkan/CUDA) and macOS (Metal), native function calling with
  grammar, GGUF download helpers. **Chosen.**

**Speech-to-text**
- A. Web Speech API — does not work in Electron, and is cloud. Rejected.
- B. Vosk for everything — fast but noticeably worse accuracy for free dictation.
- **C. Vosk (small PT + EN models, ~50 MB each) for wake-word spotting with a
  restricted grammar; whisper.cpp (`ggml-small` q5, ~190 MB, multilingual) for
  commands and dictation.** **Chosen.** Owner-owned "Hey Shu" wake-word model via
  openWakeWord can replace Vosk spotting later.
- Porcupine rejected: requires an online-validated access key.

**Dictation insertion**
- A. Simulate typing character by character — slow, breaks with IMEs/accents.
- **B. Clipboard paste: save clipboard → write text → send Ctrl+V (Cmd+V on mac) →
  restore clipboard after ~300 ms.** Same technique used by commercial dictation tools.
  **Chosen.**

**Global push-to-talk key** — Electron `globalShortcut` cannot detect key hold/release,
so use `uiohook-napi` (global keyboard hook, Win + mac) for Right Ctrl down/up (see §13.2).

**Google auth** — desktop OAuth "installed app" flow: system browser + loopback
redirect `http://127.0.0.1:<random port>` + PKCE. Tokens stored with Electron
`safeStorage` (DPAPI / Keychain). Client ID/secret injected at build time from
GitHub Actions secrets (desktop client secrets are not truly secret, but are kept out
of the repo).

## 7. Architecture

```
Electron main process
├── windows/        island (always-on-top, setShape clipping), studio, onboarding
├── platform/       PlatformBridge interface
│     ├── win32.cjs   (existing PowerShell/SMTC/volume code, moved here)
│     └── darwin.cjs  (osascript / open -a / media keys; subset allowed)
├── voice/          utilityProcess "voice-worker"
│     ├── mic capture (renderer getUserMedia → PCM 16 kHz via IPC)
│     ├── wake: Vosk grammar ["hey shu","ei shu","[unk]"]
│     └── stt: whisper.cpp (binding: @kutalia/whisper-node-addon or smart-whisper)
├── brain/          utilityProcess "llm-worker" (node-llama-cpp, Qwen3-4B Q4_K_M)
│     ├── fast path: existing regex intents (instant, no LLM)
│     ├── tool calling: fixed allowlist (below)
│     └── dictation cleanup prompt (remove fillers, punctuation, "tópico" → list)
├── dictation/      uiohook Right-Ctrl hold → record → stt → cleanup → paste
├── integrations/   google (optional): calendar.readonly + calendar.events, tasks
├── store/          JSON in userData + safeStorage for tokens; export/delete
└── models/         downloader with progress, checksum (sha256), resume
Renderer (React): island, studio, onboarding/consent, avatar
```

**Tool allowlist for the LLM** (no free-form shell):
`open_app(name)` (name resolved against a known-apps map + user's pinned apps),
`open_url(url)` (http/https only), `media(action)`, `set_volume(level)`,
`start_timer(seconds,label)`, `screenshot()`, `lock_screen()`, `show_desktop()`,
`add_task(title)`, `add_memory(text)`, `get_time()`, and when Google is on:
`list_events(range)`, `create_event(...)` (requires on-island confirm chip before
writing). The existing `openAppOrCommand` string interpolation into `exec` is replaced
with `execFile`/`shell.openExternal` and validation.

**Voice flow:** wake word heard → island morphs to "listening", eyes widen → whisper
transcribes until 800 ms of silence → fast-path intents, else LLM with tools → result
shown on island (toast / panel) and optionally spoken (Windows SAPI / macOS `say`,
offline TTS). Wake word is off until the user enables it in onboarding.

**Hide behaviour:** modes `always` / `auto` (hide over fullscreen & maximized, current
logic) / `hidden` (only tray, hotkey `Ctrl+Alt+Space`, or wake word bring it back). Voice:
"Ei Shu, se esconde".

## 8. Visual system

- Island surface `#000000` (merges with the AMOLED bezel area). Expanded panels use
  layered near-blacks to avoid OLED black smear and give depth:
  `--surface-0 #000000`, `--surface-1 #0B0B0D`, `--surface-2 #141417`,
  `--surface-3 #1C1C21`, hairlines `rgba(255,255,255,0.08)`. Text `#F5F5F7` /
  `rgba(245,245,247,0.64)` (never pure white on pure black at large sizes).
- Studio window background moves from `#090B10` (blue tint) to the neutral scale.
- One accent (user-chosen eye color, default white as on the landing page).
- Motion: framer-motion springs as the single source (stiffness ~420, damping ~34
  for morphs; content fades with 80–100 ms stagger), matching the landing page
  curves `cubic-bezier(0.32,0.72,0,1)`. Respect "reduce animations" setting and OS
  reduced-motion. Target 120 Hz smooth on the Galaxy Book (avoid animating layout
  properties other than the island size; use transforms for content).
- Eye tracking: eyes offset toward the global cursor (`screen.getCursorScreenPoint`
  polled at 30 Hz only while island is visible), clamped, spring-smoothed, with
  organic blink; mood changes eye shape (existing 10 moods kept).

### 8.1 Reaction system

Shu is expressive beyond blinking. A `ReactionEngine` in the renderer plays named
reactions triggered by app events, with the interactive reference at
`site/reacoes.html` (45 reactions in 7 groups: Thinking, Listening, Done, Emotions,
Energy, System, Interaction).

- Building blocks: eye glyphs (pill, arc, sad, line, x, ring, heart, star, angry),
  eye/face/notch transforms, a center slot (dots, sound bars, check, radar, progress,
  icons) and particles (sparkles, hearts, notes, z, ?, !, tears, blush).
- Each reaction is a short timeline; a new one cancels the current one and the face
  springs back to idle (mouse tracking + organic blink, sometimes double).
- Event map examples: LLM generating → Pensando; tools chained → Processando; wake
  word → Acordou; STT open → Ouvindo; push-to-talk → Ditando; tool success → Feito;
  routine done → Conseguiu!; add_task → Tarefa criada; timer zero → Timer acabou;
  error → Erro; battery <15% → Bateria fraca; charger → Carregando; fullscreen/hide →
  Escondendo; idle 10 min → Entediada; night/DND → Sonolenta/Dormindo; media playing →
  Tocando música; double-click notch → Cócegas; file drag → Arquivo chegando.
- LLM replies may carry a `mood` tag (feliz, rindo, triste, confusa, envergonhada...)
  chosen by the model from the allowed list.
- Intensity setting (Suave / Normal / Expressiva) scales amplitudes; OS reduced motion
  shortens everything. Eye color comes from customization.

## 9. Privacy / LGPD

- First-run onboarding: language, mic permission, wake word on/off, model download
  (size shown), optional Google — each an explicit opt-in. Links to policy and terms.
- Docs in repo and site: `PRIVACY.md` / `TERMS.md` in EN and PT-BR; controller = the
  owner as individual developer, contact via GitHub. States: no telemetry, no servers,
  data stored locally in userData, Google data fetched directly from Google to the
  device and cached locally, how to export/delete, LGPD rights (art. 18).
- Studio → Privacy: "Export my data" (zip of JSON), "Delete everything" (data,
  tokens, models optional), "Disconnect Google" (revokes token).
- Audio is never written to disk except a temporary buffer, deleted after transcription.
- Drafted texts are a starting point, not legal advice.

## 10. Packaging and release

- `productName: "HeyShu"`, `executableName: "HeyShu"`, `appId: dev.zackdartdev.heyshu`.
- Windows: NSIS assisted installer (choose dir, shortcuts, license page = terms),
  artifact `HeyShu-Setup-${version}.exe`; plus portable optional.
- macOS: `dmg` arm64, unsigned (README explains right-click → Open).
- Native modules rebuilt by electron-builder; `asarUnpack` for native binaries.
- GitHub Actions `release.yml`: on tag `v*` → matrix windows-latest + macos-14 →
  build → upload to a draft prerelease. `ci.yml`: typecheck + build on PRs.
- Repo hygiene: `.gitignore` for `node_modules`, `dist`, `release`, models; never
  commit the 405 MB `release/` folder.

## 11. Repository

- `github.com/zackdartdev/heyshu`, public, English. README (what it is, screenshots/GIF,
  features, requirements, install, privacy summary, build from source, roadmap),
  `LICENSE` (MIT), `THIRD_PARTY_NOTICES.md`, `PRIVACY.md`, `TERMS.md`,
  `CONTRIBUTING.md` short, issue templates for bug report.
- First GitHub release `v1.2.0`, marked pre-release (experimental build). v1.0 was the first public version (7,870 downloads); v1.2 is this refinement.
- Landing page lives in `site/` and is deployed with GitHub Pages
  (`zackdartdev.github.io/heyshu`).

## 12. Landing page refinements

- Keep the download counter (real: 7,870 downloads of v1.0) and rating modal; "Novo na
  0.5.0" → "Novo na 1.2".
- Requirements/model table: Qwen3 4B (default, ~2.5 GB) and Qwen3 8B (optional,
  ~5 GB, 16 GB RAM+); drop Llama 3.2 11B.
- Features not in v1.2 (brightness/Wi-Fi/Bluetooth controls, teleprompter, image
  edits by voice, synced lyrics, weather) get an "Em breve" tag or are removed.
- "29 idiomas" → "PT-BR e inglês testados; Whisper suporta dezenas de idiomas".
- Mac labelled "Beta experimental, não assinado".
- Download buttons → GitHub latest release; add Privacy and Terms pages; footer link
  to repo. Keep the existing visual design and animations.
- Hotkeys on the site must match the app (see §13.2).

## 13. Decisions made after builder review

1. **v1.2 scope = this spec only.** Prototype features already in code stay (clipboard
   history, timers, media card, tasks, memory graph, routines, PC diagnostics). Landing
   page demo items with no code — Shelf file drops, teleprompter, synced lyrics,
   album-art color, keep-awake, water/posture reminders, floating detached mode,
   multi-monitor follow, weather, brightness/Wi-Fi/Bluetooth, image edits — get an
   "Em breve" tag; their demo animations stay on the page.
2. **Hotkeys (all configurable in Studio).** Right Alt is AltGr on ABNT2 keyboards, so:
   hold **Right Ctrl** = dictation; **double-tap Right Ctrl** (or wake word) = voice
   command; **Ctrl+Alt+Space** = show/hide island (Alt+Space collides with the Windows
   window menu and PowerToys Run). Hook layer detects the key only when pressed alone
   (no other key during hold). Site text updated to match.
3. **Wake word is "experimental" in v1.2, not a release blocker.** Vosk grammar uses
   phonetic variants ("ei xu", "hey shoe", "ei chu") plus `[unk]`; if the spike shows
   poor accuracy, v1.2 ships with push-to-talk as the primary path and openWakeWord
   training moves to v1.3.
4. **Superseded by §15.2** (six-tier model ladder).
5. **Languages:** UI strings move to an i18n file; PT-BR complete, EN complete for
   onboarding, settings and errors. The language choice also sets STT and LLM reply
   language.
6. **Tasks:** local list is the source of truth. When Google is connected, the user
   picks a default destination (local or Google Tasks); `add_task` follows it. LLM
   context = profile + the 20 most recent memories + today's tasks/events.
7. **Memory budget:** on <16 GB RAM the LLM loads on first use and unloads after 5 min
   idle (first reply ~3–6 s); on ≥16 GB it stays resident. Whisper loads on demand;
   only the wake-word model is always resident. Site states "primeira resposta pode
   levar alguns segundos em PCs com 8 GB".

## 14. Left to the builder

- Exact whisper binding package and Vosk Node binding after a quick compatibility
  spike on Electron 35 (Windows first).
- Splitting the 1k-line components while touching them.
- TTS voice choice, sound effects.
- Exact Studio layout for new settings pages, within the visual system above.
- Whether existing Notion/mobile code is deleted or moved behind a disabled flag.


## 15. Expanded scope for v1.2 (owner request, 2026-11-29)

### 15.1 Shu Chat
A dedicated chat window (also reachable from the island and ShuStudio): streaming
replies from the local model, Markdown, code blocks, attachments (files, images,
screenshots), conversation list stored locally, "thinking" toggle (Qwen3 reasoning
on/off), per-chat model choice, voice input and spoken replies. Reactions (§8.1)
mirror the chat state on the island.

### 15.2 Local model ladder (all Apache-2.0)
| Tier | Model | Size (Q4) | Target hardware |
| --- | --- | --- | --- |
| Mínimo | Qwen3 0.6B | ~0.5 GB | 4 GB RAM, old laptops |
| Leve | Qwen3 1.7B | ~1.1 GB | 6–8 GB RAM |
| Padrão | Qwen3 4B | ~2.5 GB | 8–16 GB RAM (default) |
| Forte | Qwen3 8B | ~5 GB | 16 GB RAM or 6 GB VRAM |
| Avançado | Qwen3 14B | ~9 GB | 32 GB RAM or 12 GB VRAM |
| Máximo | Qwen3 30B-A3B (MoE) | ~18 GB | 32–64 GB RAM; fast for its size |
Plus helper models: Qwen3-VL 4B (vision, for computer use and image questions,
optional), Qwen3-Embedding 0.6B (local document search), Whisper small/base
(speech), Vosk small (wake word), Piper pt-BR/en voices (TTS, MIT).
Onboarding reads RAM/VRAM and recommends a tier; Studio → Models can download,
switch and delete any tier.

### 15.3 Computer use (experimental, adapted)
Shu operates apps for the user, with safety first:
- Primary path: Windows UI Automation tree (macOS Accessibility API) turned into a
  compact text list of clickable/typeable elements → the text model picks actions
  (`click(id)`, `type(id,text)`, `key(combo)`, `scroll`, `open_app`, `wait`).
  Works with any tier ≥ 4B, no vision needed.
- Vision path (optional, Qwen3-VL 4B): screenshot → coordinates, for apps without an
  accessibility tree.
- Guardrails: off by default; visible "Shu is controlling" border + live step list on
  the island; Esc or "Shu, para" stops instantly; max 25 steps per task; asks before
  sending, buying, deleting, or typing into password fields (never types passwords);
  blocklist of security apps/settings; every action logged locally.

### 15.4 Integrations ("everything I have access to")
- **MCP client**: Shu connects to any MCP server the user adds (local stdio or URL),
  so any tool the user has (Notion, GitHub, Slack, databases, filesystem…) becomes a
  Shu tool. Per-server on/off and per-tool "ask first".
- Built-in connectors, all optional: Google (Calendar, Tasks, Drive files list/search),
  Notion (existing code), Obsidian/Markdown vault (local folder), Spotify via media
  keys, local folders for document search.
- Offline-first rule stands: the core never needs a connector.

### 15.5 ShuDrop + Shu Mobile
- ShuDrop: send files and text both ways between PC and phone over the local Wi-Fi
  (no internet, no cloud). Text pasted on the phone lands in the PC clipboard and in
  the ShuDrop history; files land in `Downloads/ShuDrop`.
- Shu Mobile: the phone app served by the exe (installable PWA), opened by QR code:
  ShuDrop, remote control (media, volume, open apps, lock, screenshot), chat with Shu,
  tasks, timers.
- Security fix required: the current mobile server has **no authentication** — anyone
  on the same Wi-Fi can control the PC. v1.2 adds pairing (QR carries a one-time
  token → long-lived device key stored hashed), per-device revoke in Studio, server
  bound only while ShuDrop is enabled, upload size limit, filename sanitizing.

### 15.6 ShuStudio hub
Opened from tray, island, chat or voice ("Ei Shu, abre o Studio"). Sections:
- **Painel** (dashboard): today (events, tasks, timers), PC health (CPU, RAM, disk,
  battery), model status, ShuDrop devices, recent activity.
- **Relatórios**: Shu writes a report on request ("relatório da minha semana",
  "resumo desta pasta", "saúde do PC", "o que fiz hoje") from local data and
  connected sources; saved as Markdown, exportable to PDF/HTML.
- **Chat**, **Modelos**, **Reações & Aparência** (themes: AMOLED black default, dark
  graphite, light; eye color, island shape, intensity), **Integrações** (Google, MCP,
  folders), **ShuDrop**, **Atalhos**, **Rotinas**, **Memória** (graph), **Privacidade**
  (export/delete), **Sobre**.

### 15.7 Extra functions (differentiators)
Shipped in v1.2:
- Daily briefing on first unlock (agenda, tasks, reminders; weather only if online).
- Select text anywhere + `Ctrl+Shift+Space` → summarize / translate / rewrite / explain.
- Offline screen OCR (Windows.Media.Ocr / macOS Vision) → "Shu, o que está escrito aqui?".
- Ask your documents: index chosen folders with local embeddings, answer with sources.
- Meeting notes: record mic (and system audio on Windows) → transcript → summary.
- Clipboard history, timers/Pomodoro, routines, PC diagnostics (existing, refined).
"Em breve" on the site (not v1.2): image edits by voice, synced lyrics, quick
controls (brightness, Wi-Fi, Bluetooth), floating detached mode, multi-monitor
follow, plugin store, Linux.

### 15.8 Site additions
- "Chegando na Shu" section: an interactive mini-app (looks like a small ShuStudio
  window) where visitors click through upcoming features; "Acompanhar no GitHub"
  button (Watch → Releases). No e-mail collection (no backend, LGPD).
- Real download counter: base 7,870 (v1.0) + live sum of `download_count` of every
  asset in this repo's GitHub releases (GitHub REST API, unauthenticated, cached 10 min
  in localStorage, falls back to the last known number).
- Model section shows the six tiers.

### 15.9 Delivery order
1. Repo, site, docs published (this step).
2. Foundation: rename to HeyShu, packaging, AMOLED tokens, i18n, platform bridge,
   secure ShuDrop pairing.
3. Local brain: node-llama-cpp, model ladder + downloader, tools, Shu Chat.
4. Voice: Whisper, wake word, push-to-talk dictation, Piper TTS.
5. Reactions engine in the island.
6. ShuStudio hub (dashboard, reports, themes, models, privacy).
7. Integrations: Google, MCP client, folders/docs search.
8. Computer use (experimental), OCR, selection actions, meeting notes.
9. Installer, CI release `v1.2.0` (Windows + macOS).
