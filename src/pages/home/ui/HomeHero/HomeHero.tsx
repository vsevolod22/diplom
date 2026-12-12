import { ArrowDownRight, Box, Fingerprint, Layers3, ShieldAlert, Sparkles } from 'lucide-react';
import { motion, useScroll, useTransform } from 'motion/react';
import { useRef, type RefObject } from 'react';
import { HomeActionLinks } from '../HomeActionLinks/HomeActionLinks';
import { HeroVisual, ScrollBeam } from '../HomeHeroVisual/HomeHeroVisual';
import type { HomeMotionProps } from '../../homeMotion';

function PreviewSweep({ target }: { target: RefObject<HTMLDivElement | null> }) {
  const { scrollYProgress } = useScroll({ target, offset: ['start 0.86', 'end 0.58'] });
  const transform = useTransform(scrollYProgress, [0, 1], ['translateY(0%)', 'translateY(75%)']);

  return <motion.div className="home__stack-sweep" style={{ transform }} aria-hidden="true" />;
}

export function HomeHero({ reducedMotion }: HomeMotionProps) {
  const previewStackRef = useRef<HTMLDivElement>(null);
  const githubEnabled = import.meta.env.VITE_GITHUB_SCAN_ENABLED === 'true';

  return (
    <section className="home__hero" aria-labelledby="home-title">
      {reducedMotion ? null : (
        <div className="home__hero-scan" aria-hidden="true"><ScrollBeam /></div>
      )}
      <div className="home__hero-copy">
        <div className="home__eyebrow">
          <span className="home__eyebrow-icon" aria-hidden="true">
            <Sparkles size={15} />
          </span>
          {githubEnabled
            ? 'Проверка образов и кода'
            : 'Публичные образы Docker Hub · Linux amd64'}
        </div>

        <h1 id="home-title" className="home__title">
          <span className="home__title-line">ПРОВЕРЬТЕ</span>
          <span className="home__title-line home__title-second">
            <span className="home__title-outline">СВОЙ</span>{' '}
            <span className="home__title-acid">ОБРАЗ</span>
          </span>
          <span className="home__title-line">ДО ЗАПУСКА.</span>
        </h1>

        <div className="home__hero-bottom">
          <p className="home__lead">
            {githubEnabled
              ? 'Укажите публичный образ Docker Hub, репозиторий GitHub или конкретный коммит. В отчёте увидите, какие пакеты уязвимы и где могут быть ключи или пароли.'
              : 'Укажите образ с тегом или дайджестом. В отчёте увидите уязвимые пакеты, возможные секреты и пропущенные проверки.'}
          </p>
          <HomeActionLinks placement="hero" />
        </div>
      </div>

      <HeroVisual reducedMotion={reducedMotion}>
        <div className="home__preview">
          <div className="home__preview-top">
            <div className="home__preview-dots" aria-hidden="true">
              <i />
              <i />
              <i />
            </div>
            <span>DOCKER HUB</span>
            <span className="home__preview-cross" aria-hidden="true">
              ✳
            </span>
          </div>
          <div className="home__preview-body">
            <div className="home__preview-label">
              <span className="home__label-spark" aria-hidden="true">
                ✳
              </span>{' '}
              ПРИМЕР ОТЧЁТА
            </div>
            <div className="home__preview-heading">
              alpine:<em>latest</em>
            </div>
            <div className="home__stack-frame" ref={previewStackRef}>
              <ol
                className="home__preview-stack"
                aria-label="Демонстрационный отчёт alpine:latest"
              >
                <li className="home__stack-row">
                  <span className="home__stack-number">01</span>
                  <Box size={19} aria-hidden="true" />
                  <span>Образ</span>
                  <span className="home__stack-end">По тегу</span>
                </li>
                <li className="home__stack-row">
                  <span className="home__stack-number">02</span>
                  <Layers3 size={19} aria-hidden="true" />
                  <span>Пакеты</span>
                  <span className="home__stack-end">Сбой</span>
                </li>
                <li className="home__stack-row">
                  <span className="home__stack-number">03</span>
                  <Fingerprint size={19} aria-hidden="true" />
                  <span>Уязвимости</span>
                  <span className="home__stack-end">Сбой</span>
                </li>
                <li className="home__stack-row home__stack-row--accent">
                  <span className="home__stack-number">04</span>
                  <ShieldAlert size={19} aria-hidden="true" />
                  <span>Секреты</span>
                  <span className="home__stack-end">1 совпадение</span>
                </li>
              </ol>
              {!reducedMotion && <PreviewSweep target={previewStackRef} />}
            </div>
          </div>
          <div className="home__preview-footer">
            <span>ЧАСТИЧНЫЙ РЕЗУЛЬТАТ</span>
            <span>ДЕМО</span>
          </div>
        </div>
      </HeroVisual>
      <a className="home__scroll" href="#approach">
        Что проверяем <ArrowDownRight size={17} aria-hidden="true" />
      </a>
    </section>
  );
}
