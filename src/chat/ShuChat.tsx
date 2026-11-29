import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Paperclip, Plus, Square, ArrowUp, Trash2, X, Minus, Copy, Cpu, ChevronRight } from 'lucide-react';
import type { BrainCatalog, BrainProgress, ChatStreamEvent, ShuChatSummary, ShuChatThread, ToolCall } from '../types';
import { t, setLang, getLang } from '../i18n';
import { Markdown } from './MarkdownView';
import { ModelsPanel } from './ModelsPanel';

type Presence = 'idle' | 'thinking' | 'writing' | 'tool' | 'done';
interface Stream { chatId: string; requestId: string; text: string; thought: string; tools: ToolCall[] }
interface Attachment { name: string; text: string }

const MAX_ATTACHMENT = 200 * 1024;

/** Mini notch in the title bar: the same face as the island, mirroring what the chat is doing. */
function PresenceNotch({ state }: { state: Presence }) {
  return (
    <div className={`shu-notch shu-notch--${state}`} aria-hidden>
      <span className="shu-eye" />
      <span className="shu-eye" />
    </div>
  );
}

function relTime(iso: string) {
  const d = new Date(iso);
  const sameDay = d.toDateString() === new Date().toDateString();
  return sameDay
    ? d.toLocaleTimeString(getLang(), { hour: '2-digit', minute: '2-digit' })
    : d.toLocaleDateString(getLang(), { day: '2-digit', month: 'short' });
}

export function ShuChat() {
  const api = window.shuAPI;
  const [, force] = useState(0);
  const [chats, setChats] = useState<ShuChatSummary[]>([]);
  const [thread, setThread] = useState<ShuChatThread | null>(null);
  const [view, setView] = useState<'chat' | 'models'>('chat');
  const [catalog, setCatalog] = useState<BrainCatalog | null>(null);
  const [progress, setProgress] = useState<Record<string, BrainProgress>>({});
  const [stream, setStream] = useState<Stream | null>(null);
  const [presence, setPresence] = useState<Presence>('idle');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [think, setThink] = useState(false);
  const [draft, setDraft] = useState('');
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [openThoughts, setOpenThoughts] = useState<Record<string, boolean>>({});
  const threadRef = useRef<ShuChatThread | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  threadRef.current = thread;

  const refreshChats = useCallback(() => api?.chatList().then(setChats), [api]);
  const refreshCatalog = useCallback(() => api?.brainCatalog().then(setCatalog), [api]);

  useEffect(() => {
    api?.getStore().then((d: any) => { setLang(d?.shu?.language); setThink(!!d?.brain?.think); force((n) => n + 1); });
    refreshChats();
    refreshCatalog();
    const offStore = api?.on('store-updated', (d: any) => { setLang(d?.shu?.language); force((n) => n + 1); });
    const offProgress = api?.on('brain-progress', (p: BrainProgress) => {
      setProgress((prev) => ({ ...prev, [p.id]: p }));
      if (p.state !== 'downloading') refreshCatalog();
    });
    const offStream = api?.on('chat-stream', (ev: ChatStreamEvent) => {
      if (ev.chatId !== threadRef.current?.id) return;
      switch (ev.kind) {
        case 'start':
          setThread((th) => (th && ev.userMessage ? { ...th, messages: [...th.messages, ev.userMessage] } : th));
          setStream({ chatId: ev.chatId, requestId: ev.requestId, text: '', thought: '', tools: [] });
          setPresence('thinking');
          refreshChats();
          break;
        case 'thought':
          setStream((s) => (s ? { ...s, thought: s.thought + (ev.text || '') } : s));
          break;
        case 'token':
          setStream((s) => (s ? { ...s, text: s.text + (ev.text || '') } : s));
          setPresence('writing');
          break;
        case 'tool':
          setStream((s) => (s && ev.tool ? { ...s, tools: [...s.tools, ev.tool] } : s));
          setPresence('tool');
          break;
        case 'done':
          setThread((th) => (th && ev.message ? { ...th, messages: [...th.messages, ev.message] } : th));
          setStream(null);
          setPresence('done');
          setTimeout(() => setPresence('idle'), 1600);
          refreshChats();
          break;
        case 'error':
          setStream(null);
          setPresence('idle');
          setError(t('chat.error.generic', { msg: ev.text || '' }));
          break;
      }
    });
    return () => { offStore?.(); offProgress?.(); offStream?.(); };
  }, [api, refreshCatalog, refreshChats]);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [thread?.messages.length, stream?.text, stream?.tools.length]);

  const installed = catalog?.models.filter((m) => m.installed) ?? [];
  const hasModel = installed.length > 0;

  async function openChat(id: string) {
    setView('chat');
    setError(null);
    setThread((await api?.chatGet(id)) ?? null);
    inputRef.current?.focus();
  }

  function newChat() {
    setThread(null);
    setView('chat');
    setError(null);
    setDraft('');
    setAttachments([]);
    inputRef.current?.focus();
  }

  async function send() {
    const text = draft.trim();
    if ((!text && !attachments.length) || stream) return;
    setError(null);
    if (!hasModel) {
      setError(t('chat.error.noModel'));
      setView('models');
      return;
    }
    let th = thread;
    if (!th) {
      th = (await api?.chatCreate({ think })) ?? null;
      if (!th) return;
      setThread(th);
      threadRef.current = th;
    }
    setDraft('');
    const files = attachments;
    setAttachments([]);
    setPresence('thinking');
    const res = await api?.chatSend({ chatId: th.id, text, think, attachments: files });
    if (res && !res.ok) {
      setStream(null);
      setPresence('idle');
      if (res.error === 'no-model') { setError(t('chat.error.noModel')); setView('models'); }
      else setError(t('chat.error.generic', { msg: res.error || '' }));
    }
  }

  function stop() {
    if (stream) api?.chatAbort(stream.requestId);
  }

  async function removeChat(id: string) {
    await api?.chatDelete(id);
    if (thread?.id === id) setThread(null);
    refreshChats();
  }

  async function pickModel(id: string) {
    await api?.brainSetActive(id);
    if (thread) await api?.chatSetModel(thread.id, id);
    setThread((th) => (th ? { ...th, model: id } : th));
    refreshCatalog();
  }

  async function onFiles(list: FileList | null) {
    setNotice(null);
    for (const file of Array.from(list || [])) {
      if (file.type.startsWith('image/')) { setNotice(t('chat.attach.image')); continue; }
      if (file.size > MAX_ATTACHMENT) { setNotice(t('chat.attach.tooBig', { name: file.name })); continue; }
      const text = await file.text();
      setAttachments((a) => [...a, { name: file.name, text }].slice(0, 5));
    }
    if (fileRef.current) fileRef.current.value = '';
  }

  const currentModel = thread?.model || catalog?.activeModel || '';
  const messages = thread?.messages ?? [];

  return (
    <div className="flex h-full w-full flex-col bg-[var(--shu-surface0)] text-[var(--shu-text)]">
      <style>{NOTCH_CSS}</style>

      {/* Title bar */}
      <header className="drag-region relative flex h-11 shrink-0 items-center justify-between px-3">
        <span className="pl-1 text-[13px] font-medium text-[var(--shu-text-muted)]">{t('chat.title')}</span>
        <div className="absolute left-1/2 top-0 -translate-x-1/2"><PresenceNotch state={presence} /></div>
        <div className="no-drag flex items-center">
          {([['minimize', Minus, 'window.minimize'], ['maximize', Copy, 'window.maximize'], ['close', X, 'window.close']] as const).map(([action, Icon, label]) => (
            <button key={action} type="button" aria-label={t(label)} title={t(label)} onClick={() => api?.chatWindow(action)}
              className={`grid h-8 w-9 place-items-center rounded-md text-[var(--shu-text-muted)] hover:text-[var(--shu-text)] ${action === 'close' ? 'hover:bg-[var(--shu-danger)]/80' : 'hover:bg-[var(--shu-surface2)]'}`}>
              <Icon size={14} strokeWidth={1.8} />
            </button>
          ))}
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        {/* Sidebar */}
        <aside className="flex w-[248px] shrink-0 flex-col border-r border-[var(--shu-hairline)] bg-[var(--shu-surface0)]">
          <div className="p-3">
            <button type="button" onClick={newChat}
              className="flex h-9 w-full items-center gap-2 rounded-[10px] bg-[var(--shu-surface2)] px-3 text-[13.5px] font-medium hover:bg-[var(--shu-surface3)]">
              <Plus size={15} strokeWidth={2} /> {t('chat.new')}
            </button>
          </div>
          <nav className="min-h-0 flex-1 overflow-y-auto px-2 pb-2" aria-label={t('chat.conversations')}>
            {chats.length === 0 && <p className="px-2 py-3 text-[12.5px] text-[var(--shu-text-muted)]">{t('chat.noChats')}</p>}
            {chats.map((c) => (
              <div key={c.id} className={`group flex items-center rounded-[9px] ${thread?.id === c.id && view === 'chat' ? 'bg-[var(--shu-surface2)]' : 'hover:bg-[var(--shu-surface1)]'}`}>
                <button type="button" onClick={() => openChat(c.id)} className="min-w-0 flex-1 px-2.5 py-2 text-left">
                  <span className="block truncate text-[13.5px]">{c.title}</span>
                  <span className="block text-[11.5px] text-[var(--shu-text-muted)]">{relTime(c.updatedAt)}</span>
                </button>
                <button type="button" aria-label={t('chat.delete')} title={t('chat.delete')} onClick={() => removeChat(c.id)}
                  className="mr-1 grid h-7 w-7 place-items-center rounded-md text-[var(--shu-text-muted)] opacity-0 hover:text-[var(--shu-danger)] focus-visible:opacity-100 group-hover:opacity-100">
                  <Trash2 size={13} />
                </button>
              </div>
            ))}
          </nav>
          <button type="button" onClick={() => { setView('models'); refreshCatalog(); }}
            className={`m-2 flex items-center gap-2.5 rounded-[10px] px-3 py-2.5 text-left ${view === 'models' ? 'bg-[var(--shu-surface2)]' : 'hover:bg-[var(--shu-surface1)]'}`}>
            <Cpu size={15} className="shrink-0 text-[var(--shu-text-muted)]" />
            <span className="min-w-0 flex-1">
              <span className="block text-[13px] font-medium">{t('models.title')}</span>
              <span className="block truncate text-[11.5px] text-[var(--shu-text-muted)]">
                {catalog?.models.find((m) => m.id === catalog.activeModel)?.label || t('chat.error.noModel').split('.')[0]}
              </span>
            </span>
            <ChevronRight size={14} className="text-[var(--shu-text-muted)]" />
          </button>
        </aside>

        {/* Main */}
        <main className="flex min-w-0 flex-1 flex-col">
          {view === 'models' ? (
            <div className="min-h-0 flex-1 overflow-y-auto">
              {error && <p className="mx-auto mt-6 max-w-[680px] px-8 text-[13.5px] text-[var(--shu-warning)]">{error}</p>}
              <ModelsPanel catalog={catalog} progress={progress} onChanged={() => { refreshCatalog(); setError(null); }} />
            </div>
          ) : (
            <>
              <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto">
                <div className="mx-auto w-full max-w-[720px] px-6 py-6">
                  {messages.length === 0 && !stream && (
                    <div className="pt-[14vh]">
                      <h1 className="text-[26px] font-semibold tracking-[-0.015em]">{t('chat.empty.title')}</h1>
                      <p className="mt-2 max-w-[52ch] text-[14.5px] leading-relaxed text-[var(--shu-text-muted)]">{t('chat.empty.body')}</p>
                    </div>
                  )}
                  {messages.map((m) =>
                    m.role === 'user' ? (
                      <div key={m.id} className="my-5 flex justify-end">
                        <div className="max-w-[78%] whitespace-pre-wrap rounded-[16px] rounded-br-[6px] bg-[var(--shu-surface2)] px-4 py-2.5 text-[14.5px] leading-[1.55] select-text">
                          {m.text}
                        </div>
                      </div>
                    ) : (
                      <div key={m.id} className="my-5">
                        {m.thought && (
                          <Thought text={m.thought} open={!!openThoughts[m.id]} onToggle={() => setOpenThoughts((o) => ({ ...o, [m.id]: !o[m.id] }))} />
                        )}
                        {m.tools?.map((tc, i) => <ToolChip key={i} call={tc} />)}
                        {m.text && <Markdown text={m.text} />}
                        {m.aborted && <p className="mt-1 text-[12.5px] text-[var(--shu-text-muted)]">{t('chat.stopped')}</p>}
                        {m.unverified && <p className="mt-1.5 text-[12.5px] text-[var(--shu-warning)]">{t('chat.unverified')}</p>}
                      </div>
                    ),
                  )}
                  {stream && (
                    <div className="my-5" aria-live="polite">
                      {stream.thought && <Thought text={stream.thought} open live onToggle={() => {}} />}
                      {stream.tools.map((tc, i) => <ToolChip key={i} call={tc} />)}
                      {stream.text ? <Markdown text={stream.text} /> : !stream.thought && <p className="text-[14px] text-[var(--shu-text-muted)]">{t('chat.thinking')}</p>}
                    </div>
                  )}
                  {error && <p className="my-4 text-[13.5px] text-[var(--shu-warning)]">{error}</p>}
                </div>
              </div>

              {/* Composer */}
              <div className="mx-auto w-full max-w-[720px] px-6 pb-5">
                {notice && <p className="mb-2 text-[12.5px] text-[var(--shu-text-muted)]">{notice}</p>}
                <div className="rounded-[18px] border border-[var(--shu-hairline)] bg-[var(--shu-surface1)] focus-within:border-[var(--shu-text-muted)]/40">
                  {attachments.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 px-3 pt-3">
                      {attachments.map((a, i) => (
                        <span key={i} className="flex items-center gap-1.5 rounded-full bg-[var(--shu-surface3)] py-1 pl-3 pr-1.5 text-[12px]">
                          {a.name}
                          <button type="button" aria-label={`${t('chat.delete')} ${a.name}`} onClick={() => setAttachments((x) => x.filter((_, j) => j !== i))}
                            className="grid h-4 w-4 place-items-center rounded-full hover:bg-[var(--shu-surface2)]"><X size={10} /></button>
                        </span>
                      ))}
                    </div>
                  )}
                  <textarea
                    ref={inputRef}
                    value={draft}
                    rows={1}
                    autoFocus
                    placeholder={t('chat.placeholder')}
                    onChange={(e) => { setDraft(e.target.value); e.target.style.height = 'auto'; e.target.style.height = `${Math.min(e.target.scrollHeight, 200)}px`; }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); }
                      if (e.key === 'Escape') stop();
                    }}
                    className="block max-h-[200px] w-full resize-none bg-transparent px-4 pt-3.5 pb-1 text-[14.5px] leading-[1.5] outline-none placeholder:text-[var(--shu-text-muted)]"
                  />
                  <div className="flex items-center gap-1 px-2 pb-2">
                    <input ref={fileRef} type="file" multiple hidden onChange={(e) => onFiles(e.target.files)}
                      accept=".txt,.md,.csv,.json,.log,.js,.ts,.tsx,.py,.html,.css,.xml,.yml,.yaml,text/*,image/*" />
                    <IconBtn label={t('chat.attach')} onClick={() => fileRef.current?.click()}><Paperclip size={16} /></IconBtn>
                    <button type="button" aria-pressed={think} title={t('chat.thinkHint')} onClick={() => setThink((v) => !v)}
                      className={`h-8 rounded-full px-3 text-[12.5px] font-medium transition-colors ${think ? 'bg-[var(--shu-accent)] text-[var(--shu-surface0)]' : 'text-[var(--shu-text-muted)] hover:bg-[var(--shu-surface2)] hover:text-[var(--shu-text)]'}`}>
                      {t('chat.think')}
                    </button>
                    {installed.length > 0 && (
                      <select aria-label={t('chat.model')} value={currentModel} onChange={(e) => pickModel(e.target.value)}
                        className="h-8 rounded-full bg-transparent px-2 text-[12.5px] text-[var(--shu-text-muted)] outline-none hover:bg-[var(--shu-surface2)]">
                        {installed.map((m) => <option key={m.id} value={m.id} className="bg-[var(--shu-surface1)]">{m.label}</option>)}
                      </select>
                    )}
                    <div className="flex-1" />
                    {stream ? (
                      <IconBtn label={t('chat.stop')} solid onClick={stop}><Square size={12} fill="currentColor" /></IconBtn>
                    ) : (
                      <IconBtn label={t('chat.send')} solid disabled={!draft.trim() && !attachments.length} onClick={send}><ArrowUp size={16} strokeWidth={2.2} /></IconBtn>
                    )}
                  </div>
                </div>
              </div>
            </>
          )}
        </main>
      </div>
    </div>
  );
}

function IconBtn({ children, label, onClick, solid, disabled }: { children: React.ReactNode; label: string; onClick: () => void; solid?: boolean; disabled?: boolean }) {
  return (
    <button type="button" aria-label={label} title={label} onClick={onClick} disabled={disabled}
      className={`grid h-8 w-8 place-items-center rounded-full transition-[background,opacity] disabled:opacity-30 ${solid ? 'bg-[var(--shu-accent)] text-[var(--shu-surface0)] hover:opacity-90' : 'text-[var(--shu-text-muted)] hover:bg-[var(--shu-surface2)] hover:text-[var(--shu-text)]'}`}>
      {children}
    </button>
  );
}

function Thought({ text, open, live, onToggle }: { text: string; open: boolean; live?: boolean; onToggle: () => void }) {
  return (
    <div className="mb-2">
      <button type="button" onClick={onToggle} aria-expanded={open}
        className="flex items-center gap-1 text-[12.5px] text-[var(--shu-text-muted)] hover:text-[var(--shu-text)]">
        <ChevronRight size={13} className={`transition-transform ${open ? 'rotate-90' : ''}`} />
        {live ? t('chat.thinking') : t('chat.thought')}
      </button>
      {open && (
        <div className="mt-1.5 whitespace-pre-wrap border-l border-[var(--shu-hairline)] pl-3 text-[13px] leading-[1.6] text-[var(--shu-text-muted)] select-text">{text.trim()}</div>
      )}
    </div>
  );
}

function ToolChip({ call }: { call: ToolCall }) {
  const ok = call.result?.ok;
  const detail = call.result?.ok ? call.result.result : call.result?.error;
  return (
    <div className="mb-2 flex items-center gap-2 text-[12.5px]">
      <span className={`h-1.5 w-1.5 rounded-full ${ok ? 'bg-[var(--shu-success)]' : 'bg-[var(--shu-danger)]'}`} />
      <span className="text-[var(--shu-text-muted)]">{t(ok ? 'chat.tool.ok' : 'chat.tool.fail', { name: t(`tool.${call.name}`) === `tool.${call.name}` ? call.name : t(`tool.${call.name}`) })}</span>
      {detail && <span className="truncate text-[var(--shu-text-muted)]/70">{detail}</span>}
    </div>
  );
}

/** The notch face. Eyes are the accent colour; states change shape, never add new elements. */
const NOTCH_CSS = `
.shu-notch{display:flex;align-items:center;justify-content:center;gap:9px;width:84px;height:26px;background:#000;border-radius:0 0 14px 14px;box-shadow:0 0 0 1px var(--shu-hairline)}
.shu-eye{width:9px;height:12px;border-radius:6px;background:var(--shu-accent);transition:height .28s cubic-bezier(.34,1.56,.64,1),width .28s cubic-bezier(.34,1.56,.64,1),border-radius .28s,transform .28s cubic-bezier(.32,.72,0,1),opacity .2s;animation:shu-blink 5.2s infinite}
.shu-eye:nth-child(2){animation-delay:.04s}
.shu-notch--thinking .shu-eye{height:7px;transform:translateY(-2px);animation:shu-think 1.1s ease-in-out infinite}
.shu-notch--thinking .shu-eye:nth-child(2){animation-delay:.18s}
.shu-notch--writing .shu-eye{height:10px;transform:translate(-2px,2px);animation:none}
.shu-notch--tool .shu-eye{width:12px;height:12px;border-radius:50%;animation:none}
.shu-notch--done .shu-eye{height:5px;border-radius:5px 5px 2px 2px;transform:translateY(-1px);animation:none}
@keyframes shu-blink{0%,92%,100%{transform:scaleY(1)}95%{transform:scaleY(.1)}}
@keyframes shu-think{0%,100%{transform:translateY(-2px);opacity:1}50%{transform:translateY(1px);opacity:.55}}
@media (prefers-reduced-motion: reduce){.shu-eye{animation:none!important;transition:none}}
`;
