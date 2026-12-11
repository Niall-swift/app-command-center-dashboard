import type { Variants } from "framer-motion";
import { motion, useAnimation } from "framer-motion";
import { forwardRef, useCallback, useImperativeHandle, useRef } from "react";

import { cn } from "@/lib/utils";
import {
  useParentAnimatedTrigger,
  type AnimatedIconHandle,
  type AnimatedIconProps,
} from "./_shared";

const LEFT_VARIANTS: Variants = {
  normal: { x: 0 },
  animate: {
    x: [0, -0.7, 0.3, 0],
    transition: {
      duration: 0.6,
      times: [0, 0.4, 0.75, 1],
      ease: "easeInOut",
    },
  },
};

const RIGHT_VARIANTS: Variants = {
  normal: { x: 0 },
  animate: {
    x: [0, 0.7, -0.3, 0],
    transition: {
      duration: 0.6,
      times: [0, 0.4, 0.75, 1],
      ease: "easeInOut",
    },
  },
};

const Link2AnimatedIcon = forwardRef<AnimatedIconHandle, AnimatedIconProps>(
  ({ onMouseEnter, onMouseLeave, className, size, strokeWidth, style, ...props }, ref) => {
    const wrapperRef = useRef<HTMLSpanElement>(null);
    const controls = useAnimation();
    const isControlledRef = useRef(false);

    useImperativeHandle(ref, () => {
      isControlledRef.current = true;

      return {
        startAnimation: () => controls.start("animate"),
        stopAnimation: () => controls.start("normal"),
      };
    });

    const handleMouseEnter = useCallback(
      (e: React.MouseEvent<HTMLSpanElement>) => {
        if (isControlledRef.current) {
          onMouseEnter?.(e);
        } else {
          controls.start("animate");
        }
      },
      [controls, onMouseEnter]
    );

    const handleMouseLeave = useCallback(
      (e: React.MouseEvent<HTMLSpanElement>) => {
        if (isControlledRef.current) {
          onMouseLeave?.(e);
        } else {
          controls.start("normal");
        }
      },
      [controls, onMouseLeave]
    );

    useParentAnimatedTrigger(wrapperRef, handleMouseEnter, handleMouseLeave, className);


    return (

      <span
        ref={wrapperRef}
        data-animated-icon="true"
        className={cn(
          "inline-flex items-center justify-center shrink-0",
          !size && "size-4 [&>svg]:!w-full [&>svg]:!h-full",
          className
        )}
        style={size ? { width: size, height: size, ...style } : style}
        {...props}
      >
        <svg
          fill="none"
          height={size ?? "100%"}
          stroke="currentColor"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={strokeWidth ?? (/\bstroke-\[/.test(className || "") ? undefined : 2)}
          viewBox="0 0 24 24"
          width={size ?? "100%"}
          xmlns="http://www.w3.org/2000/svg"
        >
          <motion.g animate={controls} variants={LEFT_VARIANTS}>
            <path d="M9 17H7A5 5 0 0 1 7 7h2" />
            <line x1="8" x2="12" y1="12" y2="12" />
          </motion.g>
          <motion.g animate={controls} variants={RIGHT_VARIANTS}>
            <path d="M15 7h2a5 5 0 1 1 0 10h-2" />
            <line x1="16" x2="12" y1="12" y2="12" />
          </motion.g>
        </svg>
      </span>
    );
  }
);

Link2AnimatedIcon.displayName = "Link2AnimatedIcon";

export { Link2AnimatedIcon };
