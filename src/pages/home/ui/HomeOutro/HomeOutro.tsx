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
        <p className="home__section-kicker">
          / {import.meta.env.VITE_GITHUB_SCAN_ENABLED === 'true' ? '05' : '04'} — ПРОВЕРКА
        </p>
        <HomeTextReveal id="outro-title" variant="aperture" reducedMotion={reducedMotion}>
          НАЧНИТЕ
          <br />
          <em className="home__text-line">ПРОВЕРКУ.</em>
        </HomeTextReveal>
        <p className="home__outro-lead">
          Войдите, чтобы запустить проверку и сохранить отчёт. Демо доступно без регистрации.
        </p>
        <HomeActionLinks placement="outro" />
        <div className="home__back-top">
          <a href="#home-top">Наверх ↑</a>
        </div>
      </div>
    </section>
  );
}
