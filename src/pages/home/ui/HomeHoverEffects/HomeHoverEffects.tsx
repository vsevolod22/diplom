// Adapted from Magic UI Magic Card and Border Beam (MIT).
// Pinned sources and the full license are listed in THIRD_PARTY_NOTICES.md.
import { clsx } from 'clsx';
import { motion, useMotionTemplate, useMotionValue } from 'motion/react';
import type { PointerEvent, ReactNode } from 'react';
import './HomeHoverEffects.css';

type HomeMagicCardProps = {
  children: ReactNode;
  className: string;
  reducedMotion: boolean;
};

export function HomeMagicCard({ children, className, reducedMotion }: HomeMagicCardProps) {
  const mouseX = useMotionValue(-170);
  const mouseY = useMotionValue(-170);
  const background = useMotionTemplate`radial-gradient(170px circle at ${mouseX}px ${mouseY}px, #a58aff50, #a58aff19 56%, transparent 100%)`;

  function moveLight(event: PointerEvent<HTMLElement>) {
    if (event.pointerType !== 'mouse') {
      return;
    }

    const { left, top } = event.currentTarget.getBoundingClientRect();
    mouseX.set(event.clientX - left);
    mouseY.set(event.clientY - top);
  }

  return (
    <article
      className={clsx('home__magic-card', className)}
      onPointerEnter={reducedMotion ? undefined : moveLight}
      onPointerMove={reducedMotion ? undefined : moveLight}
    >
      {!reducedMotion && (
        <motion.div className="home__magic-card-light" style={{ background }} aria-hidden="true" />
      )}
      {children}
    </article>
  );
}

export function HomeLensBeam() {
  return (
    <div className="home__lens-beam" aria-hidden="true">
      <div className="home__lens-beam-segment" />
    </div>
  );
}
