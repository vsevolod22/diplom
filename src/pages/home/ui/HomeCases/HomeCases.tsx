import { HomeExplorer } from '../HomeExplorer/HomeExplorer';
import { HomeTextReveal } from '../HomeTextReveal/HomeTextReveal';
import type { HomeMotionProps } from '../../homeMotion';

export function HomeCases({ reducedMotion }: HomeMotionProps) {
  return (
    <section className="home__explore home__container" aria-labelledby="explore-title">
      <div className="home__explore-intro">
        <p className="home__section-kicker">/ 02 — РАЗДЕЛЫ ОТЧЁТА</p>
        <HomeTextReveal id="explore-title" variant="scan" reducedMotion={reducedMotion}>
          РАЗБОР ОБРАЗА
        </HomeTextReveal>
      </div>
      <HomeExplorer reducedMotion={reducedMotion} />
    </section>
  );
}
