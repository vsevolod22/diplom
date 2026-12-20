import { motion, useScroll, useTransform } from 'motion/react';
import { useRef, type ReactNode, type RefObject } from 'react';

export function ScrollBeam() {
  const { scrollY } = useScroll();
  const y = useTransform(scrollY, [0, 285], [0, 490]);
  const opacity = useTransform(scrollY, [0, 235, 360], [1, 1, 0]);

  return <motion.div className="home__hero-beam" style={{ y, opacity }} />;
}

function ScrollPreview({
  target,
  children,
}: {
  target: RefObject<HTMLDivElement | null>;
  children: ReactNode;
}) {
  const { scrollYProgress } = useScroll({ target, offset: ['start 0.9', 'center 0.3'] });
  const transform = useTransform(
    scrollYProgress,
    [0, 1],
    ['translateY(52px) rotate(1deg)', 'translateY(-48px) rotate(-2.5deg)'],
  );

  return (
    <motion.div className="home__visual-shift" style={{ transform }}>
      <motion.div
        className="home__visual-intro"
        initial={{ opacity: 0.65, transform: 'translateY(32px) scale(0.95)' }}
        animate={{ opacity: 1, transform: 'translateY(0px) scale(1)' }}
        transition={{ duration: 0.56, ease: [0.23, 1, 0.32, 1] }}
      >
        {children}
      </motion.div>
    </motion.div>
  );
}

export function HeroVisual({ children, reducedMotion }: { children: ReactNode; reducedMotion: boolean }) {
  const target = useRef<HTMLDivElement>(null);

  return (
    <div className="home__visual" ref={target}>
      <div className="home__visual-halo" aria-hidden="true" />
      <div className="home__orbit home__orbit--outer" aria-hidden="true" />
      <div className="home__orbit home__orbit--inner" aria-hidden="true" />
      {reducedMotion ? (
        <div className="home__visual-shift">{children}</div>
      ) : (
        <ScrollPreview target={target}>{children}</ScrollPreview>
      )}
    </div>
  );
}
