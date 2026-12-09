/**
 * Reaction engine: a port of site/reacoes.html for the island face. Same glyphs, timelines,
 * spring mouse tracking and organic blink, scaled to the island's eyes (12×18 instead of 18×28)
 * and with particles kept inside the notch (the Windows window is clipped to it).
 * Every reaction is a short Web Animations timeline; a new one cancels the current one.
 */
export interface ReactionRefs {
  stage: HTMLElement; // inner layer that fills the notch (pulses/scales; the notch itself never resizes)
  face: HTMLElement;
  eyeL: HTMLElement;
  eyeR: HTMLElement;
  mid: HTMLElement;
  fx: HTMLElement;
  glow: HTMLElement;
}

export interface ReactionEngine {
  play(name: string): Promise<void>;
  stop(): void;
  setIntensity(k: number): void;
  setBlink(on: boolean): void;
  look(x: number, y: number): void;
  busy(): boolean;
  destroy(): void;
}

const SPRING = 'cubic-bezier(0.34, 1.56, 0.64, 1)';
const SMOOTH = 'cubic-bezier(0.32, 0.72, 0, 1)';
const INOUT = 'cubic-bezier(0.65, 0, 0.35, 1)';
const S = 0.66; // island eye size / site eye size

const G: Record<string, string> = {
  arc: '<path d="M4 19 Q14 6 24 19" fill="none" stroke-width="4.2" stroke-linecap="round"/>',
  sad: '<path d="M4 11 Q14 22 24 11" fill="none" stroke-width="4.2" stroke-linecap="round"/>',
  line: '<path d="M4 16 H24" fill="none" stroke-width="4.2" stroke-linecap="round"/>',
  x: '<path d="M6 8 L22 24 M22 8 L6 24" fill="none" stroke-width="4.2" stroke-linecap="round"/>',
  ring: '<circle cx="14" cy="16" r="9" fill="none" stroke-width="4.2"/>',
  heart: '<path d="M14 27 C5 20 2 15 5 9.5 C7.6 5 12.6 6 14 10 C15.4 6 20.4 5 23 9.5 C26 15 23 20 14 27Z" fill="currentColor" stroke="none"/>',
  star: '<path d="M14 3 L17.2 11.3 L26 11.9 L19.3 17.5 L21.4 26 L14 21.4 L6.6 26 L8.7 17.5 L2 11.9 L10.8 11.3Z" fill="currentColor" stroke="none" stroke-linejoin="round"/>',
  lens: '<circle cx="12" cy="13" r="8" fill="none" stroke-width="3.6"/><path d="M18 19 L24 26" fill="none" stroke-width="4.2" stroke-linecap="round"/>',
  angry: '<path d="M3 9 L25 16 L25 25 Q25 29 21 29 L7 29 Q3 29 3 25Z" fill="currentColor" stroke="none"/>',
};

const STAR = '<svg width="1em" height="1em" viewBox="0 0 24 24"><path d="M12 1l2.6 8.4L23 12l-8.4 2.6L12 23l-2.6-8.4L1 12l8.4-2.6z" fill="currentColor"/></svg>';
const HEART = '<svg width="1em" height="1em" viewBox="0 0 24 24"><path d="M12 21C4 15 1 11 3.5 6.5 5.6 3 10 3.6 12 7c2-3.4 6.4-4 8.5-.5C23 11 20 15 12 21z" fill="currentColor"/></svg>';
const NOTE = '<svg width="1em" height="1em" viewBox="0 0 24 24"><path d="M9 18V5l11-2v13" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/><circle cx="6.5" cy="18" r="3" fill="currentColor"/><circle cx="17.5" cy="16" r="3" fill="currentColor"/></svg>';

/** Builds the eye contents (pill + glyphs) once; the engine only toggles data-g. */
export function eyeMarkup(): string {
  return '<div class="r-pill"></div>' + Object.entries(G).map(([k, v]) => `<svg class="r-glyph g-${k}" viewBox="0 0 28 32">${v}</svg>`).join('');
}

export function createReactionEngine(refs: ReactionRefs, opts: { intensity?: number; reduceMotion?: boolean; blink?: boolean } = {}): ReactionEngine {
  const { stage, face, eyeL, eyeR, mid, fx, glow } = refs;
  const reduce = !!opts.reduceMotion;
  let K = opts.intensity ?? 1;
  let blinks = opts.blink !== false;
  const pillL = eyeL.querySelector('.r-pill') as HTMLElement;
  const pillR = eyeR.querySelector('.r-pill') as HTMLElement;
  const glyph = (l: string, r = l) => {
    eyeL.dataset.g = l;
    eyeR.dataset.g = r;
  };

  let runId = 0;
  let playing = false;
  let destroyed = false;
  const alive = (id: number) => id === runId && !destroyed;
  const A = (el: Element | null, kf: Keyframe[], o: { d?: number; e?: string; i?: number; delay?: number; fill?: FillMode; dir?: PlaybackDirection } = {}) => {
    if (!el) return Promise.resolve();
    const a = el.animate(kf, { duration: reduce ? 1 : o.d ?? 600, easing: o.e ?? SPRING, iterations: reduce ? 1 : o.i ?? 1, delay: reduce ? 0 : o.delay ?? 0, fill: o.fill ?? 'none', direction: o.dir ?? 'normal' });
    return a.finished.then(() => undefined).catch(() => undefined);
  };
  const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, reduce ? Math.min(ms, 300) : ms));
  /** Delayed particle: dies with the reaction that asked for it. */
  const later = (id: number, ms: number, fn: () => void) => setTimeout(() => { if (alive(id)) fn(); }, ms);
  const px = (v: number) => `${(v * K * S).toFixed(1)}px`;
  const deg = (v: number) => `${(v * K).toFixed(1)}deg`;
  const both = (kf: Keyframe[], o?: Parameters<typeof A>[2]) => Promise.all([A(pillL, kf, o), A(pillR, kf, o)]);
  const eyes = (kf: Keyframe[], o?: Parameters<typeof A>[2]) => Promise.all([A(eyeL, kf, o), A(eyeR, kf, o)]);

  /** Particles: origin at the notch centre, offsets scaled to the notch; they stay inside it. */
  function spawn(html: string, { x = 0, y = 0, size = 18, color }: { x?: number; y?: number; size?: number; color?: string } = {}, kf?: Keyframe[], o: Parameters<typeof A>[2] = {}) {
    const el = document.createElement('div');
    el.className = 'r-p';
    el.innerHTML = html;
    el.style.fontSize = `${size * S}px`;
    if (color) el.style.color = color;
    el.style.left = `${x * S}px`;
    el.style.top = `${y * S}px`;
    fx.appendChild(el);
    A(el, kf || [], { d: 1400, e: SMOOTH, ...o }).then(() => el.remove());
    return el;
  }
  const floatUp = (dx = 0, dy = -50): Keyframe[] => [
    { transform: 'translate(-50%,-50%) scale(.4)', opacity: 0 },
    { transform: 'translate(-50%,-50%) scale(1)', opacity: 1, offset: 0.25 },
    { transform: `translate(calc(-50% + ${dx * S}px), calc(-50% + ${-dy * S * 0.5}px)) scale(.9)`, opacity: 0 },
  ];
  function burst(n: number, glyphs: string[], color: string, spread = 90) {
    for (let i = 0; i < n; i++) {
      const ang = (Math.PI * 2 * (i + 0.5)) / n;
      const dx = Math.cos(ang) * spread * S * (0.7 + Math.random() * 0.5);
      const dy = Math.sin(ang) * spread * S * 0.28 * (0.7 + Math.random() * 0.5);
      spawn(glyphs[i % glyphs.length], { x: 0, y: 0, size: 12 + Math.random() * 10, color }, [
        { transform: 'translate(-50%,-50%) scale(.2) rotate(0deg)', opacity: 0 },
        { transform: `translate(calc(-50% + ${dx * 0.6}px), calc(-50% + ${dy * 0.6}px)) scale(1.1) rotate(40deg)`, opacity: 1, offset: 0.35 },
        { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(.6) rotate(90deg)`, opacity: 0 },
      ], { d: 1100 + Math.random() * 300 });
    }
  }
  const midHTML = (html: string) => {
    mid.innerHTML = html;
    return mid;
  };
  const dots = (n = 3) => midHTML(Array.from({ length: n }, () => '<i class="r-dot"></i>').join(''));
  const bars = (n = 5) => midHTML(Array.from({ length: n }, () => '<i class="r-bar"></i>').join(''));

  function reset() {
    for (const el of [stage, face, eyeL, eyeR, pillL, pillR, mid, glow, ...Array.from(mid.children)]) el.getAnimations().forEach((a) => a.cancel());
    fx.innerHTML = '';
    mid.innerHTML = '';
    mid.removeAttribute('style');
    glyph('pill');
    eyeL.style.color = eyeR.style.color = '';
  }

  type Fn = (id: number) => Promise<unknown>;
  const R: Record<string, Fn> = {
    // PENSANDO
    Pensando: async (id) => {
      const d = dots();
      A(face, [{ transform: 'none' }, { transform: `translate(${px(12)}, ${px(-6)})` }], { d: 700, fill: 'forwards' });
      both([{ scale: '1 1' }, { scale: '1 .8' }], { d: 500, fill: 'forwards' });
      Array.from(d.children).forEach((c, i) => A(c, [{ transform: 'translateY(0)', opacity: 0.35 }, { transform: `translateY(${px(-6)})`, opacity: 1 }, { transform: 'translateY(0)', opacity: 0.35 }], { d: 900, i: 3, delay: i * 150, e: INOUT }));
      await wait(1200);
      if (!alive(id)) return;
      A(face, [{ transform: `translate(${px(12)}, ${px(-6)})` }, { transform: `translate(${px(-10)}, ${px(-7)})` }], { d: 900, e: INOUT, fill: 'forwards' });
      await wait(1700);
    },
    Processando: async () => {
      glyph('ring');
      await Promise.all([
        A(eyeL, [{ transform: 'translateY(0)' }, { transform: `translateY(${px(-7)})` }, { transform: 'translateY(0)' }], { d: 520, i: 5, e: INOUT }),
        A(eyeR, [{ transform: 'translateY(0)' }, { transform: `translateY(${px(-7)})` }, { transform: 'translateY(0)' }], { d: 520, i: 5, e: INOUT, delay: 260 }),
      ]);
    },
    Calculando: async () => {
      both([{ scale: '1 1' }, { scale: '.75 .7' }], { d: 300, fill: 'forwards' });
      await A(face, [{ transform: 'translateX(0)' }, { transform: `translateX(${px(-16)})` }, { transform: `translateX(${px(16)})` }, { transform: 'translateX(0)' }], { d: 700, i: 3, e: INOUT });
    },
    Lembrando: async () => {
      A(face, [{ transform: 'none' }, { transform: `translate(${px(-14)}, ${px(-8)})` }], { d: 800, fill: 'forwards' });
      A(pillL, [{ scale: '1 1' }, { scale: '1 .55' }], { d: 500, fill: 'forwards', delay: 300 });
      await wait(2200);
    },
    'Procurando arquivo': async (id) => {
      glyph('pill', 'lens');
      A(pillL, [{ scale: '1 1' }, { scale: '1 .45' }], { d: 420, fill: 'forwards' });
      let cur = 'none';
      const look = async (x: number, y: number, d = 520) => {
        const next = `translate(${px(x)}, ${px(y)})`;
        await A(face, [{ transform: cur }, { transform: next }], { d, e: INOUT, fill: 'forwards' });
        cur = next;
      };
      for (const [x, y] of [[-20, 4], [-6, -4], [18, 3], [6, -3]]) {
        await look(x, y);
        if (!alive(id)) return;
        await wait(260);
        if (!alive(id)) return;
      }
      await look(0, 0, 360);
      glyph('pill');
      A(pillL, [{ scale: '1 .45' }, { scale: '1.15 1.2' }, { scale: '1 1' }], { d: 520 });
      A(pillR, [{ scale: '.4' }, { scale: '1.15 1.2' }, { scale: '1 1' }], { d: 520 });
      A(glow, [{ opacity: 0 }, { opacity: 0.7 }, { opacity: 0 }], { d: 900, e: SMOOTH });
      await wait(900);
    },
    Curiosa: async () => {
      A(face, [{ transform: 'rotate(0)' }, { transform: `rotate(${deg(-12)})` }], { d: 700, fill: 'forwards' });
      A(pillR, [{ scale: '1' }, { scale: '1.28' }], { d: 600, fill: 'forwards' });
      A(pillL, [{ scale: '1' }, { scale: '.85' }], { d: 600, fill: 'forwards' });
      await wait(2000);
    },
    'Carregando o modelo': async () => {
      midHTML('<div class="r-load"><div></div></div>');
      A(mid.querySelector('.r-load div'), [{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], { d: 2600, e: SMOOTH, fill: 'forwards' });
      eyes([{ transform: 'translateY(0)' }, { transform: `translateY(${px(-9)})` }], { d: 400, fill: 'forwards' });
      await Promise.all([
        A(pillL, [{ opacity: 0.3 }, { opacity: 1 }, { opacity: 0.3 }], { d: 800, i: 3, e: INOUT }),
        A(pillR, [{ opacity: 0.3 }, { opacity: 1 }, { opacity: 0.3 }], { d: 800, i: 3, e: INOUT, delay: 400 }),
      ]);
    },

    // ESCUTANDO
    Acordou: async () => {
      A(glow, [{ opacity: 0 }, { opacity: 0.9 }, { opacity: 0 }], { d: 1200, e: SMOOTH });
      A(stage, [{ transform: 'scale(1)' }, { transform: `scale(${1 + 0.06 * K}, ${1 + 0.1 * K})` }, { transform: 'scale(1)' }], { d: 700 });
      await both([{ scale: '1 .08' }, { scale: '1.1 1.25', offset: 0.55 }, { scale: '1 1' }], { d: 760 });
      await wait(600);
    },
    Ouvindo: async (id) => {
      await Promise.all([
        A(eyeL, [{ transform: 'none', opacity: 1 }, { transform: `translateX(${px(22)}) scale(.25)`, opacity: 0 }], { d: 320, e: SMOOTH, fill: 'forwards' }),
        A(eyeR, [{ transform: 'none', opacity: 1 }, { transform: `translateX(${px(-22)}) scale(.25)`, opacity: 0 }], { d: 320, e: SMOOTH, fill: 'forwards' }),
      ]);
      if (!alive(id)) return;
      const N = 15;
      midHTML(Array.from({ length: N }, () => '<i class="r-bar r-wave"></i>').join(''));
      mid.style.gap = '3px';
      const barsEl = Array.from(mid.children) as HTMLElement[];
      const t0 = performance.now();
      const total = reduce ? 300 : 2600;
      await new Promise<void>((res) => {
        const tick = (t: number) => {
          if (!alive(id)) return res();
          const e = t - t0;
          if (e > total) return res();
          const syll = Math.max(0, Math.sin(e / 120) * Math.sin(e / 470 + 1));
          const pause = e > 1150 && e < 1450 ? 0.12 : 1;
          barsEl.forEach((c, i) => {
            const center = 1 - (Math.abs(i - (N - 1) / 2) / ((N - 1) / 2)) * 0.65;
            const jitter = 0.55 + 0.45 * Math.sin(e / 65 + i * 1.7);
            const v = Math.max(0.12, Math.min(1, (0.15 + syll * 0.95 * jitter) * center * pause * (0.6 + 0.4 * K)));
            c.style.transform = `scaleY(${v.toFixed(3)})`;
          });
          glow.style.opacity = (0.15 + syll * 0.4 * pause).toFixed(2);
          requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      });
      glow.style.opacity = '';
      if (!alive(id)) return;
      mid.innerHTML = '';
      mid.style.gap = '';
      await Promise.all([
        A(eyeL, [{ transform: `translateX(${px(22)}) scale(.25)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { d: 520, fill: 'forwards' }),
        A(eyeR, [{ transform: `translateX(${px(-22)}) scale(.25)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { d: 520, fill: 'forwards' }),
      ]);
    },
    Entendi: async () => {
      await A(face, [{ transform: 'translateY(0)' }, { transform: `translateY(${px(7)})` }, { transform: 'translateY(0)' }, { transform: `translateY(${px(7)})` }, { transform: 'translateY(0)' }], { d: 900, e: INOUT });
      await wait(300);
    },
    Ditando: async () => {
      const b = bars(7);
      both([{ scale: '1 1' }, { scale: '1 .55' }], { d: 400, fill: 'forwards' });
      eyes([{ transform: 'translateY(0)' }, { transform: `translateY(${px(-6)})` }], { d: 400, fill: 'forwards' });
      mid.style.top = '80%';
      Array.from(b.children).forEach((c, i) => A(c, [{ transform: 'scaleY(.2)' }, { transform: 'scaleY(.7)' }, { transform: 'scaleY(.2)' }], { d: 500, i: 6, delay: i * 70, e: INOUT }));
      await wait(3000);
    },

    // CONCLUÍDO
    Feito: async (id) => {
      await Promise.all([
        A(eyeL, [{ transform: 'translateX(0) scale(1)' }, { transform: `translateX(${px(24)}) scale(.2)`, opacity: 0 }], { d: 340, e: SMOOTH, fill: 'forwards' }),
        A(eyeR, [{ transform: 'translateX(0) scale(1)' }, { transform: `translateX(${px(-24)}) scale(.2)`, opacity: 0 }], { d: 340, e: SMOOTH, fill: 'forwards' }),
      ]);
      if (!alive(id)) return;
      midHTML('<svg class="r-check" width="30" height="23" viewBox="0 0 44 34"><path d="M6 18 L17 28 L38 6" fill="none" stroke="currentColor" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="52" stroke-dashoffset="52"/></svg>');
      A(glow, [{ opacity: 0 }, { opacity: 0.85 }, { opacity: 0 }], { d: 1000, e: SMOOTH });
      A(stage, [{ transform: 'scale(1)' }, { transform: `scale(${1 + 0.04 * K}, ${1 + 0.07 * K})` }, { transform: 'scale(1)' }], { d: 620 });
      await A(mid.querySelector('path'), [{ strokeDashoffset: 52 }, { strokeDashoffset: 0 }], { d: 420, e: INOUT, fill: 'forwards' });
      await wait(650);
      if (!alive(id)) return;
      await A(mid.firstElementChild, [{ transform: 'scale(1)', opacity: 1 }, { transform: 'scale(.4)', opacity: 0 }], { d: 260, e: SMOOTH, fill: 'forwards' });
      mid.innerHTML = '';
      glyph('arc');
      await Promise.all([
        A(eyeL, [{ transform: `translateX(${px(24)}) scale(.2)`, opacity: 0 }, { transform: 'translateX(0) scale(1)', opacity: 1 }], { d: 560, fill: 'forwards' }),
        A(eyeR, [{ transform: `translateX(${px(-24)}) scale(.2)`, opacity: 0 }, { transform: 'translateX(0) scale(1)', opacity: 1 }], { d: 560, fill: 'forwards' }),
        A(face, [{ transform: 'translateY(0)' }, { transform: `translateY(${px(-5)})` }, { transform: 'translateY(0)' }], { d: 520, delay: 120 }),
      ]);
      await wait(800);
    },
    'Conseguiu!': async () => {
      glyph('star');
      A(stage, [{ transform: 'scale(1)' }, { transform: `scale(${1 + 0.08 * K})` }, { transform: 'scale(1)' }], { d: 700 });
      burst(10, [STAR], '#f59e0b');
      await A(face, [{ transform: 'rotate(0)' }, { transform: `rotate(${deg(-8)})` }, { transform: `rotate(${deg(8)})` }, { transform: 'rotate(0)' }], { d: 800 });
      await wait(900);
    },
    'Tarefa criada': async () => {
      glyph('arc', 'pill');
      await A(pillR, [{ scale: '1 1' }, { scale: '1.1 .08' }, { scale: '1 1' }], { d: 520, delay: 150 });
      await wait(900);
    },
    'Timer acabou': async () => {
      glyph('ring');
      A(glow, [{ opacity: 0 }, { opacity: 0.8 }, { opacity: 0 }], { d: 500, i: 3 });
      await A(stage, [0, -4, 4, -4, 4, -3, 3, 0].map((r) => ({ transform: `rotate(${r * K}deg)` })), { d: 700, i: 2, e: 'linear' });
      await wait(500);
    },
    'Arquivo recebido': async () => {
      midHTML('<svg width="16" height="16" viewBox="0 0 22 22"><path d="M11 3 V16 M5 11 L11 17 L17 11" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/></svg>');
      A(mid.firstElementChild, [{ transform: `translateY(${px(-12)})`, opacity: 0 }, { transform: 'translateY(0)', opacity: 1 }], { d: 500, i: 2 });
      await eyes([{ transform: 'translateY(0)' }, { transform: `translateY(${px(7)})` }, { transform: 'translateY(0)' }], { d: 500, i: 2 });
      mid.innerHTML = '';
      glyph('arc');
      await wait(1000);
    },
    Anotado: async () => {
      A(face, [{ transform: 'none' }, { transform: `translate(${px(-10)}, ${px(6)})` }, { transform: `translate(${px(-10)}, ${px(6)})`, offset: 0.6 }, { transform: 'none' }], { d: 1300, e: INOUT });
      await wait(1350);
      glyph('arc');
      await wait(800);
    },

    // EMOÇÕES
    Feliz: async () => {
      glyph('arc');
      await A(face, [{ transform: 'translateY(0)' }, { transform: `translateY(${px(-4)})` }, { transform: 'translateY(0)' }], { d: 700, i: 3, e: INOUT });
    },
    Rindo: async () => {
      glyph('arc');
      await A(face, [{ transform: 'translateY(0) rotate(0)' }, { transform: `translateY(${px(-5)}) rotate(${deg(3)})` }, { transform: 'translateY(0) rotate(0)' }, { transform: `translateY(${px(-5)}) rotate(${deg(-3)})` }, { transform: 'translateY(0) rotate(0)' }], { d: 420, i: 5, e: INOUT });
    },
    Apaixonada: async (id) => {
      glyph('heart');
      for (let i = 0; i < 5; i++) later(id, i * 260, () => spawn(HEART, { x: (Math.random() - 0.5) * 200, y: 10, size: 12 + Math.random() * 8, color: '#f43f5e' }, floatUp((Math.random() - 0.5) * 30, 60)));
      await eyes([{ transform: 'scale(1)' }, { transform: `scale(${1 + 0.2 * K})` }, { transform: 'scale(1)' }], { d: 520, i: 4, e: INOUT });
    },
    Surpresa: async () => {
      A(stage, [{ transform: 'scale(1)' }, { transform: `scale(${1 + 0.05 * K}, ${1 + 0.09 * K})` }, { transform: 'scale(1)' }], { d: 600 });
      both([{ scale: '1 1' }, { scale: '1.35 .95' }], { d: 360, fill: 'forwards' });
      await wait(1800);
    },
    Confusa: async () => {
      spawn('?', { x: 130, y: -6, size: 26, color: '#fff' }, floatUp(10, 14), { d: 1800 });
      A(face, [{ transform: 'rotate(0)' }, { transform: `rotate(${deg(9)})` }], { d: 600, fill: 'forwards' });
      A(pillL, [{ scale: '1 1', translate: '0 0' }, { scale: '1 .55', translate: `0 ${px(3)}` }], { d: 500, fill: 'forwards' });
      A(pillR, [{ scale: '1' }, { scale: '1.15' }], { d: 500, fill: 'forwards' });
      await wait(2000);
    },
    Triste: async () => {
      glyph('sad');
      A(face, [{ transform: 'translateY(0)' }, { transform: `translateY(${px(5)})` }], { d: 900, e: SMOOTH, fill: 'forwards' });
      spawn('<svg width="1em" height="1.3em" viewBox="0 0 10 13"><path d="M5 0 C5 0 0 6 0 8.5 A5 4.5 0 0 0 10 8.5 C10 6 5 0 5 0Z" fill="#60a5fa"/></svg>', { x: -28, y: 8, size: 10 },
        [{ transform: 'translate(-50%,-50%)', opacity: 0 }, { transform: 'translate(-50%,-50%)', opacity: 1, offset: 0.2 }, { transform: 'translate(-50%, 14px)', opacity: 0 }], { d: 1600, e: 'cubic-bezier(.5,0,.9,.6)', delay: 500 });
      await wait(2200);
    },
    Brava: async () => {
      glyph('angry');
      await A(face, [0, -3, 3, -3, 3, 0].map((v) => ({ transform: `translateX(${v * K}px)` })), { d: 380, i: 3, e: 'linear' });
      await wait(900);
    },
    Envergonhada: async () => {
      A(face, [{ transform: 'none' }, { transform: `translate(${px(-12)}, ${px(5)})` }], { d: 700, fill: 'forwards' });
      both([{ scale: '1 1' }, { scale: '1 .7' }], { d: 500, fill: 'forwards' });
      for (const x of [-46, 46]) spawn('<div class="r-blush"></div>', { x: x - 6, y: 14 }, [{ opacity: 0 }, { opacity: 0.75, offset: 0.2 }, { opacity: 0.75, offset: 0.85 }, { opacity: 0 }], { d: 2400 });
      await wait(2400);
    },
    Orgulhosa: async () => {
      A(face, [{ transform: 'none' }, { transform: `translateY(${px(-5)}) rotate(${deg(-5)})` }], { d: 700, fill: 'forwards' });
      both([{ scale: '1 1', translate: '0 0' }, { scale: '1 .5', translate: `0 ${px(4)}` }], { d: 500, fill: 'forwards' });
      await wait(2000);
    },
    Entediada: async () => {
      both([{ scale: '1 1', translate: '0 0' }, { scale: '1 .45', translate: `0 ${px(5)}` }], { d: 700, fill: 'forwards' });
      await A(face, [{ transform: 'translateX(0)' }, { transform: `translateX(${px(-14)})` }, { transform: `translateX(${px(14)})` }, { transform: 'translateX(0)' }], { d: 2600, e: INOUT });
    },
    Empolgada: async () => {
      glyph('star');
      burst(6, [STAR], '#fde047', 70);
      await A(face, [{ transform: 'translateY(0)' }, { transform: `translateY(${px(-8)})` }, { transform: 'translateY(0)' }], { d: 360, i: 5 });
    },

    // ENERGIA
    Sonolenta: async (id) => {
      for (const s of [0.45, 0.2, 0.6, 0.1]) {
        await both([{ scale: '1 1' }, { scale: `1 ${s}` }], { d: 900, e: INOUT, fill: 'forwards' });
        if (!alive(id)) return;
      }
      spawn('z', { x: 90, y: -4, size: 16, color: '#fff' }, floatUp(26, 30), { d: 1600 });
      await wait(900);
    },
    Dormindo: async (id) => {
      glyph('line');
      A(stage, [{ transform: 'scale(1)' }, { transform: `scale(${1 + 0.02 * K})` }, { transform: 'scale(1)' }], { d: 2000, i: 2, e: INOUT });
      ['z', 'z', 'Z'].forEach((t, i) => later(id, i * 600, () => spawn(t, { x: 80 + i * 10, y: -2, size: 12 + i * 5, color: '#fff' }, floatUp(20 + i * 8, 30), { d: 1800 })));
      await wait(4000);
    },
    Acordando: async () => {
      glyph('line');
      await wait(400);
      glyph('pill');
      await both([{ scale: '1 .1' }, { scale: '1.15 1.3', offset: 0.5 }, { scale: '1 1' }], { d: 900 });
      await A(face, [0, -4, 4, -2, 0].map((v) => ({ transform: `translateX(${v * K}px)` })), { d: 400, e: 'linear' });
    },
    'Bateria fraca': async () => {
      eyeL.style.color = eyeR.style.color = '#fbbf24';
      midHTML('<svg width="22" height="12" viewBox="0 0 30 16"><rect x="1" y="1" width="24" height="14" rx="4" fill="none" stroke="currentColor" stroke-width="2"/><rect x="26" y="5" width="3" height="6" rx="1.5" fill="currentColor"/><rect x="4" y="4" width="5" height="8" rx="2" fill="#f87171"/></svg>');
      mid.style.top = '84%';
      both([{ scale: '1 1', translate: '0 0' }, { scale: '1 .5', translate: `0 ${px(3)}` }], { d: 800, fill: 'forwards' });
      await A(mid.firstElementChild, [{ opacity: 1 }, { opacity: 0.3 }, { opacity: 1 }], { d: 700, i: 3 });
    },
    Carregando: async () => {
      eyeL.style.color = eyeR.style.color = '#86efac';
      await both([{ scale: '1 .5' }, { scale: '1 1.1' }, { scale: '1 1' }], { d: 900, e: SMOOTH });
      glyph('arc');
      await wait(1000);
    },

    // SISTEMA
    Erro: async () => {
      glyph('x');
      eyeL.style.color = eyeR.style.color = '#f87171';
      await A(face, [0, -10, 10, -8, 8, -4, 0].map((v) => ({ transform: `translateX(${v * K * S}px)` })), { d: 560, e: 'linear' });
      await wait(1100);
    },
    Aviso: async () => {
      eyeL.style.color = eyeR.style.color = '#fbbf24';
      spawn('!', { x: 130, y: -6, size: 26, color: '#fbbf24' }, floatUp(6, 10), { d: 1800 });
      await both([{ scale: '1' }, { scale: '1.2' }, { scale: '1' }], { d: 500, i: 3 });
    },
    'Tocando música': async (id) => {
      for (let i = 0; i < 4; i++) later(id, i * 450, () => spawn(NOTE, { x: (i % 2 ? 1 : -1) * (110 + Math.random() * 20), y: 4, size: 15, color: '#fde68a' }, floatUp((i % 2 ? 1 : -1) * 10, 30)));
      await Promise.all([
        A(face, [{ transform: 'translateY(0) rotate(0)' }, { transform: `translateY(${px(4)}) rotate(${deg(-6)})` }, { transform: 'translateY(0) rotate(0)' }, { transform: `translateY(${px(4)}) rotate(${deg(6)})` }, { transform: 'translateY(0) rotate(0)' }], { d: 1000, i: 3, e: INOUT }),
        both([{ scale: '1 1' }, { scale: '1 .85' }, { scale: '1 1' }], { d: 500, i: 6, e: INOUT }),
      ]);
    },
    'Modo foco': async () => {
      both([{ scale: '1 1' }, { scale: '1.1 .32' }], { d: 600, fill: 'forwards' });
      A(stage, [{ transform: 'scaleX(1)' }, { transform: `scaleX(${1 - 0.04 * K})` }], { d: 700, fill: 'forwards' });
      await wait(2400);
    },
    'Microfone desligado': async () => {
      A(face, [{ transform: 'none' }, { transform: `translateX(${px(10)})` }], { d: 600, fill: 'forwards' });
      await wait(300);
      glyph('line');
      midHTML('<svg width="14" height="14" viewBox="0 0 20 20"><rect x="7" y="2" width="6" height="10" rx="3" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M4 9a6 6 0 0 0 12 0M10 15v3M3 3l14 14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>');
      mid.style.top = '82%';
      mid.style.opacity = '.7';
      await wait(2200);
    },

    // INTERAÇÃO
    'Olá': async () => {
      await A(face, [{ transform: 'translateY(0)' }, { transform: `translateY(${px(-7)})` }, { transform: 'translateY(0)' }], { d: 500 });
      glyph('pill', 'arc');
      await A(eyeR, [{ transform: 'rotate(0)' }, { transform: `rotate(${deg(-14)})` }, { transform: `rotate(${deg(14)})` }, { transform: 'rotate(0)' }], { d: 700, i: 2, e: INOUT });
      glyph('arc');
      await wait(700);
    },
    Escondendo: async () => {
      await both([{ scale: '1' }, { scale: '.1' }], { d: 380, e: SMOOTH, fill: 'forwards' });
      await A(stage, [{ transform: 'translateY(0)' }, { transform: 'translateY(-110%)' }], { d: 520, e: SMOOTH, fill: 'forwards' });
      await wait(900);
      await A(stage, [{ transform: 'translateY(-110%)' }, { transform: 'translateY(0)' }], { d: 700 });
      await both([{ scale: '.1' }, { scale: '1' }], { d: 520 });
    },
    'Cócegas': async () => {
      glyph('arc');
      await Promise.all([
        A(stage, [{ transform: 'scale(1)' }, { transform: `scale(${1 + 0.06 * K}, ${1 - 0.06 * K})` }, { transform: `scale(${1 - 0.04 * K}, ${1 + 0.05 * K})` }, { transform: 'scale(1)' }], { d: 620 }),
        A(face, [0, -5, 5, -5, 5, 0].map((v) => ({ transform: `translateX(${v * K * S}px)` })), { d: 500, i: 2, e: 'linear' }),
      ]);
      await wait(500);
    },
    'Arquivo chegando': async () => {
      eyes([{ transform: 'translateY(0)' }, { transform: `translateY(${px(8)})` }], { d: 500, fill: 'forwards' });
      A(glow, [{ opacity: 0 }, { opacity: 0.7 }], { d: 600, fill: 'forwards' });
      await both([{ scale: '1' }, { scale: '1.2' }, { scale: '1.05' }], { d: 700, i: 3, e: INOUT, dir: 'alternate' });
    },
    'Olhar de lado': async () => {
      await A(face, [{ transform: 'none' }, { transform: `translateX(${px(-22)})`, offset: 0.15 }, { transform: `translateX(${px(-22)})`, offset: 0.75 }, { transform: 'none' }], { d: 1800, e: INOUT });
    },
    'Revirando os olhos': async () => {
      const r = 10 * K * S;
      const path = Array.from({ length: 9 }, (_, i) => {
        const a = Math.PI / 2 + (i / 8) * Math.PI * 2;
        return { transform: `translate(${(Math.cos(a) * r).toFixed(1)}px, ${(-Math.sin(a) * r * 0.7).toFixed(1)}px)` };
      });
      await A(face, [{ transform: 'none' }, ...path, { transform: 'none' }], { d: 1300, e: INOUT });
      await both([{ scale: '1 1' }, { scale: '1 .5' }, { scale: '1 1' }], { d: 700 });
    },
    Piscadela: async () => {
      await A(pillL, [{ scale: '1 1' }, { scale: '1.1 .08' }, { scale: '1 .08', offset: 0.7 }, { scale: '1 1' }], { d: 800 });
      await wait(300);
    },
  };

  // ---------- tracking (spring) + organic blink ----------
  let tx = 0;
  let ty = 0;
  let cx = 0;
  let cy = 0;
  let vx = 0;
  let vy = 0;
  let raf = 0;
  const loop = () => {
    const k = 0.09;
    const damp = 0.72;
    const track = playing ? 0 : 1;
    vx = (vx + (tx * track - cx) * k) * damp;
    vy = (vy + (ty * track - cy) * k) * damp;
    cx += vx;
    cy += vy;
    face.style.translate = `${cx.toFixed(2)}px ${cy.toFixed(2)}px`;
    raf = requestAnimationFrame(loop);
  };
  raf = requestAnimationFrame(loop);
  let blinkTimer: ReturnType<typeof setTimeout>;
  const blinkLoop = () => {
    blinkTimer = setTimeout(() => {
      if (blinks && !playing && eyeL.dataset.g === 'pill' && !reduce && !destroyed) {
        const dbl = Math.random() < 0.2;
        both(dbl ? [{ scale: '1 1' }, { scale: '1 .08' }, { scale: '1 1' }, { scale: '1 .08' }, { scale: '1 1' }] : [{ scale: '1 1' }, { scale: '1 .08' }, { scale: '1 1' }], { d: dbl ? 420 : 220, e: INOUT });
      }
      if (!destroyed) blinkLoop();
    }, 2200 + Math.random() * 3800);
  };
  blinkLoop();

  function settle() {
    for (const el of [face, pillL, pillR, stage, eyeL, eyeR, glow]) {
      el.getAnimations().forEach((a) => {
        try { (a as Animation).commitStyles(); } catch { /* element detached */ }
        a.cancel();
      });
      const from = { transform: getComputedStyle(el).transform, scale: getComputedStyle(el).scale, opacity: getComputedStyle(el).opacity };
      const keepTranslate = el === face ? el.style.translate : '';
      el.removeAttribute('style');
      if (keepTranslate) el.style.translate = keepTranslate;
      A(el, [from, { transform: 'none', scale: '1', opacity: el === glow ? '0' : '1' }], { d: 650, e: SMOOTH });
    }
    glyph('pill');
    mid.innerHTML = '';
    mid.removeAttribute('style');
  }

  async function play(name: string) {
    if (destroyed || !Object.prototype.hasOwnProperty.call(R, name)) return;
    const fn = R[name];
    const id = ++runId;
    reset();
    playing = true;
    await wait(40);
    if (!alive(id)) return; // another reaction started meanwhile
    try {
      await fn(id);
    } catch (err) {
      console.error('[reaction]', name, err);
    }
    if (!alive(id)) return;
    await wait(200);
    if (!alive(id)) return;
    settle();
    playing = false;
  }

  return {
    play,
    stop() {
      runId++;
      reset();
      settle();
      playing = false;
    },
    setIntensity(k: number) {
      K = k;
    },
    setBlink(on: boolean) {
      blinks = on;
    },
    look(x: number, y: number) {
      tx = Math.max(-1, Math.min(1, x)) * 11 * S;
      ty = Math.max(-1, Math.min(1, y)) * 5 * S;
    },
    busy: () => playing,
    destroy() {
      destroyed = true;
      cancelAnimationFrame(raf);
      clearTimeout(blinkTimer);
      reset();
    },
  };
}

export const ENGINE_REACTIONS = [
  'Pensando', 'Processando', 'Calculando', 'Lembrando', 'Procurando arquivo', 'Curiosa', 'Carregando o modelo',
  'Acordou', 'Ouvindo', 'Entendi', 'Ditando',
  'Feito', 'Conseguiu!', 'Tarefa criada', 'Timer acabou', 'Arquivo recebido', 'Anotado',
  'Feliz', 'Rindo', 'Apaixonada', 'Surpresa', 'Confusa', 'Triste', 'Brava', 'Envergonhada', 'Orgulhosa', 'Entediada', 'Empolgada',
  'Sonolenta', 'Dormindo', 'Acordando', 'Bateria fraca', 'Carregando',
  'Erro', 'Aviso', 'Tocando música', 'Modo foco', 'Microfone desligado',
  'Olá', 'Escondendo', 'Cócegas', 'Arquivo chegando', 'Olhar de lado', 'Revirando os olhos', 'Piscadela',
];
