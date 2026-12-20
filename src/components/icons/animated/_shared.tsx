import { type ComponentType, type HTMLAttributes, type MouseEvent, type RefObject, forwardRef, useEffect, useRef } from "react";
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

const INTERACTIVE_PARENT_SELECTOR =
  'button, a, [role="button"], [data-sidebar="menu-button"]';

interface TriggerEntry {
  enter: () => void;
  leave: () => void;
}

const interactiveIconTargets = new WeakMap<Element, Set<TriggerEntry>>();
let delegatedListenersAttached = false;
let activeHoverChain: Element[] = [];

function getInteractiveChain(node: EventTarget | null): Element[] {
  const chain: Element[] = [];
  if (!(node instanceof Element)) return chain;
  let cur: Element | null = node.closest(INTERACTIVE_PARENT_SELECTOR);
  while (cur) {
    if (interactiveIconTargets.has(cur)) {
      chain.push(cur);
    }
    cur = cur.parentElement ? cur.parentElement.closest(INTERACTIVE_PARENT_SELECTOR) : null;
  }
  return chain;
}

function ensureDelegatedListeners() {
  if (delegatedListenersAttached || typeof document === "undefined") return;
  delegatedListenersAttached = true;

  document.addEventListener(
    "pointerover",
    (e) => {
      if (e.pointerType === "touch") return;
      if (document.documentElement.dataset.reducedMotion === "true") return;
      const nextChain = getInteractiveChain(e.target);
      if (nextChain.length === 0) return;

      for (const target of nextChain) {
        if (!activeHoverChain.includes(target)) {
          const entries = interactiveIconTargets.get(target);
          entries?.forEach((entry) => entry.enter());
        }
      }
      activeHoverChain = Array.from(new Set([...activeHoverChain, ...nextChain]));
    },
    { passive: true }
  );

  document.addEventListener(
    "pointerout",
    (e) => {
      if (activeHoverChain.length === 0) return;
      const relatedChain = getInteractiveChain(e.relatedTarget);
      const nextActive: Element[] = [];
      for (const target of activeHoverChain) {
        if (relatedChain.includes(target)) {
          nextActive.push(target);
        } else {
          const entries = interactiveIconTargets.get(target);
          entries?.forEach((entry) => entry.leave());
        }
      }
      activeHoverChain = nextActive;
    },
    { passive: true }
  );
}

/**
 * Dispara a animação do ícone via 1 listener global delegado quando está dentro
 * de um controle interativo (button, link, menu), evitando centenas de listeners individuais.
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
    if (typeof document !== "undefined" && document.documentElement.dataset.reducedMotion === "true") {
      return;
    }

    const target = el.closest(INTERACTIVE_PARENT_SELECTOR);
    if (!target) return;

    ensureDelegatedListeners();

    const entry: TriggerEntry = {
      enter: () => enterRef.current({} as MouseEvent<HTMLSpanElement>),
      leave: () => leaveRef.current({} as MouseEvent<HTMLSpanElement>),
    };

    let set = interactiveIconTargets.get(target);
    if (!set) {
      set = new Set();
      interactiveIconTargets.set(target, set);
    }
    set.add(entry);

    return () => {
      const existing = interactiveIconTargets.get(target);
      if (existing) {
        existing.delete(entry);
        if (existing.size === 0) {
          interactiveIconTargets.delete(target);
        }
      }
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
 * Ícones complementares com transição CSS compositor (zero hooks Framer Motion e zero listeners JS).
 */
export function createAnimatedFallbackIcon(
  IconComponent: StaticLucideComponent,
  displayName: string
) {
  const AnimatedFallback = forwardRef<AnimatedIconHandle, AnimatedIconProps>(
    ({ className, size, strokeWidth, style, ...props }, _ref) => {
      const isSpinning = typeof className === "string" && className.includes("animate-spin");

      return (
        <span
          data-animated-icon="true"
          data-avl-fallback-icon={isSpinning ? undefined : "true"}
          className={cn(
            "inline-flex items-center justify-center shrink-0",
            !size && "size-4 [&>svg]:!w-full [&>svg]:!h-full",
            className
          )}
          style={size ? { width: size, height: size, ...style } : style}
          {...props}
        >
          <IconComponent
            size={size}
            strokeWidth={strokeWidth}
            className={size ? undefined : "w-full h-full"}
            aria-hidden="true"
          />
        </span>
      );
    }
  );

  AnimatedFallback.displayName = displayName;
  return AnimatedFallback;
}
