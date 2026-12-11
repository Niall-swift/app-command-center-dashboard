import React from 'react';
import * as TooltipPrimitive from '@radix-ui/react-tooltip';
import { HelpCircle } from '@/components/icons';
import { cn } from '@/lib/utils';
import type { StatusHelpInfo, StatusHelpSeverity } from '@/utils/connectionStatusMeta';

const SEVERITY_PILL_CLASS: Record<StatusHelpSeverity, string> = {
  ok: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30',
  info: 'bg-sky-500/15 text-sky-600 dark:text-sky-400 border-sky-500/30',
  warn: 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30',
  critical: 'bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/30',
};

const SEVERITY_DOT_CLASS: Record<StatusHelpSeverity, string> = {
  ok: 'bg-emerald-500',
  info: 'bg-sky-500',
  warn: 'bg-amber-500',
  critical: 'bg-rose-500',
};

interface StatusHelpTooltipProps {
  info: StatusHelpInfo;
  children: React.ReactNode;
  side?: 'top' | 'right' | 'bottom' | 'left';
  align?: 'start' | 'center' | 'end';
  delayDuration?: number;
  className?: string;
  showHelpIcon?: boolean;
  focusable?: boolean;
}

/**
 * Rich hover tooltip explaining what a connection/contract/optical status means,
 * its likely cause, and recommended operator action. Uses a Portal so tooltips
 * are never clipped by scrollable sidebars.
 */
export const StatusHelpTooltip: React.FC<StatusHelpTooltipProps> = ({
  info,
  children,
  side = 'left',
  align = 'center',
  delayDuration = 140,
  className,
  showHelpIcon = false,
  focusable = false,
}) => {
  return (
    <TooltipPrimitive.Root delayDuration={delayDuration}>
      <TooltipPrimitive.Trigger asChild>
        <span
          tabIndex={focusable ? 0 : undefined}
          className={cn(
            'inline-flex items-center gap-1 cursor-help focus:outline-none focus-visible:ring-1 focus-visible:ring-primary/60 rounded',
            className
          )}
        >
          {children}
          {showHelpIcon && (
            <HelpCircle className="w-2.5 h-2.5 opacity-60 shrink-0" aria-hidden="true" />
          )}
        </span>
      </TooltipPrimitive.Trigger>
      <TooltipPrimitive.Portal>
        <TooltipPrimitive.Content
          side={side}
          align={align}
          sideOffset={8}
          collisionPadding={12}
          className={cn(
            'z-[90] w-72 max-w-[85vw] rounded-xl border border-border/80 bg-popover/98 backdrop-blur-md p-3 text-popover-foreground shadow-xl',
            'animate-in fade-in-0 zoom-in-95 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95',
            'data-[side=bottom]:slide-in-from-top-1.5 data-[side=left]:slide-in-from-right-1.5 data-[side=right]:slide-in-from-left-1.5 data-[side=top]:slide-in-from-bottom-1.5'
          )}
        >
          <div className="space-y-2 text-left">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <span
                  className={cn('w-2 h-2 rounded-full shrink-0', SEVERITY_DOT_CLASS[info.severity])}
                />
                <p className="text-xs font-bold leading-snug text-foreground">
                  {info.title}
                </p>
              </div>
              <span
                className={cn(
                  'text-[9px] font-bold uppercase tracking-wide px-1.5 py-0.5 rounded border shrink-0',
                  SEVERITY_PILL_CLASS[info.severity]
                )}
              >
                {info.severityLabel}
              </span>
            </div>

            <p className="text-[11px] leading-relaxed text-foreground/90">
              {info.meaning}
            </p>

            {info.possibleCause && (
              <div className="rounded-lg bg-muted/60 px-2.5 py-1.5 border border-border/50">
                <p className="text-[9px] font-bold uppercase tracking-wider text-muted-foreground mb-0.5">
                  Causa comum
                </p>
                <p className="text-[10.5px] leading-snug text-muted-foreground">
                  {info.possibleCause}
                </p>
              </div>
            )}

            {info.recommendedAction && (
              <div className="rounded-lg bg-primary/5 px-2.5 py-1.5 border border-primary/15">
                <p className="text-[9px] font-bold uppercase tracking-wider text-primary mb-0.5">
                  O que fazer
                </p>
                <p className="text-[10.5px] leading-snug text-foreground/85">
                  {info.recommendedAction}
                </p>
              </div>
            )}
          </div>
          <TooltipPrimitive.Arrow className="fill-popover stroke-border/80 stroke-1" />
        </TooltipPrimitive.Content>
      </TooltipPrimitive.Portal>
    </TooltipPrimitive.Root>
  );
};
