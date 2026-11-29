import React, { useMemo, useState } from 'react';
import { parseMarkdown, type Inline } from './markdown';
import { t } from '../i18n';

function openLink(href: string) {
  window.shuAPI?.openApp(href);
}

function InlineView({ nodes }: { nodes: Inline[] }) {
  return (
    <>
      {nodes.map((n, i) => {
        switch (n.type) {
          case 'text':
            return <React.Fragment key={i}>{n.text}</React.Fragment>;
          case 'code':
            return (
              <code key={i} className="rounded-[5px] bg-[var(--shu-surface3)] px-[5px] py-[1px] font-mono text-[0.88em]">
                {n.text}
              </code>
            );
          case 'bold':
            return <strong key={i} className="font-semibold"><InlineView nodes={n.children} /></strong>;
          case 'italic':
            return <em key={i}><InlineView nodes={n.children} /></em>;
          case 'link':
            return (
              <a
                key={i}
                href={n.href}
                title={n.href}
                onClick={(e) => { e.preventDefault(); openLink(n.href); }}
                className="text-[var(--shu-accent)] underline decoration-[var(--shu-hairline)] underline-offset-[3px] hover:decoration-current"
              >
                <InlineView nodes={n.children} />
              </a>
            );
        }
      })}
    </>
  );
}

function CodeBlock({ lang, text }: { lang: string; text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="my-3 overflow-hidden rounded-[10px] border border-[var(--shu-hairline)] bg-[var(--shu-surface1)]">
      <div className="flex h-8 items-center justify-between px-3 text-[11px] text-[var(--shu-text-muted)]">
        <span>{lang || 'texto'}</span>
        <button
          type="button"
          onClick={() => { window.shuAPI?.copyText(text); setCopied(true); setTimeout(() => setCopied(false), 1400); }}
          className="rounded px-1.5 py-0.5 hover:bg-[var(--shu-surface3)] hover:text-[var(--shu-text)]"
        >
          {copied ? t('chat.copied') : t('chat.copy')}
        </button>
      </div>
      <pre className="overflow-x-auto px-3 pb-3 font-mono text-[12.5px] leading-[1.6] select-text"><code>{text}</code></pre>
    </div>
  );
}

export function Markdown({ text }: { text: string }) {
  const blocks = useMemo(() => parseMarkdown(text), [text]);
  return (
    <div className="select-text text-[14.5px] leading-[1.65]">
      {blocks.map((b, i) => {
        switch (b.type) {
          case 'paragraph':
            return <p key={i} className="my-2 first:mt-0 last:mb-0"><InlineView nodes={b.inline} /></p>;
          case 'heading':
            return (
              <p key={i} className={`mt-4 mb-1.5 font-semibold first:mt-0 ${b.level === 1 ? 'text-[17px]' : 'text-[15.5px]'}`}>
                <InlineView nodes={b.inline} />
              </p>
            );
          case 'code':
            return <CodeBlock key={i} lang={b.lang} text={b.text} />;
          case 'quote':
            return (
              <blockquote key={i} className="my-2 border-l-2 border-[var(--shu-hairline)] pl-3 text-[var(--shu-text-muted)]">
                <InlineView nodes={b.inline} />
              </blockquote>
            );
          case 'list': {
            const Tag = b.ordered ? 'ol' : 'ul';
            return (
              <Tag key={i} className={`my-2 space-y-1 pl-5 ${b.ordered ? 'list-decimal' : 'list-disc'} marker:text-[var(--shu-text-muted)]`}>
                {b.items.map((item, j) => <li key={j}><InlineView nodes={item} /></li>)}
              </Tag>
            );
          }
        }
      })}
    </div>
  );
}
