import React, { forwardRef, useContext } from 'react';
import { motion } from 'framer-motion';
import {
  getPageTransitionSpec,
  RouteTransitionContext,
} from '@/config/pageTransitions';
import { useOptionalUiPreferences } from '@/contexts/UiPreferencesContext';

interface PageTransitionProps {
  children: React.ReactNode;
  className?: string;
}

const PageTransition = forwardRef<HTMLDivElement, PageTransitionProps>(
  ({ children, className }, ref) => {
    const insideRouteStage = useContext(RouteTransitionContext);
    const uiPrefs = useOptionalUiPreferences();
    const spec = getPageTransitionSpec(
      uiPrefs?.preferences.pageTransitionStyle ?? 'apple',
      uiPrefs?.preferences.reducedMotion ?? false
    );
    const resolvedClassName = className ?? 'w-full';

    // Quando a rota já é animada pelo estágio pai (AnimatedRoutes / Chat Keep-Alive), evita dupla animação.
    if (insideRouteStage) {
      return (
        <div ref={ref} className={resolvedClassName}>
          {children}
        </div>
      );
    }

    return (
      <motion.div
        ref={ref}
        initial={spec.initial}
        animate={{ ...spec.animate, transitionEnd: { transform: 'none' } }}
        transition={spec.transition}
        className={resolvedClassName}
      >
        {children}
      </motion.div>
    );
  }
);

PageTransition.displayName = 'PageTransition';

export default PageTransition;
