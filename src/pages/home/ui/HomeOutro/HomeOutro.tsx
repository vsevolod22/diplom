import { useRef } from 'react';
import { HomeActionLinks } from '../HomeActionLinks/HomeActionLinks';
import { HomeOutroLens } from '../HomeFinalMotion/HomeFinalMotion';
import { HomeTextReveal } from '../HomeTextReveal/HomeTextReveal';
import type { HomeMotionProps } from '../../homeMotion';

export function HomeOutro({ reducedMotion }: HomeMotionProps) {
  const outroRef = useRef<HTMLElement>(null);

  return (
    <section className="home__outro" aria-labelledby="outro-title" ref={outroRef}>
      <div className="home__container home__outro-inner">
        <HomeOutroLens target={outroRef} reducedMotion={reducedMotion} />
        <p className="home__section-kicker">/ 04 — НАЧНИ ИССЛЕДОВАНИЕ</p>
        <HomeTextReveal id="outro-title" variant="aperture" reducedMotion={reducedMotion}>
          СМОТРИ
          <br />
          <em className="home__text-line">ГЛУБЖЕ.</em>
        </HomeTextReveal>
        <p className="home__outro-copy">
          Начните с образа. Или посмотрите пример отчёта — без регистрации.
        </p>
        <HomeActionLinks placement="outro" />
        <div className="home__back-top">
          <a href="#home-top">Наверх ↑</a>
        </div>
      </div>
    </section>
  );
}
