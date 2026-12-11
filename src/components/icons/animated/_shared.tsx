import { motion } from "framer-motion";
import type { ComponentType, HTMLAttributes, MouseEvent, RefObject } from "react";
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import { cn } from "@/lib/utils";

export interface AnimatedIconHandle {
  startAnimation: () => void;
  stopAnimation: () => void;
}

export interface AnimatedIconProps extends Omit<HTMLAttributes<HTMLSpanElement>, "children"> {
  size?: number | string;
  strokeWidth?: number | string;
}

type MouseHandler = (e: MouseEvent<HTMLSpanElement>) => void;

/**
 * Dispara a animação do ícone ao passar o mouse sobre o botão/link pai
 * (ou sobre o próprio ícone caso não esteja dentro de elemento clicável).
 */
export function useParentAnimatedTrigger(
  wrapperRef: RefObject<HTMLSpanElement | null>,
  onEnter: MouseHandler,
  onLeave: MouseHandler,
  className?: string
) {
  const enterRef = useRef(onEnter);
  const leaveRef = useRef(onLeave);
  enterRef.current = onEnter;
  leaveRef.current = onLeave;

  const isSpinning = typeof className === "string" && className.includes("animate-spin");

  useEffect(() => {
    const el = wrapperRef.current;
    if (!el || isSpinning) return;

    const target =
      el.closest('button, a, [role="button"], [data-sidebar="menu-button"]') || el;

    const handleEnter = () => {
      enterRef.current({} as MouseEvent<HTMLSpanElement>);
    };
    const handleLeave = () => {
      leaveRef.current({} as MouseEvent<HTMLSpanElement>);
    };

    target.addEventListener("mouseenter", handleEnter, { passive: true });
    target.addEventListener("mouseleave", handleLeave, { passive: true });

    return () => {
      target.removeEventListener("mouseenter", handleEnter);
      target.removeEventListener("mouseleave", handleLeave);
    };
  }, [wrapperRef, isSpinning]);
}

type StaticLucideComponent = ComponentType<{
  className?: string;
  size?: number | string;
  strokeWidth?: number | string;
  "aria-hidden"?: boolean | "true" | "false";
}>;

/**
 * Envolve ícones especializados do catálogo Lucide que não existem ainda no lucide-animated.com
 * com a mesma física spring no hover e compatibilidade total com classes Tailwind `w-*` e `h-*`.
 */
export function createAnimatedFallbackIcon(
  IconComponent: StaticLucideComponent,
  displayName: string
) {
  const AnimatedFallback = forwardRef<AnimatedIconHandle, AnimatedIconProps>(
    ({ onMouseEnter, onMouseLeave, className, size, strokeWidth, style, ...props }, ref) => {
      const wrapperRef = useRef<HTMLSpanElement>(null);
      const isControlledRef = useRef(false);
      const [active, setActive] = useState(false);

      useImperativeHandle(ref, () => {
        isControlledRef.current = true;
        return {
          startAnimation: () => setActive(true),
          stopAnimation: () => setActive(false),
        };
      });

      const handleEnter = (e: MouseEvent<HTMLSpanElement>) => {
        if (isControlledRef.current) {
          onMouseEnter?.(e);
        } else {
          setActive(true);
        }
      };

      const handleLeave = (e: MouseEvent<HTMLSpanElement>) => {
        if (isControlledRef.current) {
          onMouseLeave?.(e);
        } else {
          setActive(false);
        }
      };

      useParentAnimatedTrigger(wrapperRef, handleEnter, handleLeave, className);

      const isSpinning = typeof className === "string" && className.includes("animate-spin");

      return (
        <motion.span
          ref={wrapperRef}
          data-animated-icon="true"
          animate={
            isSpinning
              ? undefined
              : active
              ? { scale: 1.12, y: -0.5 }
              : { scale: 1, y: 0 }
          }
          transition={{ type: "spring", stiffness: 420, damping: 24 }}
          className={cn(
            "inline-flex items-center justify-center shrink-0",
            !size && "size-4 [&>svg]:!w-full [&>svg]:!h-full",
            className
          )}
          style={size ? { width: size, height: size, ...style } : style}
          {...(props as Record<string, unknown>)}
        >
          <IconComponent
            size={size}
            strokeWidth={strokeWidth}
            className={size ? undefined : "w-full h-full"}
            aria-hidden="true"
          />
        </motion.span>
      );
    }
  );

  AnimatedFallback.displayName = displayName;
  return AnimatedFallback;
}
