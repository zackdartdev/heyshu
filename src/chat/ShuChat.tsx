import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Paperclip, Plus, Square, ArrowUp, Trash2, X, Minus, Copy, ChevronRight } from 'lucide-react';
import type { BrainCatalog, BrainProgress, ChatStreamEvent, ShuChatSummary, ShuChatThread, ToolCall } from '../types';
import { t, setLang, getLang } from '../i18n';
import { Markdown } from './MarkdownView';
import { ModelsPanel } from './ModelsPanel';
import '../styles/shu-app.css';

type Presence = 'idle' | 'thinking' | 'writing' | 'tool' | 'done';
interface Stream { chatId: string; requestId: string; text: string; thought: string; tools: ToolCall[] }
interface Attachment { name: string; text: string }

const MAX_ATTACHMENT = 200 * 1024;
const SUGGESTIONS = ['chat.suggest.1', 'chat.suggest.2', 'chat.suggest.3'] as const;

/** The site's .mini-pill: Shu's eyes, reacting to what the chat is doing. */
export function MiniPill({ state = 'idle' }: { state?: Presence }) {
  return (
    <span className="mini-pill" data-state={state} aria-hidden>
      <span className="shu-eye" />
      <span className="shu-eye" />
    </span>
  );
}

function relTime(iso: string) {
  const d = new Date(iso);
  const sameDay = d.toDateString() === new Date().toDateString();
  return sameDay
    ? d.toLocaleTimeString(getLang(), { hour: '2-digit', minute: '2-digit' })
    : d.toLocaleDateString(getLang(), { day: '2-digit', month: 'short' });
}

const toolLabel = (name: string) => (t(`tool.${name}`) === `tool.${name}` ? name : t(`tool.${name}`));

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
  const activeLabel = catalog?.models.find((m) => m.id === (thread?.model || catalog?.activeModel))?.label;
  const recommendedLabel = catalog?.models.find((m) => m.id === catalog.recommended)?.label;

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

  async function send(textOverride?: string) {
    const text = (textOverride ?? draft).trim();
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
    if (inputRef.current) inputRef.current.style.height = 'auto';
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
  const empty = messages.length === 0 && !stream;

  return (
    <div className="shu-app">
      {/* Sidebar: .coming-side */}
      <aside className="cf-side">
        <div className="cf-brand drag-region">
          <MiniPill state={presence} />
          {t('chat.title')}
        </div>
        <button type="button" className="cf-btn cf-new" onClick={newChat}>
          <Plus size={15} strokeWidth={2.2} /> {t('chat.new')}
        </button>

        <nav className="cf-list" aria-label={t('chat.conversations')}>
          {chats.length === 0 && <p className="cf-empty">{t('chat.noChats')}</p>}
          {chats.map((c) => (
            <div key={c.id} className="cf-chat-row">
              <button type="button" className="cf-btn" aria-selected={thread?.id === c.id && view === 'chat'} onClick={() => openChat(c.id)}>
                <span className="cf-btn-title">{c.title}</span>
                <small>{relTime(c.updatedAt)}</small>
              </button>
              <button type="button" className="cf-del" aria-label={`${t('chat.delete')}: ${c.title}`} title={t('chat.delete')} onClick={() => removeChat(c.id)}>
                <Trash2 size={13} />
              </button>
            </div>
          ))}
        </nav>

        <div className="cf-side-foot">
          <button type="button" className="cf-btn" aria-selected={view === 'models'} onClick={() => { setView('models'); refreshCatalog(); }}>
            <span className="cf-btn-title">{t('models.title')}</span>
            <small>{catalog?.models.find((m) => m.id === catalog.activeModel)?.label || t('models.none')}</small>
          </button>
        </div>
      </aside>

      {/* Main: .coming-main */}
      <main className="cf-main">
        <header className="cf-titlebar drag-region">
          <div className="no-drag" style={{ display: 'flex', gap: 2 }}>
            {([['minimize', Minus, 'window.minimize'], ['maximize', Copy, 'window.maximize'], ['close', X, 'window.close']] as const).map(([action, Icon, label]) => (
              <button key={action} type="button" aria-label={t(label)} title={t(label)} onClick={() => api?.chatWindow(action)} className={`cf-winbtn ${action === 'close' ? 'close' : ''}`}>
                <Icon size={14} strokeWidth={1.8} />
              </button>
            ))}
          </div>
        </header>

        {view === 'models' ? (
          <div className="cf-scroll">
            <div className="cf-column">
              {error && <p className="cf-note warn" style={{ marginBottom: 14 }}>{error}</p>}
              <ModelsPanel catalog={catalog} progress={progress} onChanged={() => { refreshCatalog(); setError(null); }} />
            </div>
          </div>
        ) : (
          <>
            <div ref={scrollRef} className="cf-scroll">
              <div className="cf-column">
                {empty ? (
                  <div className="cf-pane" style={{ paddingTop: '9vh' }}>
                    {hasModel ? (
                      <span className="cf-status">{t('chat.empty.status', { model: activeLabel || '' })}</span>
                    ) : (
                      <span className="cf-status soon">{t('models.none')}</span>
                    )}
                    <h3>{t('chat.empty.title')}</h3>
                    <p className="lead">{t('chat.empty.body')}</p>
                    {hasModel ? (
                      <div className="cf-mock">
                        {SUGGESTIONS.map((k) => (
                          <button key={k} type="button" className="cf-row" onClick={() => send(t(k))}>
                            <b>{t(k)}</b>
                            <ChevronRight size={14} className="sub" />
                          </button>
                        ))}
                      </div>
                    ) : (
                      <button type="button" className="cf-primary" style={{ alignSelf: 'flex-start' }} onClick={() => { setView('models'); refreshCatalog(); }}>
                        {t('chat.empty.download', { model: recommendedLabel || 'Qwen3 4B' })}
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="cf-thread">
                    {messages.map((m) =>
                      m.role === 'user' ? (
                        <div key={m.id} className="cf-bubble me">{m.text}</div>
                      ) : (
                        <div key={m.id} className="cf-shu-block">
                          {m.thought && <Thought text={m.thought} open={!!openThoughts[m.id]} onToggle={() => setOpenThoughts((o) => ({ ...o, [m.id]: !o[m.id] }))} />}
                          {m.tools?.map((tc, i) => <ToolStep key={i} call={tc} />)}
                          {m.text && <div className="cf-bubble shu"><Markdown text={m.text} /></div>}
                          {m.aborted && <p className="cf-note">{t('chat.stopped')}</p>}
                          {m.unverified && <p className="cf-note warn">{t('chat.unverified')}</p>}
                        </div>
                      ),
                    )}
                    {stream && (
                      <div className="cf-shu-block" aria-live="polite">
                        {stream.thought && <Thought text={stream.thought} open live onToggle={() => {}} />}
                        {stream.tools.map((tc, i) => <ToolStep key={i} call={tc} />)}
                        <div className="cf-bubble shu">
                          {stream.text ? <Markdown text={stream.text} /> : <span className="cf-typing" aria-label={t('chat.thinking')}><span /><span /><span /></span>}
                        </div>
                      </div>
                    )}
                    {error && <p className="cf-note warn">{error}</p>}
                  </div>
                )}
              </div>
            </div>

            {/* Composer: a .cf-mock */}
            <div className="cf-composer">
              {notice && <p className="cf-note" style={{ marginBottom: 8 }}>{notice}</p>}
              <div className="cf-mock">
                {attachments.length > 0 && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, padding: '6px 6px 0' }}>
                    {attachments.map((a, i) => (
                      <span key={i} className="cf-chip">
                        {a.name}
                        <button type="button" className="cf-icon" style={{ width: 18, height: 18 }} aria-label={`${t('chat.removeAttachment')} ${a.name}`} onClick={() => setAttachments((x) => x.filter((_, j) => j !== i))}>
                          <X size={10} />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
                <textarea
                  ref={inputRef}
                  value={draft}
                  rows={1}
                  autoFocus
                  aria-label={t('chat.placeholder')}
                  placeholder={t('chat.placeholder')}
                  onChange={(e) => { setDraft(e.target.value); e.target.style.height = 'auto'; e.target.style.height = `${Math.min(e.target.scrollHeight, 200)}px`; }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); }
                    if (e.key === 'Escape') stop();
                  }}
                />
                <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                  <input ref={fileRef} type="file" multiple hidden onChange={(e) => onFiles(e.target.files)}
                    accept=".txt,.md,.csv,.json,.log,.js,.ts,.tsx,.py,.html,.css,.xml,.yml,.yaml,text/*,image/*" />
                  <button type="button" className="cf-icon" aria-label={t('chat.attach')} title={t('chat.attach')} onClick={() => fileRef.current?.click()}>
                    <Paperclip size={16} />
                  </button>
                  <button type="button" className="cf-ghost cf-toggle" aria-pressed={think} title={t('chat.thinkHint')} onClick={() => setThink((v) => !v)}>
                    {t('chat.think')}
                  </button>
                  {installed.length > 0 && (
                    <select aria-label={t('chat.model')} value={currentModel} onChange={(e) => pickModel(e.target.value)}>
                      {installed.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
                    </select>
                  )}
                  <div style={{ flex: 1 }} />
                  {stream ? (
                    <button type="button" className="cf-send" aria-label={t('chat.stop')} title={t('chat.stop')} onClick={stop}><Square size={11} fill="currentColor" /></button>
                  ) : (
                    <button type="button" className="cf-send" aria-label={t('chat.send')} title={t('chat.send')} disabled={!draft.trim() && !attachments.length} onClick={() => send()}>
                      <ArrowUp size={16} strokeWidth={2.4} />
                    </button>
                  )}
                </div>
              </div>
            </div>
          </>
        )}
      </main>
    </div>
  );
}

function Thought({ text, open, live, onToggle }: { text: string; open: boolean; live?: boolean; onToggle: () => void }) {
  return (
    <>
      <button type="button" className="cf-ghost" style={{ padding: '2px 6px', marginLeft: -6 }} onClick={onToggle} aria-expanded={open}>
        <ChevronRight size={13} style={{ transition: 'transform 380ms', transform: open ? 'rotate(90deg)' : 'none' }} />
        {live ? t('chat.thinking') : t('chat.thought')}
      </button>
      {open && <div className="cf-thought">{text.trim()}</div>}
    </>
  );
}

/** A tool call, drawn as the site's .cf-steps item. */
function ToolStep({ call }: { call: ToolCall }) {
  const ok = call.result?.ok;
  const detail = ok ? call.result.result : call.result?.error;
  return (
    <div className="cf-step">
      <i className={ok ? 'done' : 'fail'}>{ok ? '✓' : '!'}</i>
      <span>{t(ok ? 'chat.tool.ok' : 'chat.tool.fail', { name: toolLabel(call.name) })}</span>
      {detail && <span className="detail">{detail}</span>}
    </div>
  );
}
