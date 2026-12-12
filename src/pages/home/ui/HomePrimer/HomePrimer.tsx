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
          <p className="home__section-kicker">/ 01 — ЧТО ПРОВЕРЯЕМ</p>
          <HomeTextReveal id="approach-title" variant="shutter" reducedMotion={reducedMotion}>
            <span className="home__text-line">ЧТО ИЩЕМ</span>
            <br />
            <span className="home__text-line">В ОБРАЗЕ</span>
          </HomeTextReveal>
        </div>
        <p>Выберите, что проверить. Можно также узнать, от имени какого пользователя запустится контейнер по умолчанию.</p>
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
              Уязвимости
              <br />
              и исправления.
            </h3>
            <p>
              Сверяем версии пакетов с базой уязвимостей. Если известна версия с исправлением, укажем её рядом с находкой.
            </p>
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
              Пакеты
              <br />
              и версии.
            </h3>
            <p>
              Собираем список установленных пакетов. По нему можно проверить, попала ли нужная версия в сборку.
            </p>
          </div>
        </article>
        <HomeMagicCard className="home__feature home__feature--dark" reducedMotion={reducedMotion}>
          <div className="home__feature-top">
            <span>03 / СЕКРЕТЫ</span>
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
              Возможные
              <br />
              ключи и пароли.
            </h3>
            <p>
              Ищем строки, похожие на ключи и пароли. В отчёте показываем совпадения, а сами значения скрываем.
            </p>
          </div>
        </HomeMagicCard>
      </div>
    </section>
  );
}
