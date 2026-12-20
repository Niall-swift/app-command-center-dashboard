import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTheme } from 'next-themes';
import {
  resolveAccentTokens,
  useUiPreferences,
  type CursorSizeMode,
  type CursorStyleMode,
} from '@/contexts/UiPreferencesContext';

type CursorContextState = 'default' | 'pointer' | 'text' | 'disabled';

interface ClickRipple {
  id: number;
  x: number;
  y: number;
}

const SIZE_SCALES: Record<CursorSizeMode, number> = {
  sm: 0.82,
  md: 1,
  lg: 1.28,
};

function detectTargetContext(target: EventTarget | null): {
  mode: CursorContextState;
  overIframe: boolean;
} {
  if (!(target instanceof Element)) {
    return { mode: 'default', overIframe: false };
  }
  if (target.closest('iframe, [data-native-cursor="true"]')) {
    return { mode: 'default', overIframe: true };
  }
  if (target.closest('[disabled], [aria-disabled="true"]')) {
    return { mode: 'disabled', overIframe: false };
  }
  if (
    target.closest(
      'input:not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="color"]):not([type="button"]):not([type="submit"]), textarea, [contenteditable="true"]'
    )
  ) {
    return { mode: 'text', overIframe: false };
  }
  if (
    target.closest(
      'a, button, select, [role="button"], [role="menuitem"], [role="tab"], [role="option"], [data-sidebar="menu-button"], label[for], summary, .cursor-pointer'
    )
  ) {
    return { mode: 'pointer', overIframe: false };
  }
  return { mode: 'default', overIframe: false };
}

function renderCustomPointerBody(
  style: CursorStyleMode,
  color: string,
  contextMode: CursorContextState,
  pressed: boolean,
  isDark: boolean,
  scale: number
) {
  if (contextMode === 'text') {
    return (
      <div
        className="transition-transform duration-100"
        style={{
          transform: `translate(-50%, -50%) scale(${scale * (pressed ? 0.88 : 1)})`,
        }}
      >
        <div
          className="rounded-full"
          style={{
            width: 2.5,
            height: 20,
            backgroundColor: color,
            boxShadow: isDark
              ? `0 0 8px ${color}aa, 0 0 1px #000`
              : `0 0 0 1px rgba(255,255,255,0.85)`,
          }}
        />
      </div>
    );
  }

  const hoverScale =
    contextMode === 'pointer' ? (pressed ? 0.86 : 1.18) : pressed ? 0.86 : 1;

  if (style === 'arrow' || style === 'retro') {
    const isRetro = style === 'retro';
    const fillColor = isRetro ? (isDark ? '#F8FAFC' : '#0F172A') : color;
    const strokeColor = isRetro ? (isDark ? '#0F172A' : '#FFFFFF') : '#FFFFFF';
    const svgSize = Math.round(24 * scale);

    return (
      <div
        className="transition-transform duration-150 ease-out"
        style={{
          transform: `translate(-3px, -2px) scale(${
            contextMode === 'pointer' ? (pressed ? 0.88 : 1.12) : pressed ? 0.9 : 1
          }) rotate(${contextMode === 'pointer' ? -8 : 0}deg)`,
          filter: isRetro
            ? 'drop-shadow(0 2px 4px rgba(0,0,0,0.35))'
            : `drop-shadow(0 3px 8px ${color}66)`,
        }}
      >
        <svg
          width={svgSize}
          height={svgSize}
          viewBox="0 0 24 24"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <path
            d="M4.5 3.2L19.4 10.9C20.2 11.3 20.1 12.5 19.2 12.8L13.1 14.6L10.3 20.4C9.9 21.2 8.7 21.1 8.4 20.2L3.5 4.5C3.2 3.7 3.8 2.9 4.5 3.2Z"
            fill={fillColor}
            stroke={strokeColor}
            strokeWidth="1.65"
            strokeLinejoin="round"
          />
        </svg>
      </div>
    );
  }

  if (style === 'crosshair') {
    const dim = Math.round(24 * scale);
    return (
      <div
        className="transition-transform duration-150 ease-out"
        style={{
          transform: `translate(-50%, -50%) scale(${hoverScale}) rotate(${
            contextMode === 'pointer' ? 45 : 0
          }deg)`,
        }}
      >
        <svg
          width={dim}
          height={dim}
          viewBox="0 0 24 24"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <circle
            cx="12"
            cy="12"
            r="2.2"
            fill={color}
          />
          <path
            d="M12 2.5V7M12 17V21.5M2.5 12H7M17 12H21.5"
            stroke={color}
            strokeWidth="1.9"
            strokeLinecap="round"
          />
        </svg>
      </div>
    );
  }

  // 'halo' e 'spotlight': ponto central cirúrgico de 0ms de latência
  const dotSize = Math.round((style === 'spotlight' ? 8 : 6) * scale);
  return (
    <div
      className="transition-transform duration-150 ease-out"
      style={{
        transform: `translate(-50%, -50%) scale(${pressed ? 0.72 : contextMode === 'pointer' ? 1.25 : 1})`,
      }}
    >
      <div
        className="rounded-full"
        style={{
          width: dotSize,
          height: dotSize,
          backgroundColor: color,
          boxShadow:
            style === 'spotlight'
              ? `0 0 12px ${color}, 0 0 0 2px rgba(255,255,255,0.85)`
              : `0 0 0 1.5px rgba(255,255,255,0.9), 0 1px 4px rgba(0,0,0,0.35)`,
          opacity: contextMode === 'disabled' ? 0.45 : 1,
        }}
      />
    </div>
  );
}

/**
 * Overlay global de cursor customizável em 60-120fps (GPU transform direto em refs).
 * Ativa apenas em dispositivos com ponteiro fino (`mouse`) e pausa automaticamente
 * sobre iframes/toque para nunca bloquear a usabilidade.
 */
export const CustomCursorOverlay: React.FC = () => {
  const { preferences } = useUiPreferences();
  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme === 'dark';

  const [finePointerSupported, setFinePointerSupported] = useState<boolean>(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
    return window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  });
  const [visible, setVisible] = useState(false);
  const [overIframe, setOverIframe] = useState(false);
  const [contextMode, setContextMode] = useState<CursorContextState>('default');
  const [pressed, setPressed] = useState(false);
  const [ripples, setRipples] = useState<ClickRipple[]>([]);

  const primaryRef = useRef<HTMLDivElement | null>(null);
  const followerRef = useRef<HTMLDivElement | null>(null);

  const targetPosRef = useRef({ x: -100, y: -100 });
  const trailPosRef = useRef({ x: -100, y: -100 });
  const hasMovedRef = useRef(false);
  const rafRef = useRef<number | null>(null);
  const rippleIdRef = useRef(0);

  const isEnabled = finePointerSupported && preferences.cursorStyle !== 'system';
  const activeColor =
    preferences.cursorColorMode === 'custom'
      ? preferences.cursorCustomColor
      : resolveAccentTokens(preferences.accent, preferences.customAccentColor, isDark).swatch;
  const scale = SIZE_SCALES[preferences.cursorSize] || 1;
  const showFollower =
    isEnabled &&
    !overIframe &&
    preferences.cursorTrail &&
    !preferences.reducedMotion &&
    contextMode !== 'text';

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(hover: hover) and (pointer: fine)');
    const sync = () => setFinePointerSupported(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  // Controla atributo global para ocultar cursor nativo apenas quando overlay está pronto e visível
  useEffect(() => {
    const root = document.documentElement;
    if (isEnabled && visible && !overIframe) {
      root.dataset.customCursorActive = 'true';
    } else {
      delete root.dataset.customCursorActive;
    }
    return () => {
      delete root.dataset.customCursorActive;
    };
  }, [isEnabled, visible, overIframe]);

  useEffect(() => {
    if (!isEnabled) {
      setVisible(false);
      return;
    }

    let lastContext: CursorContextState = 'default';
    let lastIframe = false;
    let lastVisible = false;
    let lastTarget: EventTarget | null = null;

    const handlePointerMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch') {
        if (lastVisible) {
          lastVisible = false;
          setVisible(false);
        }
        return;
      }
      targetPosRef.current.x = e.clientX;
      targetPosRef.current.y = e.clientY;
      if (!hasMovedRef.current) {
        hasMovedRef.current = true;
        trailPosRef.current.x = e.clientX;
        trailPosRef.current.y = e.clientY;
      }
      if (primaryRef.current) {
        primaryRef.current.style.transform = `translate3d(${e.clientX}px, ${e.clientY}px, 0)`;
      }

      if (e.target !== lastTarget) {
        lastTarget = e.target;
        const detected = detectTargetContext(e.target);
        if (detected.overIframe !== lastIframe) {
          lastIframe = detected.overIframe;
          setOverIframe(detected.overIframe);
        }
        if (detected.mode !== lastContext) {
          lastContext = detected.mode;
          setContextMode(detected.mode);
        }
      }
      if (!lastVisible) {
        lastVisible = true;
        setVisible(true);
      }
    };

    const handlePointerDown = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      setPressed(true);
      if (preferences.cursorClickEffect && !preferences.reducedMotion && !lastIframe) {
        const nextId = ++rippleIdRef.current;
        setRipples((prev) => [...prev.slice(-3), { id: nextId, x: e.clientX, y: e.clientY }]);
        window.setTimeout(() => {
          setRipples((prev) => prev.filter((item) => item.id !== nextId));
        }, 420);
      }
    };

    const handlePointerUp = () => setPressed(false);
    const handleMouseLeave = () => {
      lastVisible = false;
      lastTarget = null;
      setVisible(false);
      setPressed(false);
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    window.addEventListener('pointerdown', handlePointerDown, { passive: true });
    window.addEventListener('pointerup', handlePointerUp, { passive: true });
    document.addEventListener('mouseleave', handleMouseLeave);
    window.addEventListener('blur', handleMouseLeave);

    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('pointerup', handlePointerUp);
      document.removeEventListener('mouseleave', handleMouseLeave);
      window.removeEventListener('blur', handleMouseLeave);
    };
  }, [isEnabled, preferences.cursorClickEffect, preferences.reducedMotion]);

  // Loop de suavização GPU somente quando o anel/trilha seguidor está ativo
  useEffect(() => {
    if (!showFollower || !visible) {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      return;
    }

    const tick = () => {
      const target = targetPosRef.current;
      const trail = trailPosRef.current;
      trail.x += (target.x - trail.x) * 0.24;
      trail.y += (target.y - trail.y) * 0.24;
      if (followerRef.current) {
        followerRef.current.style.transform = `translate3d(${trail.x}px, ${trail.y}px, 0)`;
      }
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [showFollower, visible]);

  if (!isEnabled || typeof document === 'undefined') {
    return null;
  }

  const ringSize = Math.round(
    (preferences.cursorStyle === 'spotlight' ? 42 : 28) *
      scale *
      (contextMode === 'pointer' ? 1.35 : pressed ? 0.8 : 1)
  );

  return createPortal(
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-[99999] overflow-hidden"
      style={{ opacity: visible && !overIframe ? 1 : 0, transition: 'opacity 120ms ease' }}
    >
      {/* Aura / Anel seguidor suave */}
      {showFollower && (
        <div
          ref={followerRef}
          className="fixed top-0 left-0 will-change-transform"
          style={{
            transform: `translate3d(${trailPosRef.current.x}px, ${trailPosRef.current.y}px, 0)`,
          }}
        >
          <div
            className="rounded-full transition-[width,height,background-color,border-color] duration-150 ease-out"
            style={{
              width: ringSize,
              height: ringSize,
              transform: 'translate(-50%, -50%)',
              border:
                preferences.cursorStyle === 'spotlight'
                  ? 'none'
                  : `1.5px solid ${activeColor}${contextMode === 'pointer' ? 'bb' : '66'}`,
              background:
                preferences.cursorStyle === 'spotlight'
                  ? `radial-gradient(circle, ${activeColor}40 0%, ${activeColor}12 52%, transparent 74%)`
                  : contextMode === 'pointer'
                  ? `${activeColor}18`
                  : 'transparent',
            }}
          />
        </div>
      )}

      {/* Ondas de clique */}
      {ripples.map((r) => (
        <span
          key={r.id}
          className="fixed top-0 left-0 rounded-full animate-ping"
          style={{
            width: Math.round(24 * scale),
            height: Math.round(24 * scale),
            left: r.x - Math.round(12 * scale),
            top: r.y - Math.round(12 * scale),
            border: `2px solid ${activeColor}`,
            opacity: 0.55,
            animationDuration: '420ms',
            animationIterationCount: 1,
          }}
        />
      ))}

      {/* Ponteiro principal instantâneo */}
      <div
        ref={primaryRef}
        className="fixed top-0 left-0 will-change-transform"
        style={{
          transform: `translate3d(${targetPosRef.current.x}px, ${targetPosRef.current.y}px, 0)`,
        }}
      >
        {renderCustomPointerBody(
          preferences.cursorStyle,
          activeColor,
          contextMode,
          pressed,
          isDark,
          scale
        )}
      </div>
    </div>,
    document.body
  );
};
