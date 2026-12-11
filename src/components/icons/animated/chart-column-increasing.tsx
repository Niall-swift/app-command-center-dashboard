import type { Variants } from "framer-motion";
import { motion, useAnimation } from "framer-motion";
import { forwardRef, useCallback, useImperativeHandle, useRef } from "react";

import { cn } from "@/lib/utils";
import {
  useParentAnimatedTrigger,
  type AnimatedIconHandle,
  type AnimatedIconProps,
} from "./_shared";

const LINE_VARIANTS: Variants = {
  visible: { pathLength: 1, opacity: 1 },
  hidden: { pathLength: 0, opacity: 0 },
};

const ChartColumnIncreasingAnimatedIcon = forwardRef<AnimatedIconHandle, AnimatedIconProps>(({ onMouseEnter, onMouseLeave, className, size, strokeWidth, style, ...props }, ref) => {
    const wrapperRef = useRef<HTMLSpanElement>(null);
  const controls = useAnimation();
  const isControlledRef = useRef(false);

  useImperativeHandle(ref, () => {
    isControlledRef.current = true;

    return {
      startAnimation: async () => {
        await controls.start((i) => ({
          pathLength: 0,
          opacity: 0,
          transition: { delay: i * 0.1, duration: 0.3 },
        }));
        await controls.start((i) => ({
          pathLength: 1,
          opacity: 1,
          transition: { delay: i * 0.1, duration: 0.3 },
        }));
      },
      stopAnimation: () => controls.start("visible"),
    };
  });

  const handleMouseEnter = useCallback(
    async (e: React.MouseEvent<HTMLSpanElement>) => {
      if (isControlledRef.current) {
        onMouseEnter?.(e);
      } else {
        await controls.start((i) => ({
          pathLength: 0,
          opacity: 0,
          transition: { delay: i * 0.1, duration: 0.3 },
        }));
        await controls.start((i) => ({
          pathLength: 1,
          opacity: 1,
          transition: { delay: i * 0.1, duration: 0.3 },
        }));
      }
    },
    [controls, onMouseEnter]
  );

  const handleMouseLeave = useCallback(
    (e: React.MouseEvent<HTMLSpanElement>) => {
      if (isControlledRef.current) {
        onMouseLeave?.(e);
      } else {
        controls.start("visible");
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
        <motion.path
          animate={controls}
          custom={1}
          d="M13 17V9"
          initial="visible"
          variants={LINE_VARIANTS}
        />
        <motion.path
          animate={controls}
          custom={2}
          d="M18 17V5"
          initial="visible"
          variants={LINE_VARIANTS}
        />
        <path d="M3 3v16a2 2 0 0 0 2 2h16" />
        <motion.path
          animate={controls}
          custom={0}
          d="M8 17v-3"
          initial="visible"
          variants={LINE_VARIANTS}
        />
      </svg>
    </span>
  );
});

ChartColumnIncreasingAnimatedIcon.displayName = "ChartColumnIncreasingAnimatedIcon";

export { ChartColumnIncreasingAnimatedIcon };
