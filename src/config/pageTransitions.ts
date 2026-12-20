import { createContext } from 'react';
import type { TargetAndTransition, Transition } from 'framer-motion';

export type PageTransitionStyle = 'apple' | 'slide' | 'zoom' | 'fade' | 'none';

export const PAGE_TRANSITION_OPTIONS: Array<{
  id: PageTransitionStyle;
  label: string;
  subtitle: string;
}> = [
  { id: 'apple', label: 'Apple Suave', subtitle: 'Sobe leve com profundidade' },
  { id: 'slide', label: 'Deslizar', subtitle: 'Entrada lateral contínua' },
  { id: 'zoom', label: 'Zoom Foco', subtitle: 'Escala sutil centralizada' },
  { id: 'fade', label: 'Fade Limpo', subtitle: 'Dissolução discreta' },
  { id: 'none', label: 'Instantâneo', subtitle: 'Sem animação de rota' },
];

export interface PageTransitionSpec {
  initial: TargetAndTransition;
  animate: TargetAndTransition;
  transition: Transition;
}

const APPLE_EASE = [0.22, 1, 0.36, 1] as const;

export function getPageTransitionSpec(
  style: PageTransitionStyle = 'apple',
  reducedMotion = false
): PageTransitionSpec {
  if (reducedMotion || style === 'none') {
    return {
      initial: { opacity: 1, x: 0, y: 0, scale: 1 },
      animate: { opacity: 1, x: 0, y: 0, scale: 1 },
      transition: { duration: 0 },
    };
  }

  switch (style) {
    case 'slide':
      return {
        initial: { opacity: 0, x: 24, y: 0, scale: 1 },
        animate: { opacity: 1, x: 0, y: 0, scale: 1 },
        transition: { duration: 0.22, ease: APPLE_EASE },
      };
    case 'zoom':
      return {
        initial: { opacity: 0, x: 0, y: 0, scale: 0.965 },
        animate: { opacity: 1, x: 0, y: 0, scale: 1 },
        transition: { duration: 0.22, ease: APPLE_EASE },
      };
    case 'fade':
      return {
        initial: { opacity: 0, x: 0, y: 0, scale: 1 },
        animate: { opacity: 1, x: 0, y: 0, scale: 1 },
        transition: { duration: 0.18, ease: 'easeOut' },
      };
    case 'apple':
    default:
      return {
        initial: { opacity: 0, x: 0, y: 14, scale: 0.988 },
        animate: { opacity: 1, x: 0, y: 0, scale: 1 },
        transition: { duration: 0.24, ease: APPLE_EASE },
      };
  }
}

/**
 * Sinaliza que o componente filho já está dentro do estágio animado global (`AnimatedRoutes`),
 * evitando animação duplicada nas páginas que também envolvem seu JSX com `<PageTransition>`.
 */
export const RouteTransitionContext = createContext(false);
