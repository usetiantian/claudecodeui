import * as React from 'react';

import { cn } from '@/shared/utils';

type ShimmerProps = {
  children: string;
  className?: string;
  as?: React.ElementType;
};

/**
 * Streaming placeholder text with a static highlight.
 *
 * The highlight is a second copy of the text painted with a gradient that is
 * bright in the middle and softer at the edges — but never fully transparent,
 * or the first and last characters fade out and the text reads as truncated.
 *
 * Why it does not animate: every animated variant measured expensive
 * (2026-12-09, this machine, in a live session):
 *   - `transform` under a `mask-image` → the masked layer is re-rasterised
 *     every frame (a mask is not compositor-friendly) → ~22% of a core
 *   - `opacity` on a `bg-clip-text` element → the gradient text is repainted
 *     every frame → ~60% of a core
 *   - no animation at all → ~1% of a core
 * The bar still reads as live: it animates in and out, the elapsed timer
 * ticks, and the text says what is running. This mirrors how DSH shows its
 * own running state — a static indicator plus a one-shot entrance animation.
 */
export const Shimmer = React.memo<ShimmerProps>(({ children, className, as: Component = 'span' }) => {
  return (
    <Component className={cn('relative inline-block', className)}>
      <span className="invisible">{children}</span>
      <span aria-hidden="true" className="shimmer-highlight absolute inset-0 overflow-hidden">
        <span
          className="bg-[linear-gradient(90deg,hsl(var(--foreground)/0.55)_0%,hsl(var(--foreground))_50%,hsl(var(--foreground)/0.55)_100%)] bg-[length:200%_100%] bg-[position:50%_50%] bg-clip-text text-transparent"
        >
          {children}
        </span>
      </span>
    </Component>
  );
});
Shimmer.displayName = 'Shimmer';
