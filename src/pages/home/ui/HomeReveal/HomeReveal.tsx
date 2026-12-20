// Adapted from Magic UI Blur Fade, Copyright (c) Magic UI (MIT).
// https://github.com/magicuidesign/magicui/blob/a1ed938c4cf12986c0a10b6e16b894e9a95c4dd8/apps/www/registry/magicui/blur-fade.tsx
// License text: public/notices/magic-ui-marquee-LICENSE.txt
import { motion, useInView, type Variants } from 'motion/react';
import { useRef, type ReactNode } from 'react';

export type HomeRevealProps = {
  children: ReactNode;
  className?: string;
  reducedMotion: boolean;
  inView?: boolean;
};

const revealVariants: Variants = {
  hidden: { y: 6, opacity: 0, filter: 'blur(3px)' },
  visible: { y: 0, opacity: 1, filter: 'none' },
};

function AnimatedArtwork({ children, className, inView }: Omit<HomeRevealProps, 'reducedMotion'>) {
  const artRef = useRef<HTMLDivElement>(null);
  const visible = useInView(artRef, { once: true, amount: 0.36 });
  const revealed = !inView || visible;

  return (
    <motion.div
      ref={artRef}
      className={className}
      aria-hidden="true"
      data-art-revealed={revealed || undefined}
      initial="hidden"
      animate={revealed ? 'visible' : 'hidden'}
      variants={revealVariants}
      transition={{ duration: 0.32, ease: [0.23, 1, 0.32, 1] }}
    >
      {children}
    </motion.div>
  );
}

/** Decorative artwork only. Keep meaningful text and interactive controls outside this wrapper. */
export function HomeReveal({ children, className, reducedMotion, inView = false }: HomeRevealProps) {
  if (reducedMotion || (inView && typeof IntersectionObserver === 'undefined')) {
    return (
      <div className={className} aria-hidden="true">
        {children}
      </div>
    );
  }

  return (
    <AnimatedArtwork className={className} inView={inView}>
      {children}
    </AnimatedArtwork>
  );
}
