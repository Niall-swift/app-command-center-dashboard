import type { Variants } from "framer-motion";
import { motion, useAnimation } from "framer-motion";
import { forwardRef, useCallback, useImperativeHandle, useRef } from "react";
import { cn } from "@/lib/utils";
import {
  useParentAnimatedTrigger,
  type AnimatedIconHandle,
  type AnimatedIconProps,
} from "./_shared";

const TOP_RECT_VARIANTS: Variants = {
  normal: { y: 0 },
  animate: {
    y: [0, 12, 12, 0],
    transition: {
      duration: 0.9,
      ease: "easeInOut",
      repeat: 1,
      times: [0, 0.35, 0.65, 1],
    },
  },
};

const BOTTOM_RECT_VARIANTS: Variants = {
  normal: { y: 0 },
  animate: {
    y: [0, -12, -12, 0],
    transition: {
      duration: 0.9,
      ease: "easeInOut",
      repeat: 1,
      times: [0, 0.35, 0.65, 1],
    },
  },
};

const ServerAnimatedIcon = forwardRef<AnimatedIconHandle, AnimatedIconProps>(
  ({ onMouseEnter, onMouseLeave, className, size, strokeWidth, style, ...props }, ref) => {
    const wrapperRef = useRef<HTMLSpanElement>(null);
    const controls = useAnimation();
    const isControlledRef = useRef(false);

    useImperativeHandle(ref, () => {
      isControlledRef.current = ref != null;
      return {
        startAnimation: () => controls.start("animate"),
        stopAnimation: () => controls.start("normal"),
      };
    }, [controls, ref]);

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
          className="overflow-visible"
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
          <motion.g
            animate={controls}
            initial="normal"
            variants={TOP_RECT_VARIANTS}
          >
            <rect height="8" rx="2" ry="2" width="20" x="2" y="2" />
            <line x1="6" x2="10" y1="6" y2="6" />
          </motion.g>
          <motion.g
            animate={controls}
            initial="normal"
            variants={BOTTOM_RECT_VARIANTS}
          >
            <rect height="8" rx="2" ry="2" width="20" x="2" y="14" />
            <line x1="6" x2="10" y1="18" y2="18" />
          </motion.g>
        </svg>
      </span>
    );
  }
);

ServerAnimatedIcon.displayName = "ServerAnimatedIcon";

export { ServerAnimatedIcon };
