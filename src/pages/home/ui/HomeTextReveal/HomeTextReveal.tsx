import { clsx } from 'clsx';
import { useEffect, useRef, useState, type ComponentPropsWithoutRef } from 'react';

export type HomeTextRevealProps = ComponentPropsWithoutRef<'h2'> & {
  variant: 'shutter' | 'scan' | 'aperture';
  reducedMotion: boolean;
};

type TextState = 'idle' | 'prepared' | 'entering' | 'revealed';

/** Pass non-interactive phrasing content. Mark shutter spans or the aperture em with `home__text-line`. */
export function HomeTextReveal({
  variant,
  reducedMotion,
  className,
  children,
  ...headingProps
}: HomeTextRevealProps) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [state, setState] = useState<TextState>('idle');
  const entering = state === 'entering';
  const revealed = entering || state === 'revealed';

  useEffect(() => {
    const preference = window.matchMedia?.('(prefers-reduced-motion: reduce)');

    if (revealed) {
      if (!entering) {
        return;
      }

      if (reducedMotion || preference?.matches !== false) {
        setState('revealed');

        return;
      }

      // Drop the animation selector after the longest entrance, including its stagger.
      const timeout = window.setTimeout(() => setState('revealed'), 500);

      return () => window.clearTimeout(timeout);
    }

    const heading = headingRef.current;

    if (!heading || typeof window.IntersectionObserver !== 'function') {
      return;
    }

    let observing = true;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!observing) {
          return;
        }

        if (!entries.some((entry) => entry.isIntersecting)) {
          setState('prepared');

          return;
        }

        observing = false;
        observer.disconnect();
        const animate =
          !reducedMotion && preference?.matches === false && !heading.matches(':target, :focus-within');
        setState(animate ? 'entering' : 'revealed');
      },
      { rootMargin: '0px 0px 28px' },
    );
    observer.observe(heading);

    return () => {
      observing = false;
      observer.disconnect();
    };
  }, [entering, reducedMotion, revealed]);

  return (
    <h2
      {...headingProps}
      ref={headingRef}
      className={clsx('home__text-reveal', className)}
      data-text-variant={variant}
      data-text-state={revealed ? 'revealed' : state}
      data-text-animate={entering && !reducedMotion ? '' : undefined}
    >
      {variant === 'scan' ? <span className="home__text-line">{children}</span> : children}
    </h2>
  );
}
