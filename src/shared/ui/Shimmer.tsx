import * as React from 'react';

import { cn } from '@/shared/utils';

type ShimmerProps = {
  children: string;
  className?: string;
  as?: React.ElementType;
};

/**
 * Streaming placeholder text with a travelling highlight.
 *
 * The highlight is a second copy of the text masked by a moving gradient. The
 * gradient travels with `transform`, and the mask is a static gradient, so the
 * whole effect runs on the compositor: no repaint per frame and no layout.
 *
 * An earlier version animated `background-position` on the element itself.
 * Background position is not a compositor-friendly property, so every frame
 * went through style recalculation and repaint — and because these spinners
 * sit inside the transcript, that recalc resolved against the whole document.
 */
export const Shimmer = React.memo<ShimmerProps>(({ children, className, as: Component = 'span' }) => {
  return (
    <Component className={cn('relative inline-block', className)}>
      <span className="invisible">{children}</span>
      <span
        aria-hidden="true"
        className="animate-shimmer absolute inset-0 overflow-hidden"
      >
        <span
          className="bg-[linear-gradient(90deg,transparent_33%,hsl(var(--foreground))_50%,transparent_67%)] bg-[length:200%_100%] bg-clip-text text-transparent"
          style={{
            maskImage: 'linear-gradient(90deg,transparent 33%,black 50%,transparent 67%)',
            WebkitMaskImage: 'linear-gradient(90deg,transparent 33%,black 50%,transparent 67%)',
          }}
        >
          {children}
        </span>
      </span>
    </Component>
  );
});
Shimmer.displayName = 'Shimmer';
