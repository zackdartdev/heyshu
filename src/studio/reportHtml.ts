import { parseMarkdown, type Inline } from '../chat/markdown';

const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ESCAPES[c]);

function inline(nodes: Inline[]): string {
  return nodes
    .map((n) => {
      switch (n.type) {
        case 'text': return esc(n.text);
        case 'code': return `<code>${esc(n.text)}</code>`;
        case 'bold': return `<strong>${inline(n.children)}</strong>`;
        case 'italic': return `<em>${inline(n.children)}</em>`;
        case 'link': return `<a href="${esc(n.href)}">${inline(n.children)}</a>`;
      }
    })
    .join('');
}

const CSS =
  'body{font:15px/1.6 Inter,"Segoe UI",sans-serif;color:#0a0b0e;max-width:680px;margin:48px auto;padding:0 24px}' +
  'h1{font-size:28px;line-height:1.15;letter-spacing:-.02em}h2{font-size:18px;margin-top:32px}h3{font-size:15px;margin-top:20px}' +
  'pre{background:#f6f7f9;padding:12px;border-radius:10px;white-space:pre-wrap}blockquote{border-left:3px solid #e2e5ea;margin:0;padding-left:12px;color:#525866}';

/** A standalone page for a report: every piece of text is escaped, there are no scripts. */
export function reportHtml(title: string, markdown: string): string {
  const body = parseMarkdown(markdown)
    .map((b) => {
      switch (b.type) {
        case 'heading': return `<h${b.level}>${inline(b.inline)}</h${b.level}>`;
        case 'paragraph': return `<p>${inline(b.inline)}</p>`;
        case 'quote': return `<blockquote>${inline(b.inline)}</blockquote>`;
        case 'code': return `<pre>${esc(b.text)}</pre>`;
        case 'list': {
          const tag = b.ordered ? 'ol' : 'ul';
          return `<${tag}>${b.items.map((i) => `<li>${inline(i)}</li>`).join('')}</${tag}>`;
        }
      }
    })
    .join('\n');
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'"><title>${esc(title)}</title><style>${CSS}</style></head><body>${body}</body></html>`;
}
