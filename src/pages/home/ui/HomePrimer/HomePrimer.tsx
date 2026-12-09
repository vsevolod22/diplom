import { Fingerprint, Layers3, ShieldAlert } from 'lucide-react';
import { HomeMagicCard } from '../HomeHoverEffects/HomeHoverEffects';
import { HomeReveal } from '../HomeReveal/HomeReveal';
import { HomeTextReveal } from '../HomeTextReveal/HomeTextReveal';
import type { HomeMotionProps } from '../../homeMotion';

export function HomePrimer({ reducedMotion }: HomeMotionProps) {
  return (
    <section className="home__section home__container" id="approach" aria-labelledby="approach-title">
      <div className="home__section-heading">
        <div>
          <p className="home__section-kicker">/ 01 — ПОДХОД</p>
          <HomeTextReveal id="approach-title" variant="shutter" reducedMotion={reducedMotion}>
            <span className="home__text-line">НЕ ДОВЕРЯЙ</span>
            <br />
            <span className="home__text-line">ОБЁРТКЕ.</span>
          </HomeTextReveal>
        </div>
        <p>Важно не название образа, а то, что внутри.</p>
      </div>
      <div className="home__features">
        <article className="home__feature home__feature--lime">
          <div className="home__feature-top">
            <span>01 / УЯЗВИМОСТИ</span>
            <Layers3 size={25} aria-hidden="true" />
          </div>
          <HomeReveal className="home__feature-art home__feature-art--layers" reducedMotion={reducedMotion} inView>
            <span />
            <span />
            <span />
          </HomeReveal>
          <div>
            <h3>
              Что требует
              <br />
              обновления.
            </h3>
            <p>Известные проблемы пакетов и версии исправлений — когда они есть в источнике.</p>
          </div>
        </article>
        <article className="home__feature home__feature--violet">
          <div className="home__feature-top">
            <span>02 / СОСТАВ</span>
            <Fingerprint size={25} aria-hidden="true" />
          </div>
          <HomeReveal className="home__feature-art home__feature-art--rings" reducedMotion={reducedMotion} inView>
            <span />
            <span />
            <span />
            <i>✳</i>
            <b className="home__ring-sweep" />
          </HomeReveal>
          <div>
            <h3>
              Состав имеет
              <br />
              значение.
            </h3>
            <p>Пакеты и версии внутри сборки. Основа для осознанного обновления.</p>
          </div>
        </article>
        <HomeMagicCard className="home__feature home__feature--dark" reducedMotion={reducedMotion}>
          <div className="home__feature-top">
            <span>03 / КОНТЕКСТ</span>
            <ShieldAlert size={25} aria-hidden="true" />
          </div>
          <HomeReveal className="home__feature-art home__feature-art--signal" reducedMotion={reducedMotion} inView>
            <span>!</span>
            <i />
            <i />
            <i />
          </HomeReveal>
          <div>
            <h3>
              Риск, а не
              <br />
              догадка.
            </h3>
            <p>Возможный секрет нужно подтвердить. Пробелы проверки — не признак безопасности.</p>
          </div>
        </HomeMagicCard>
      </div>
    </section>
  );
}
