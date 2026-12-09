<div align="center">

# Shu Island

**A free, offline-first voice assistant that lives in a black notch at the top of your screen.**

Windows 10/11 · macOS (Apple Silicon, beta) · Local AI · No account · No cloud

[Website](https://zackdartdev.github.io/heyshu/) · [Download](https://github.com/zackdartdev/heyshu/releases) · [Reactions preview](https://zackdartdev.github.io/heyshu/reacoes.html) · [Design](docs/superpowers/specs/2026-11-29-heyshu-design.md)

</div>

---

| Device | Download |
| --- | --- |
| Windows 10/11 (64-bit) | [HeyShu-Setup.exe](https://github.com/zackdartdev/heyshu/releases/latest/download/HeyShu-Setup.exe) |
| Mac (Apple Silicon, experimental) | [HeyShu-mac-arm64.dmg](https://github.com/zackdartdev/heyshu/releases/latest/download/HeyShu-mac-arm64.dmg) |
| Phone (Android, iPhone) | No install: scan the QR code in ShuStudio → ShuDrop e celular |

> **Status: v1.2 beta (experimental).** v1.0 reached 7,870 downloads.
> v1.2 is a ground-up refinement: local models, real voice, ShuStudio, ShuDrop and more.
> Builds are unsigned, so Windows SmartScreen and macOS Gatekeeper will warn on first launch.

## What Shu does

- **Lives in the notch.** An always-on-top dynamic island with spring animations, 45+ expressive
  reactions (thinking, listening, done, error, sleepy…) and eyes that follow your cursor.
  Hides itself over fullscreen games and videos, or whenever you ask.
- **Runs its own AI.** Qwen3 models run inside the app through llama.cpp. Pick the size that fits
  your PC, from 0.6B for old laptops to 30B-A3B for workstations.
- **Wakes on "Hey Shu" / "Ei, Shu".** Wake word and speech recognition run locally (Vosk + Whisper).
- **Dictates into any app.** Hold Right Ctrl, speak, release: clean text appears wherever your cursor is.
- **Controls your PC.** Open apps, media, volume, timers, screenshots, lock, routines, PC health.
- **Shu Chat.** A dedicated chat window with streaming replies, attachments and local history.
- **ShuStudio.** Dashboard, reports, themes (AMOLED black by default), models, shortcuts, privacy.
- **ShuDrop + Shu Mobile.** Send files and text between phone and PC over your Wi-Fi, no cloud.
- **Optional integrations.** Google Calendar/Tasks/Drive, Notion, Obsidian folders and any MCP server.
- **Computer use (experimental).** Shu can operate apps for you, with a visible border, a hard stop
  on `Esc`, and confirmation before anything risky.

## Local models

| Tier | Model | Download | Suggested hardware |
| --- | --- | --- | --- |
| Minimum | Qwen3 0.6B | ~0.5 GB | 4 GB RAM |
| Light | Qwen3 1.7B | ~1.1 GB | 6–8 GB RAM |
| **Default** | **Qwen3 4B** | ~2.5 GB | 8–16 GB RAM |
| Strong | Qwen3 8B | ~5 GB | 16 GB RAM or 6 GB VRAM |
| Advanced | Qwen3 14B | ~9 GB | 32 GB RAM or 12 GB VRAM |
| Maximum | Qwen3 30B-A3B (MoE) | ~18 GB | 48 GB+ RAM or 24 GB VRAM |

Shu reads your RAM and GPU on first launch and recommends a tier. Models are downloaded once,
with your consent, and everything works offline afterwards. All Qwen3 models are Apache-2.0.

## Shortcuts (configurable)

| Shortcut | Action |
| --- | --- |
| "Hey Shu" / "Ei, Shu" | Voice command |
| Hold `Right Ctrl` | Dictate into the focused app |
| Double-tap `Right Ctrl` | Voice command without the wake word |
| `Ctrl + Alt + Space` | Show / hide the island |
| `Ctrl + Shift + Space` | Act on selected text (summarize, translate, rewrite) |
| `Esc` | Collapse the island / stop computer use |

## Privacy

Shu has no servers and collects no telemetry. Audio, transcripts, chats and files stay on your
device. Optional integrations talk directly from your PC to that service, only after you connect
them. See [PRIVACY.md](PRIVACY.md) and [TERMS.md](TERMS.md) (English and Brazilian Portuguese, LGPD).

## Build from source

Requirements: Node.js 20+, Windows 10/11 x64 or macOS on Apple Silicon.

```bash
npm install
npm run dev          # renderer + Electron in development mode
npm run build:exe    # Windows installer in release/
```

## Project layout

```
electron/   main process: windows, services (AI, system bridge, ShuDrop server, store)
src/        React renderer: island, ShuStudio, avatar, memory graph
mobile/     Shu Mobile (PWA served by the desktop app)
site/       landing page and reactions preview (GitHub Pages)
docs/       design documents
```

## Roadmap

See the [design document](docs/superpowers/specs/2026-11-29-heyshu-design.md), section 15.9, for the
delivery order of v1.2.

## License

[MIT](LICENSE) © 2026 zackdartdev. Third-party components are listed in
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
