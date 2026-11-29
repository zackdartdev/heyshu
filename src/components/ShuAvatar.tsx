import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { ShuAccessory, ShuMood, ShuVisorStyle } from '../types';

interface ShuAvatarProps {
  size?: number;
  mood?: ShuMood;
  bodyColor?: string;
  accentColor?: string;
  eyeColor?: string;
  visorStyle?: ShuVisorStyle;
  accessory?: ShuAccessory;
  blinkEnabled?: boolean;
  animationsEnabled?: boolean;
  lookX?: number; // -1 to 1
  lookY?: number; // -1 to 1
}

export const ShuAvatar: React.FC<ShuAvatarProps> = ({
  size = 44,
  mood = 'idle',
  bodyColor = '#0F172A',
  accentColor = '#38BDF8',
  eyeColor = '#38BDF8',
  visorStyle = 'cyber',
  accessory = 'halo',
  blinkEnabled = true,
  animationsEnabled = true,
  lookX = 0,
  lookY = 0,
}) => {
  const [blinking, setBlinking] = useState(false);

  // Organic natural blink rhythm
  useEffect(() => {
    if (!blinkEnabled || !animationsEnabled) return;
    let timeoutId: number;
    const scheduleBlink = () => {
      const wait = 2600 + Math.random() * 3200;
      timeoutId = window.setTimeout(() => {
        setBlinking(true);
        window.setTimeout(() => {
          setBlinking(false);
          scheduleBlink();
        }, 130);
      }, wait);
    };
    scheduleBlink();
    return () => window.clearTimeout(timeoutId);
  }, [blinkEnabled, animationsEnabled]);

  const activeColor =
    mood === 'listening'
      ? '#FB7185'
      : mood === 'thinking'
      ? '#A78BFA'
      : mood === 'happy'
      ? '#34D399'
      : mood === 'working'
      ? '#FBBF24'
      : mood === 'surprised'
      ? '#F472B6'
      : eyeColor || accentColor;

  const gx = Math.max(-3.2, Math.min(3.2, lookX * 3.2));
  const gy = Math.max(-2.2, Math.min(2.2, lookY * 2.2));

  const bodyMotion = !animationsEnabled
    ? {}
    : mood === 'happy'
    ? { y: [0, -3.5, 0], scale: [1, 1.05, 0.98, 1] }
    : mood === 'listening'
    ? { scale: [1, 1.06, 1] }
    : mood === 'thinking'
    ? { rotate: [-3, 3, -3], y: [0, -1.5, 0] }
    : mood === 'working'
    ? { y: [0, -2, 0] }
    : mood === 'sleepy'
    ? { y: [0, 1.2, 0], scaleY: [1, 0.97, 1] }
    : { y: [0, -1.4, 0] };

  const bodyTransition =
    mood === 'listening'
      ? { duration: 0.9, repeat: Infinity, ease: 'easeInOut' as const }
      : mood === 'happy'
      ? { duration: 0.75, repeat: Infinity, ease: 'easeInOut' as const }
      : mood === 'thinking'
      ? { duration: 1.8, repeat: Infinity, ease: 'easeInOut' as const }
      : { duration: 3.2, repeat: Infinity, ease: 'easeInOut' as const };

  const renderEyes = () => {
    if (blinking && mood !== 'sleepy' && mood !== 'happy') {
      return (
        <g transform={`translate(${gx}, ${gy})`}>
          <line x1="27" y1="43" x2="37" y2="43" stroke={activeColor} strokeWidth="2.8" strokeLinecap="round" />
          <line x1="47" y1="43" x2="57" y2="43" stroke={activeColor} strokeWidth="2.8" strokeLinecap="round" />
        </g>
      );
    }

    if (mood === 'happy') {
      return (
        <g transform={`translate(${gx}, ${gy})`}>
          <path d="M 27 45 Q 32 37 37 45" fill="none" stroke={activeColor} strokeWidth="3.2" strokeLinecap="round" />
          <path d="M 47 45 Q 52 37 57 45" fill="none" stroke={activeColor} strokeWidth="3.2" strokeLinecap="round" />
          <path d="M 38 52 Q 42 56 46 52" fill="none" stroke={activeColor} strokeWidth="2.2" strokeLinecap="round" opacity="0.85" />
        </g>
      );
    }

    if (mood === 'sleepy') {
      return (
        <g>
          <path d="M 27 43 Q 32 47 37 43" fill="none" stroke={activeColor} strokeWidth="2.6" strokeLinecap="round" opacity="0.7" />
          <path d="M 47 43 Q 52 47 57 43" fill="none" stroke={activeColor} strokeWidth="2.6" strokeLinecap="round" opacity="0.7" />
        </g>
      );
    }

    if (mood === 'listening' || mood === 'speaking') {
      return (
        <g>
          {[28, 35, 42, 49, 56].map((x, idx) => (
            <motion.rect
              key={x}
              x={x - 1.8}
              y={37}
              width="3.6"
              height="12"
              rx="1.8"
              fill={activeColor}
              animate={
                animationsEnabled
                  ? {
                      scaleY: [0.35, 1.15 - Math.abs(idx - 2) * 0.16, 0.45],
                    }
                  : {}
              }
              style={{ originY: '43px' }}
              transition={{
                duration: 0.42 + idx * 0.08,
                repeat: Infinity,
                ease: 'easeInOut',
              }}
            />
          ))}
        </g>
      );
    }

    if (mood === 'thinking' || mood === 'working') {
      return (
        <g transform={`translate(${gx}, ${gy})`}>
          <motion.circle
            cx="32"
            cy="43"
            r="4.2"
            fill="none"
            stroke={activeColor}
            strokeWidth="2.5"
            strokeDasharray="16 8"
            animate={animationsEnabled ? { rotate: 360 } : {}}
            style={{ originX: '32px', originY: '43px' }}
            transition={{ duration: 1.4, repeat: Infinity, ease: 'linear' }}
          />
          <motion.circle
            cx="52"
            cy="43"
            r="4.2"
            fill="none"
            stroke={activeColor}
            strokeWidth="2.5"
            strokeDasharray="16 8"
            animate={animationsEnabled ? { rotate: -360 } : {}}
            style={{ originX: '52px', originY: '43px' }}
            transition={{ duration: 1.4, repeat: Infinity, ease: 'linear' }}
          />
        </g>
      );
    }

    if (mood === 'surprised') {
      return (
        <g transform={`translate(${gx}, ${gy})`}>
          <circle cx="32" cy="43" r="5.2" fill={activeColor} />
          <circle cx="52" cy="43" r="5.2" fill={activeColor} />
          <circle cx="33.5" cy="41.5" r="1.6" fill="#fff" />
          <circle cx="53.5" cy="41.5" r="1.6" fill="#fff" />
        </g>
      );
    }

    if (mood === 'curious') {
      return (
        <g transform={`translate(${gx}, ${gy})`}>
          <rect x="27.5" y="38.5" width="8.5" height="9" rx="4.2" fill={activeColor} />
          <rect x="48" y="40.5" width="8.5" height="5.5" rx="2.7" fill={activeColor} />
        </g>
      );
    }

    if (mood === 'focused') {
      return (
        <g transform={`translate(${gx}, ${gy})`}>
          <rect x="27" y="40" width="10" height="5.5" rx="2.5" fill={activeColor} />
          <rect x="47" y="40" width="10" height="5.5" rx="2.5" fill={activeColor} />
        </g>
      );
    }

    // Default idle eyes based on visor style
    if (visorStyle === 'kawaii') {
      return (
        <g transform={`translate(${gx}, ${gy})`}>
          <circle cx="32" cy="43" r="4.8" fill={activeColor} />
          <circle cx="52" cy="43" r="4.8" fill={activeColor} />
          <circle cx="33.6" cy="41.2" r="1.6" fill="#FFFFFF" opacity="0.9" />
          <circle cx="53.6" cy="41.2" r="1.6" fill="#FFFFFF" opacity="0.9" />
          <ellipse cx="24.5" cy="48.5" rx="3" ry="1.5" fill="#FB7185" opacity="0.45" />
          <ellipse cx="59.5" cy="48.5" rx="3" ry="1.5" fill="#FB7185" opacity="0.45" />
        </g>
      );
    }

    if (visorStyle === 'minimal') {
      return (
        <g transform={`translate(${gx}, ${gy})`}>
          <circle cx="32" cy="43" r="3.6" fill={activeColor} />
          <circle cx="52" cy="43" r="3.6" fill={activeColor} />
        </g>
      );
    }

    // Cyber / Aurora default pill eyes
    return (
      <g transform={`translate(${gx}, ${gy})`}>
        <rect x="28" y="37.5" width="7.6" height="11" rx="3.8" fill={activeColor} />
        <rect x="48.4" y="37.5" width="7.6" height="11" rx="3.8" fill={activeColor} />
        <circle cx="33" cy="40.5" r="1.3" fill="#FFFFFF" opacity="0.8" />
        <circle cx="53.4" cy="40.5" r="1.3" fill="#FFFFFF" opacity="0.8" />
      </g>
    );
  };

  const renderAccessory = () => {
    switch (accessory) {
      case 'halo':
        return (
          <motion.ellipse
            cx="42"
            cy="14"
            rx="16"
            ry="4"
            fill="none"
            stroke={activeColor}
            strokeWidth="2.6"
            opacity="0.9"
            animate={animationsEnabled ? { y: [0, -2, 0], opacity: [0.7, 1, 0.7] } : {}}
            transition={{ duration: 2.4, repeat: Infinity, ease: 'easeInOut' }}
          />
        );
      case 'headphones':
        return (
          <g>
            <path d="M 13 42 C 13 18, 71 18, 71 42" fill="none" stroke={activeColor} strokeWidth="3.5" strokeLinecap="round" />
            <rect x="7" y="35" width="8" height="18" rx="4" fill={activeColor} />
            <rect x="69" y="35" width="8" height="18" rx="4" fill={activeColor} />
          </g>
        );
      case 'cat-ears':
        return (
          <g>
            <path d="M 21 25 L 17 11 L 32 19 Z" fill={bodyColor} stroke={activeColor} strokeWidth="2.2" strokeLinejoin="round" />
            <path d="M 63 25 L 67 11 L 52 19 Z" fill={bodyColor} stroke={activeColor} strokeWidth="2.2" strokeLinejoin="round" />
            <path d="M 22 22 L 20 15 L 28 19 Z" fill={activeColor} opacity="0.55" />
            <path d="M 62 22 L 64 15 L 56 19 Z" fill={activeColor} opacity="0.55" />
          </g>
        );
      case 'crown':
        return (
          <path
            d="M 27 21 L 29 10 L 36 16 L 42 8 L 48 16 L 55 10 L 57 21 Z"
            fill="#FBBF24"
            stroke="#FEF08A"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
        );
      case 'visor-cap':
        return (
          <g>
            <path d="M 18 27 C 22 14, 62 14, 66 27 Z" fill={activeColor} opacity="0.9" />
            <path d="M 16 27 L 70 27 C 72 27, 73 30, 68 30 L 18 30 Z" fill={activeColor} />
          </g>
        );
      case 'spark':
        return (
          <motion.path
            d="M 42 5 L 44.5 12.5 L 52 15 L 44.5 17.5 L 42 25 L 39.5 17.5 L 32 15 L 39.5 12.5 Z"
            fill={activeColor}
            animate={animationsEnabled ? { scale: [0.85, 1.15, 0.85], opacity: [0.75, 1, 0.75] } : {}}
            style={{ originX: '42px', originY: '15px' }}
            transition={{ duration: 1.8, repeat: Infinity }}
          />
        );
      default:
        return null;
    }
  };

  return (
    <motion.div
      style={{ width: size, height: size }}
      className="relative flex items-center justify-center shrink-0"
      animate={bodyMotion}
      transition={bodyTransition}
    >
      <svg viewBox="0 0 84 84" width={size} height={size} className="overflow-visible">
        <defs>
          <radialGradient id={`shuGlow-${size}`} cx="50%" cy="50%" r="55%">
            <stop offset="0%" stopColor={activeColor} stopOpacity="0.4" />
            <stop offset="100%" stopColor={activeColor} stopOpacity="0" />
          </radialGradient>
          <linearGradient id={`shuVisor-${size}`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#090D16" />
            <stop offset="100%" stopColor="#020408" />
          </linearGradient>
        </defs>

        {/* Ambient aura */}
        <circle cx="42" cy="44" r="34" fill={`url(#shuGlow-${size})`} />

        {/* Accessory behind/top */}
        {renderAccessory()}

        {/* Main futuristic rounded shell */}
        <rect
          x="14"
          y="21"
          width="56"
          height="46"
          rx="21"
          fill={bodyColor}
          stroke={activeColor}
          strokeOpacity="0.45"
          strokeWidth="2.2"
        />

        {/* Glossy OLED face visor */}
        <rect
          x="19.5"
          y="27"
          width="45"
          height="33"
          rx="15"
          fill={`url(#shuVisor-${size})`}
          stroke="rgba(255,255,255,0.09)"
          strokeWidth="1.2"
        />

        {/* Specular highlight */}
        <path
          d="M 27 31 Q 42 28.5 57 31"
          fill="none"
          stroke="rgba(255,255,255,0.16)"
          strokeWidth="1.8"
          strokeLinecap="round"
        />

        {/* Expressive eyes */}
        {renderEyes()}
      </svg>
    </motion.div>
  );
};
