# Reactions Engine Implementation Plan (phase 5)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The island's face plays the 45 reactions from `site/reacoes.html` whenever something real happens in the app. While Shu listens, the eyes turn into a waveform driven by the real microphone level.

**Architecture:**
- `src/reactions/engine.ts` is a near-literal port of the site's engine. It uses the Web Animations API on DOM refs: notch, face, eyes, pills, centre slot, particles and glow. It keeps the same glyphs, timelines, spring tracking of the mouse and organic blinking.
- `ReactionFace.tsx` renders the static face in the idle notch and hands its refs to the engine.
- `src/reactions/events.ts` is a pure map from app events to reaction names. It is unit-tested.
- Main can trigger a reaction with the `island-react` event. The brain, voice, timer and system pollers use it.

**Tech Stack:** React 19, Web Animations API, Vitest.

**Spec:** `docs/superpowers/specs/2026-11-29-heyshu-design.md` §8.1.

## Global Constraints

- The notch window is clipped to the notch on Windows (setShape). Particles stay inside the notch, scaled to its size (214×54 vs the site's 260×70), never below it.
- A new reaction cancels the current one, and the face springs back to idle tracking.
- Intensity comes from `shu.reactionIntensity` (0.55 / 1 / 1.45). OS reduced motion shortens every animation to about 1 ms, like the site.
- A reaction requested while the face is hidden (expanded panel, toast, compact bar) is kept for 6 s and played when the idle face shows again. Only the latest one is kept.

## Review Focus

1. Two events in quick succession, for example the tool "Feito" right after "Pensando", must not leave the eyes stuck mid-animation. Covered by the engine test `cancel resets`.
2. Reduced motion means no long loops.
3. When the island is hidden (normal mode), the queue never grows; only the latest reaction is kept.
4. The battery reaction must not repeat every poll. It fires only on the downward crossing of 15%. Covered by the events test `battery crossing`.
5. The mic waveform stops when the mic closes, so no rAF loop keeps running.

---

### Task 1: Event → reaction map (pure)
**Files:** `src/reactions/events.ts`, `tests/reactions.test.ts`
- `reactionForVoice(state, prev)`:
  - `woke` → `Acordou`
  - `listening` → `Ouvindo`
  - `dictating` → `Ditando`
  - `thinking` → `Pensando`
  - `idle` with reply → the mood reaction, or `Feito`
  - `idle` with error → `Erro` / `Confusa`
  - pasted text → `Feito`
- `reactionForMood(mood)`: `happy` → `Feliz`, `curious` → `Curiosa`, `surprised` → `Surpresa`, `sleepy` → `Sonolenta`, …
- `reactionForStats(stats, prev)`:
  - `Bateria fraca` when the battery crosses below 15% while discharging;
  - `Carregando` when the charger connects.
- `reactionForTool(name, ok)`:
  - `add_task` → `Tarefa criada`
  - `add_memory` → `Anotado`
  - `start_timer` → `Feito`
  - `media` → `Tocando música`
  - a failure → `Erro`
- Test: every returned name exists in `REACTION_NAMES` (45).

### Task 2: Engine port and ReactionFace
**Files:** `src/reactions/engine.ts`, `src/reactions/ReactionFace.tsx`, `src/styles/island.css`
- `createReactionEngine(refs, { intensity, reduceMotion })` returns `{ play(name), stop(), setIntensity(k), setTracking(on), look(x, y), destroy() }`.
- It exports `REACTION_NAMES` and `REACTION_GROUPS`.
- Glyphs (arc, sad, line, x, ring, heart, star, lens, angry) are SVGs sized for 12×18 eyes.

### Task 3: Wiring
- Island:
  - the idle view uses ReactionFace;
  - the pending reaction is replayed when the face shows again;
  - double-click on the notch → `Cócegas`;
  - a file dragged over → `Arquivo chegando`;
  - the timer reaching zero → `Timer acabou`;
  - first open of the day → `Olá`;
  - 10 min idle → `Entediada`;
  - hours from 23:00 to 06:00 → `Sonolenta` on the hour;
  - media starts → `Tocando música`;
  - compact listening/dictating: a 15-bar waveform with the real mic RMS (sent from `mic.ts`).
- Main:
  - brain tool calls → `reactionForTool`;
  - LLM generation start → `Pensando`;
  - system stats → `reactionForStats`;
  - all of these broadcast `island-react`.
- Studio: Aparência gets a "Ver reações" grid that plays each reaction on the island.

### Task 4: Verification
- Run `scripts/island-reactions-shot.cjs`, which captures several reactions mid-animation in the real island window, and check the captures.
- Run the full test suite, then open the PR.
