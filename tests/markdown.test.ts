import { describe, it, expect } from 'vitest';
import { parseMarkdown, parseInline } from '../src/chat/markdown';

describe('parseMarkdown', () => {
  it('keeps fenced code and its language, even unterminated while streaming', () => {
    expect(parseMarkdown('Veja:\n```ts\nconst a = 1;\n```\nfim')).toEqual([
      { type: 'paragraph', inline: [{ type: 'text', text: 'Veja:' }] },
      { type: 'code', lang: 'ts', text: 'const a = 1;' },
      { type: 'paragraph', inline: [{ type: 'text', text: 'fim' }] },
    ]);
    expect(parseMarkdown('```py\nprint(1)')).toEqual([{ type: 'code', lang: 'py', text: 'print(1)' }]);
  });

  it('parses headings, quotes and lists', () => {
    const blocks = parseMarkdown('## Plano\n- um\n- **dois**\n\n1. a\n2. b\n> cuidado');
    expect(blocks[0]).toEqual({ type: 'heading', level: 2, inline: [{ type: 'text', text: 'Plano' }] });
    expect(blocks[1]).toMatchObject({ type: 'list', ordered: false });
    expect((blocks[1] as any).items[1]).toEqual([{ type: 'bold', children: [{ type: 'text', text: 'dois' }] }]);
    expect(blocks[2]).toMatchObject({ type: 'list', ordered: true, items: [[{ type: 'text', text: 'a' }], [{ type: 'text', text: 'b' }]] });
    expect(blocks[3]).toMatchObject({ type: 'quote' });
  });

  it('joins soft-wrapped lines into one paragraph', () => {
    expect(parseMarkdown('linha um\nlinha dois')).toEqual([
      { type: 'paragraph', inline: [{ type: 'text', text: 'linha um linha dois' }] },
    ]);
  });
});

describe('parseInline', () => {
  it('handles code, bold, italic and links', () => {
    expect(parseInline('use `npm test` e **pronto** _ok_ [site](https://heyshu.dev)')).toEqual([
      { type: 'text', text: 'use ' },
      { type: 'code', text: 'npm test' },
      { type: 'text', text: ' e ' },
      { type: 'bold', children: [{ type: 'text', text: 'pronto' }] },
      { type: 'text', text: ' ' },
      { type: 'italic', children: [{ type: 'text', text: 'ok' }] },
      { type: 'text', text: ' ' },
      { type: 'link', href: 'https://heyshu.dev', children: [{ type: 'text', text: 'site' }] },
    ]);
  });

  it('never emits unsafe links', () => {
    const all = JSON.stringify([
      parseInline('[x](javascript:alert(1))'),
      parseInline('[x](file:///C:/Windows)'),
      parseInline('[x](data:text/html,oi)'),
      parseMarkdown('<script>alert(1)</script>\n<img src=x onerror=alert(1)>'),
    ]);
    expect(all).not.toMatch(/"type":"link"/);
    expect(all).toContain('<script>');
    expect(parseInline('[x](javascript:alert(1))')).toEqual([{ type: 'text', text: 'x' }]);
  });
});
