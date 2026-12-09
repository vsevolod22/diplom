import { HomeExplorer } from '../HomeExplorer/HomeExplorer';
import { HomeTextReveal } from '../HomeTextReveal/HomeTextReveal';
import type { HomeMotionProps } from '../../homeMotion';

export function HomeCases({ reducedMotion }: HomeMotionProps) {
  return (
    <section className="home__explore home__container" aria-labelledby="explore-title">
      <div className="home__explore-intro">
        <p className="home__section-kicker">/ 02 — ИССЛЕДУЙ ГЛУБЖЕ</p>
        <HomeTextReveal id="explore-title" variant="scan" reducedMotion={reducedMotion}>
          ПОД ПОВЕРХНОСТЬЮ.
        </HomeTextReveal>
      </div>
      <HomeExplorer reducedMotion={reducedMotion} />
    </section>
  );
}
