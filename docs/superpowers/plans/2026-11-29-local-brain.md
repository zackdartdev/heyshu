# Local Brain + Shu Chat Implementation Plan (phase 3)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Shu answers offline with a local Qwen3 model that the user picks from six tiers, downloads with resume and checksum, calls only allowlisted tools, and talks in a dedicated Shu Chat window.

**Architecture:** `node-llama-cpp` runs inside an Electron `utilityProcess` (`llmWorker.mjs`) so a model load or crash never freezes the island. The main process owns the catalog, downloads, conversations and tool execution (`engine.cjs`); the worker asks main to run a tool and waits for the result. The renderer gets a new `#/chat` route with streaming replies.

**Tech Stack:** Electron 35 (CommonJS main, ESM worker), node-llama-cpp 3.22.4 (exact), React 19 + Tailwind 4, Vitest 3.

**Spec:** `docs/superpowers/specs/2026-11-29-heyshu-design.md` (§7 tool allowlist, §13.6 context, §13.7 memory budget, §15.1 Shu Chat, §15.2 model ladder).

## Global Constraints

- Core stays offline: no network call except a model download the user started, from `https://huggingface.co/Qwen/<repo>/resolve/main/<file>`.
- Model files: official Qwen GGUF repos only, verified by SHA-256 before use (values in Task 1).
- The LLM never reaches a shell: tools go through `safeLaunch.resolveLaunchTarget` and the platform bridge only.
- Memory budget: RAM < 16 GB → model loads on first use and unloads after 5 min idle; ≥ 16 GB → stays loaded.
- LLM context = profile + 20 most recent memories + today's open tasks (§13.6).
- UI strings go through `t()` with PT-BR and EN parity (`tests/i18n.test.ts` enforces it).
- Theme colours via `var(--shu-*)` only; no hard-coded hex in new components.
- Cloud providers (Gemini/Groq/OpenAI/Claude/Ollama) stay as an opt-in fallback, only when the user saved a key.

## Review Focus

1. Download interrupted (app closed, Wi-Fi drops) → next start resumes from the `.part` file, not from zero; a corrupt result is deleted with a clear error. (Task 2 test `resumes a partial file`.)
2. Model output asks for an unknown tool, bad arguments, or `open_app("cmd /c ...")` → rejected with `{ok:false}`, nothing launched. (Task 3 test `rejects`.)
3. User sends a second message or switches model while a reply is streaming → the first request is aborted cleanly, no interleaved tokens. (Task 5 test `aborts the previous request`.)
4. Markdown from the model with `javascript:` links or raw HTML → shown as text, only http(s) links open, in the system browser. (Task 7 test `never emits unsafe links`.)
5. User picks a tier bigger than their RAM → allowed with a warning, never blocked. (Task 1 test `fits`.)

---

### Task 1: Model catalog and hardware recommendation

**Files:** Create `electron/brain/catalog.cjs`; Test `tests/catalog.test.ts`

**Interfaces — Produces:**
- `MODELS: Array<{ id, tier, label, repo, file, bytes, sha256, minRamGB, contextSize }>`
- `getModel(id) -> model | null`
- `recommendTier({ ramGB, vramGB }) -> id`
- `fits(model, { ramGB, vramGB }) -> 'ok' | 'tight' | 'too-big'`
- `downloadUrl(model) -> string`

| id | tier | file | bytes | sha256 | minRamGB |
| --- | --- | --- | --- | --- | --- |
| qwen3-0.6b | Mínimo | Qwen3-0.6B-Q8_0.gguf | 639446688 | 9465e63a22add5354d9bb4b99e90117043c7124007664907259bd16d043bb031 | 4 |
| qwen3-1.7b | Leve | Qwen3-1.7B-Q8_0.gguf | 1834426016 | 061b54daade076b5d3362dac252678d17da8c68f07560be70818cace6590cb1a | 6 |
| qwen3-4b | Padrão | Qwen3-4B-Q4_K_M.gguf | 2497280256 | 7485fe6f11af29433bc51cab58009521f205840f5b4ae3a32fa7f92e8534fdf5 | 8 |
| qwen3-8b | Forte | Qwen3-8B-Q4_K_M.gguf | 5027783488 | d98cdcbd03e17ce47681435b5150e34c1417f50b5c0019dd560e4882c5745785 | 16 |
| qwen3-14b | Avançado | Qwen3-14B-Q4_K_M.gguf | 9001752960 | 500a8806e85ee9c83f3ae08420295592451379b4f8cf2d0f41c15dffeb6b81f0 | 32 |
| qwen3-30b-a3b | Máximo | Qwen3-30B-A3B-Q4_K_M.gguf | 18556685824 | 0d003f6662faee786ed5da3e31b29c978de5ae5d275c8794c606a7f3c01aa8f5 | 32 |

Repo = `Qwen/<file prefix>-GGUF` (e.g. `Qwen/Qwen3-4B-GGUF`).

- [ ] Tests:
  - `recommendTier({ramGB:4})` → `qwen3-0.6b`; `{ramGB:8}` → `qwen3-1.7b`; `{ramGB:16}` → `qwen3-4b`;
    `{ramGB:16, vramGB:8}` → `qwen3-8b`; `{ramGB:32, vramGB:12}` → `qwen3-14b`; `{ramGB:64}` → `qwen3-30b-a3b`.
  - `fits(getModel('qwen3-14b'), {ramGB:8})` → `'too-big'`; 4B on 8 GB → `'tight'`; 4B on 16 GB → `'ok'`.
  - Every SHA-256 matches `/^[0-9a-f]{64}$/`.
  - `downloadUrl(4B)` → `https://huggingface.co/Qwen/Qwen3-4B-GGUF/resolve/main/Qwen3-4B-Q4_K_M.gguf`.
- [ ] Rule for `recommendTier`: pick the biggest model whose `minRamGB <= ramGB` with these exceptions:
  - RAM exactly 8 GB → 1.7B. The OS and other apps leave too little for 4B at 8 GB; 4B stays allowed as `'tight'`.
  - 8B needs 16 GB RAM plus ≥ 6 GB VRAM.
  - 14B needs ≥ 12 GB VRAM or 48 GB RAM.
  - 30B-A3B needs ≥ 48 GB RAM.
- [ ] Commit `feat(brain): Qwen3 model ladder with checksums and tier recommendation`.

### Task 2: Resumable, verified downloader

**Files:** Create `electron/brain/downloader.cjs`; Test `tests/downloader.test.ts`

**Interfaces — Produces:** `downloadFile({ url, dest, sha256, bytes, onProgress?, signal? }) -> Promise<{ ok: true, path } | { ok: false, error: 'checksum' | 'aborted' | 'network' | 'disk' }>`
- Writes to `dest + '.part'` and sends `Range: bytes=<partSize>-` when the part file exists.
- Hashes the existing part bytes first, then the stream; renames to `dest` only after size and hash match.
- Follows up to 5 redirects (Hugging Face → CDN).
- `onProgress({ received, total })` at most every 250 ms.

- [ ] Tests, each against a local `http.createServer` that supports `Range` and one 302 redirect:
  - `downloads and verifies`;
  - `resumes a partial file`: pre-write the first half into `.part`, then assert the server saw `Range: bytes=<half>-` and the final hash matches;
  - `deletes on checksum mismatch` (error `'checksum'`, no `dest`, no `.part`);
  - `aborts`: the `AbortController` fires mid-stream, the result is `'aborted'`, and `.part` is kept for resume.
- [ ] Commit `feat(brain): resumable sha256-verified model downloader`.

### Task 3: Tool allowlist

**Files:** Create `electron/brain/tools.cjs`; Test `tests/tools.test.ts`

**Interfaces:**
- **Consumes:** `resolveLaunchTarget`, and the bridge functions `openAppOrCommand`, `sendMediaKey`, `setSystemVolume`, `captureScreenshot`, `lockScreen` and `showDesktop`.
- **Produces:**
  - `TOOL_SPECS`: an object of `name → { description, params }`, where `params` is a JSON schema used for node-llama-cpp functions.
  - `runTool(name, args, ctx) -> Promise<{ ok, result?, error? }>`, where `ctx = { bridge, store, hooks, userApps }`.

Tools:
- `open_app(name)`
- `open_url(url)` (kind must be `url`)
- `media(action ∈ playpause|next|prev)`
- `set_volume(level 0–100)`
- `start_timer(seconds 1–86400, label?)`
- `screenshot()`, `lock_screen()`, `show_desktop()`
- `add_task(title ≤ 200)`, `add_memory(text ≤ 500)`
- `get_time()`

- [ ] Tests (fake bridge records calls):
  - `open_app('spotify')` calls the bridge;
  - `add_task` adds to `store.getAll().tasks` with `source:'shu'`;
  - `rejects`:
    - unknown tool;
    - `open_app('cmd /c calc')`;
    - `open_url('javascript:alert(1)')` and `open_url('spotify:')`;
    - `set_volume(300)` is clamped to 100;
    - `start_timer(0)`;
    - `add_task('')`;
    - in each rejected case, no bridge call was made.
- [ ] Commit `feat(brain): allowlisted tools for the local model`.

### Task 4: Conversations and prompt context

**Files:** Create `electron/brain/conversations.cjs`; Modify `electron/services/store.cjs` (defaults `brain: { activeModel: null }` and `chats: []`); Test `tests/conversations.test.ts`

**Interfaces — Produces:**
- `createChat(data, { model, think }) -> chat`
- `appendMessage(data, chatId, { role, text, ... }) -> message`
- `listChats(data) -> [{ id, title, updatedAt, model }]`, newest first
- `deleteChat(data, id) -> boolean`
- `buildSystemPrompt(data, { now }) -> string`

Limits and rules:
- Title = first user message cut to 48 chars.
- Max 200 chats: the oldest is dropped.
- Max 400 messages per chat: the oldest is dropped.

- [ ] Tests:
  - title and ordering;
  - both caps;
  - `buildSystemPrompt` includes the user name, exactly the 20 newest memories, only not-done tasks, and the current language (EN when `shu.language === 'en'`);
  - the prompt does **not** list the tools (node-llama-cpp documents them in Qwen's native format; a second listing made 0.6B narrate actions instead of calling them, see `scripts/brain-eval.cjs`).
- [ ] Commit `feat(brain): local conversations and grounded system prompt`.

### Task 5: LLM worker and engine

**Files:**
- Create `electron/brain/llmWorker.mjs` and `electron/brain/engine.cjs`
- Test `tests/engine.test.ts`, with a fake worker injected through `createEngine({ spawnWorker })`

**Interfaces:**
- **Produces:** `createEngine({ spawnWorker, modelsDir, totalRamGB, runTool, idleMs = 300000 })`, which returns:
  - `status()`, returning `{ loadedModel, busy }`
  - `chat({ requestId, modelId, messages, systemPrompt, think, onToken, onThought, onTool }) -> Promise<{ text, aborted }>`
  - `abort(requestId)`
  - `unload()`
- **Worker protocol** (messages over `process.parentPort`):
  - main → worker: `load{path,contextSize}`, `chat{requestId,messages,systemPrompt,think,tools}`, `abort{requestId}`, `tool-result{callId,result}`, `unload`
  - worker → main: `loaded`, `token{requestId,text}`, `thought{requestId,text}`, `tool{requestId,callId,name,args}`, `done{requestId,text}`, `error{requestId,message}`
- **Worker implementation:**
  - `getLlama()`, `loadModel`, `createContext`, and a `LlamaChatSession` with `QwenChatWrapper`.
  - Thinking off → append `/no_think` to the user turn. Thoughts arrive as response segments of type `thought`.
  - Tools come from `defineChatSessionFunction`, built from `TOOL_SPECS`. Each handler posts `tool` and awaits the matching `tool-result`.

- [ ] Tests (fake worker):
  - streams tokens in order;
  - a tool round-trip calls `runTool`;
  - `aborts the previous request` when a new chat starts;
  - unloads after `idleMs` when `totalRamGB < 16` (fake timers);
  - never unloads at 16 GB;
  - a worker crash rejects the pending chat with an error and the next chat respawns.
- [ ] Manual smoke (not CI):
  - download `qwen3-0.6b`;
  - run `node scripts/brain-smoke.mjs`, which asks "abre o spotify" and must print a tool call `open_app`.
- [ ] Commit `feat(brain): node-llama-cpp worker in a utility process`.

### Task 6: Wire into main, preload and askShu

**Files:**
- Modify `electron/main.cjs`, `electron/preload.cjs`, `electron/services/aiBrain.cjs`, `src/types.ts`, `src/i18n/*.ts`
- Modify `package.json`: `asarUnpack` gets `node_modules/node-llama-cpp/**` and `node_modules/@node-llama-cpp/**`

**Interfaces — Produces:**

IPC handlers:
- `brain:catalog` returns models with `installed`, `fits`, `recommended`, plus `{ ramGB, vramGB, activeModel }`.
- `brain:download`, `brain:cancel-download`, `brain:delete-model`, `brain:set-active`.
- `chat:list`, `chat:get`, `chat:create`, `chat:delete`, `chat:send{chatId,text,think,attachments}`, `chat:abort`.

Events:
- `brain-progress{id,received,total,state}`
- `chat-stream{chatId,requestId,kind:'token'|'thought'|'tool'|'done'|'error',text?}`

Paths and askShu:
- Models live in `userData/models`.
- `askShu` order:
  1. the existing fast path;
  2. the local model, if the active model is installed;
  3. cloud providers, only if a key is saved;
  4. the fallback text "Baixe um modelo em Shu Chat → Modelos".

- [ ] Test (extend `tests/tools.test.ts`): `askShu` prefers the local engine when the active model is installed. Inject the engine via the hooks; no cloud fetch happens.
- [ ] `npx tsc --noEmit` is clean; `npm test` passes.
- [ ] Commit `feat(brain): local model wired into Shu, IPC for chat and models`.

### Task 7: Shu Chat window

**Files:**
- Create `src/chat/ShuChat.tsx`, `src/chat/Markdown.tsx`, `src/chat/markdown.ts` (parser), `src/chat/ModelsPanel.tsx`
- Modify `src/App.tsx` (route `#/chat`), `electron/main.cjs` (`createChatWindow()`, a tray item, IPC `window:open-chat`), `src/components/IslandPanels.tsx` (button "Abrir chat")
- Test `tests/markdown.test.ts`

**Interfaces — Consumes:** Task 6 IPC.

**Produces:** `parseMarkdown(src) -> Block[]`, where `Block` is `heading | paragraph | code{lang,text} | list{ordered,items} | quote`. Inline tokens are `text | bold | italic | code | link{href}`.

**Window layout:**
- Frameless, 980×680, background `var(--shu-surface0)`.
- Left: conversation list and "Nova conversa".
- Centre: streamed messages. Thought blocks are collapsible ("Pensamento").
- Bottom: input, the "Pensar" toggle, model selector, and attach-text-file control (≤ 200 KB, inlined as a fenced block).
- An image attachment shows "precisa do modelo de visão (em breve)".
- The Models tab lists the six tiers: size, a fit badge, the recommended mark, download/cancel with progress, delete, and "Usar".

- [ ] Tests:
  - fenced code keeps its language;
  - nested lists render one level deep;
  - `never emits unsafe links`: `[x](javascript:alert(1))`, `<script>` and `<img onerror>` all come out as plain text; only `http(s)` hrefs survive.
- [ ] Rendering uses React elements only, with no `dangerouslySetInnerHTML`. Links call `shuAPI.openApp(url)`, which goes through `safeLaunch`.
- [ ] Visual check in the running app: dark and light themes, streaming, abort, model download progress.
- [ ] Commit `feat(chat): Shu Chat window with streaming, models panel and safe markdown`.

## Outcome notes (2026-11-29)

- `scripts/brain-eval.cjs` (8 cases, real prompt): Qwen3 4B 8/8, Qwen3 0.6B 1–6/8 depending on prompt wording.
  So 0.6B/1.7B (`reliableTools: false`) run the island's direct commands first in Shu Chat, and every
  reply that claims an action no tool performed is flagged `unverified` and labelled in the chat.
- `recommendTier`: 8B now needs ≥ 6 GB of dedicated VRAM; a 32 GB laptop with only an integrated GPU gets 4B (the default).
- Smoke on the dev machine (32 GB, Intel Arc B390, Vulkan): first reply with 4B ~16 s including load, then 0.7–3.5 s.

