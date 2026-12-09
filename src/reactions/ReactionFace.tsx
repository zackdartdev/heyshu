import React, { useEffect, useImperativeHandle, useRef, forwardRef } from 'react';
import { createReactionEngine, eyeMarkup, type ReactionEngine } from './engine';

export interface ReactionFaceHandle {
  play(name: string): void;
  look(x: number, y: number): void;
  busy(): boolean;
}

/** The idle notch face: two eyes, a centre slot, particles and glow, animated by the reaction engine. */
export const ReactionFace = forwardRef<ReactionFaceHandle, { intensity?: number; blink?: boolean; onReady?: () => void }>(
  function ReactionFace({ intensity = 1, blink = true, onReady }, ref) {
    const stage = useRef<HTMLDivElement>(null);
    const face = useRef<HTMLDivElement>(null);
    const eyeL = useRef<HTMLDivElement>(null);
    const eyeR = useRef<HTMLDivElement>(null);
    const mid = useRef<HTMLDivElement>(null);
    const fx = useRef<HTMLDivElement>(null);
    const glow = useRef<HTMLDivElement>(null);
    const engine = useRef<ReactionEngine | null>(null);

    useEffect(() => {
      if (!stage.current || !face.current || !eyeL.current || !eyeR.current || !mid.current || !fx.current || !glow.current) return;
      eyeL.current.innerHTML = eyeMarkup();
      eyeR.current.innerHTML = eyeMarkup();
      const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      engine.current = createReactionEngine(
        { stage: stage.current, face: face.current, eyeL: eyeL.current, eyeR: eyeR.current, mid: mid.current, fx: fx.current, glow: glow.current },
        { intensity, reduceMotion, blink },
      );
      onReady?.();
      return () => {
        engine.current?.destroy();
        engine.current = null;
      };
      // the engine lives as long as the face is mounted
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useEffect(() => {
      engine.current?.setIntensity(intensity);
    }, [intensity]);

    useEffect(() => {
      engine.current?.setBlink(blink);
    }, [blink]);

    useImperativeHandle(ref, () => ({
      play: (name) => { engine.current?.play(name); },
      look: (x, y) => engine.current?.look(x, y),
      busy: () => !!engine.current?.busy(),
    }));

    return (
      <div className="r-stage" ref={stage}>
        <div className="r-glow" ref={glow} />
        <div className="r-face" ref={face}>
          <div className="r-eye L" ref={eyeL} data-g="pill" />
          <div className="r-mid" ref={mid} />
          <div className="r-eye R" ref={eyeR} data-g="pill" />
        </div>
        <div className="r-fx" ref={fx} />
      </div>
    );
  },
);
