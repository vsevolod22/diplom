// Adapted from Magic UI Marquee (MIT). Full notice: public/notices/magic-ui-marquee-LICENSE.txt.
// See THIRD_PARTY_NOTICES.md for provenance.
import { type ComponentPropsWithoutRef, type ReactNode } from 'react';
import { clsx } from 'clsx';

interface MarqueeProps extends ComponentPropsWithoutRef<'div'> {
  children: ReactNode;
  repeat?: number;
  playPass?: boolean;
}

export function Marquee({ className, children, repeat = 4, playPass = false, ...props }: MarqueeProps) {
  return (
    <div {...props} className={clsx('home__marquee', className)} data-marquee-pass={playPass || undefined}>
      {Array(repeat)
        .fill(0)
        .map((_, i) => (
          <div key={i} className="home__marquee-item">
            {children}
          </div>
        ))}
    </div>
  );
}
