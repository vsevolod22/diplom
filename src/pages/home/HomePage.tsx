import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Box,
  Fingerprint,
  Layers3,
  ScanLine,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import * as Tabs from '@radix-ui/react-tabs';
import { motion, useScroll, useTransform } from 'motion/react';
import { useRef, useSyncExternalStore, type ReactNode, type RefObject } from 'react';
import { Link } from 'react-router-dom';
import { HomeReveal } from './HomeReveal';
import { HomeTicker } from './HomeTicker';
import './HomePage.css';

const reducedMotionQuery = '(prefers-reduced-motion: reduce)';

function subscribeReducedMotion(onChange: () => void) {
  const query = window.matchMedia?.(reducedMotionQuery);
  if (!query) return () => {};
  if (query.addEventListener) {
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }
  query.addListener(onChange);
  return () => query.removeListener(onChange);
}

function readReducedMotion() {
  return window.matchMedia?.(reducedMotionQuery).matches ?? true;
}

function ScrollBeam() {
  const { scrollY } = useScroll();
  const y = useTransform(scrollY, [0, 285], [0, 490]);
  const opacity = useTransform(scrollY, [0, 235, 360], [1, 1, 0]);
  return <motion.div className="home__hero-beam" style={{ y, opacity }} />;
}

function ScrollPreview({ target, children }: { target: RefObject<HTMLDivElement | null>; children: ReactNode }) {
  const { scrollYProgress } = useScroll({ target, offset: ['start 0.9', 'center 0.3'] });
  const transform = useTransform(scrollYProgress, [0, 1], [
    'translateY(52px) rotate(1deg)',
    'translateY(-48px) rotate(-2.5deg)',
  ]);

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

function HeroVisual({ children, reducedMotion }: { children: ReactNode; reducedMotion: boolean }) {
  const target = useRef<HTMLDivElement>(null);
  return (
    <div className="home__visual" ref={target}>
      <div className="home__visual-halo" aria-hidden="true" />
      <div className="home__orbit home__orbit--outer" aria-hidden="true" />
      <div className="home__orbit home__orbit--inner" aria-hidden="true" />
      {reducedMotion ? <div className="home__visual-shift">{children}</div> : (
        <ScrollPreview target={target}>{children}</ScrollPreview>
      )}
    </div>
  );
}

const exploreTabs = [
  {
    value: 'image',
    label: 'Образ',
    number: '01',
    title: 'Выберите образ и версию.',
    description:
      'Выберите публичный образ Docker Hub и его версию. Доступность цели проверим перед запуском.',
    illustration: ['BASE', 'RUNTIME', 'APP'],
    caption: 'Схема слоёв · вымышленный пример',
  },
  {
    value: 'secrets',
    label: 'Секреты',
    number: '02',
    title: 'Секретам не место в образе.',
    description:
      'Найдите возможные ключи и пароли в файлах образа. Подтвердите совпадение; настоящий секрет нужно отозвать и удалить из сборки.',
    illustration: ['CONFIG', 'TOKEN?', 'REVIEW'],
    caption: 'Схема проверки · не результат анализа',
  },
  {
    value: 'coverage',
    label: 'Покрытие',
    number: '03',
    title: 'Знай границы видимости.',
    description:
      'Отчёт показывает находки и непроверенные области отдельно. Отсутствие находок не гарантирует безопасность, а список пакетов не заменяет проверку уязвимостей.',
    illustration: ['LAYERS', 'PACKAGES', 'GAPS'],
    caption: 'Схема покрытия · не результат проверки',
  },
] as const;

const reportGuide = [
  {
    number: '01',
    title: 'Границы проверки',
    description:
      'В разделе покрытия видно, что удалось проверить, а что пропустили или не смогли проверить. «Не проверено» не означает «находок нет».',
  },
  {
    number: '02',
    title: 'Образ и версии',
    description:
      'В деталях цели — дайджест образа и платформа. В карточке уязвимости — установленная версия пакета и версия с исправлением, если её указал источник.',
  },
  {
    number: '03',
    title: 'Источники находки',
    description:
      'В подробностях уязвимости можно сверить описание и оценки с данными источников, если они доступны. Отчёт отмечает известные расхождения.',
  },
];

export function HomePage() {
  const reducedMotion = useSyncExternalStore(subscribeReducedMotion, readReducedMotion, () => true);

  return (
    <main className="home" id="home-top" tabIndex={-1}>
      <div className="home__noise" aria-hidden="true" />
      <div className="home__orb home__orb--one" aria-hidden="true" />
      <div className="home__orb home__orb--two" aria-hidden="true" />

      <div className="home__container">
        <header className="home__header">
          <Link to="/" className="home__brand" aria-label="OCI / VISION — на главную">
            <span className="home__brand-mark" aria-hidden="true">
              <ScanLine size={23} strokeWidth={2.5} />
            </span>
            <span>
              OCI<span className="home__brand-slash">/</span>VISION
            </span>
          </Link>
          <nav className="home__nav" aria-label="Основная навигация">
            <a href="#approach" className="home__nav-about">
              Что проверяем
            </a>
            <Link to="/scans">
              Мои проверки <ArrowUpRight size={16} aria-hidden="true" />
            </Link>
            <Link to="/account">Аккаунт</Link>
          </nav>
        </header>

        <section className="home__hero" aria-labelledby="home-title">
          {reducedMotion ? null : (
            <div className="home__hero-scan" aria-hidden="true"><ScrollBeam /></div>
          )}
          <div className="home__hero-copy">
            <div className="home__eyebrow">
              <span className="home__eyebrow-icon" aria-hidden="true">
                <Sparkles size={15} />
              </span>
              Проверка контейнерных образов
            </div>

            <h1 id="home-title" className="home__title">
              <span className="home__title-line">ОБРАЗ</span>
              <span className="home__title-line home__title-second">
                <span className="home__title-outline">НЕ</span>{' '}
                <span className="home__title-acid">ЗНАЧИТ</span>
              </span>
              <span className="home__title-line">БЕЗОПАСНО.</span>
            </h1>

            <div className="home__hero-bottom">
              <p className="home__lead">
                Узнайте, что скрывает образ Docker Hub: уязвимости, возможные секреты и состав пакетов.
                Находки и следующие шаги — в одном отчёте.
              </p>
              <div className="home__actions">
                <Link className="home__button home__button--primary" to="/scans/new">
                  Проверить образ <ArrowUpRight size={19} aria-hidden="true" />
                </Link>
                <Link className="home__button home__button--outline" to="/demo/scans/partial-demo">
                  Пример отчёта <ArrowRight size={19} aria-hidden="true" />
                </Link>
              </div>
              <p className="home__hero-disclaimer">
                Запуск — после <Link to="/login">входа</Link>, при наличии доступа. Пример с вымышленными
                данными доступен без входа.
              </p>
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
                <span>IMAGE / EXPLORER</span>
                <span className="home__preview-cross" aria-hidden="true">
                  ✳
                </span>
              </div>
              <div className="home__preview-body">
                <div className="home__preview-label">
                  <span className="home__label-spark" aria-hidden="true">
                    ✳
                  </span>{' '}
                  СХЕМА ИССЛЕДОВАНИЯ
                </div>
                <div className="home__preview-heading">
                  Что внутри
                  <br />
                  <em>образа?</em>
                </div>
                <p className="home__preview-note">Иллюстрация, не результат проверки</p>
                <ol
                  className="home__preview-stack"
                  aria-label="Этапы исследования: образ, слои, пакеты, находки"
                >
                  <li className="home__stack-row">
                    <span className="home__stack-number">01</span>
                    <Box size={19} aria-hidden="true" />
                    <span>Образ</span>
                    <span className="home__stack-end" aria-hidden="true">
                      ↗
                    </span>
                  </li>
                  <li className="home__stack-row">
                    <span className="home__stack-number">02</span>
                    <Layers3 size={19} aria-hidden="true" />
                    <span>Слои</span>
                    <span className="home__stack-end" aria-hidden="true">
                      ↗
                    </span>
                  </li>
                  <li className="home__stack-row">
                    <span className="home__stack-number">03</span>
                    <Fingerprint size={19} aria-hidden="true" />
                    <span>Пакеты</span>
                    <span className="home__stack-end" aria-hidden="true">
                      ↗
                    </span>
                  </li>
                  <li className="home__stack-row home__stack-row--accent">
                    <span className="home__stack-number">04</span>
                    <ShieldAlert size={19} aria-hidden="true" />
                    <span>Находки</span>
                    <span className="home__stack-end" aria-hidden="true">
                      ↗
                    </span>
                  </li>
                </ol>
              </div>
              <div className="home__preview-footer">
                <span>DOCKER HUB</span>
                <span>LINUX / AMD64</span>
              </div>
            </div>
          </HeroVisual>
          <a className="home__scroll" href="#approach">
            Что проверяем <ArrowDownRight size={17} aria-hidden="true" />
          </a>
        </section>
      </div>

      <HomeTicker reducedMotion={reducedMotion} />

      <section className="home__section home__container" id="approach" aria-labelledby="approach-title">
        <div className="home__section-heading">
          <div>
            <p className="home__section-kicker">/ 01 — ПОДХОД</p>
            <h2 id="approach-title">
              НЕ ДОВЕРЯЙ
              <br />
              <span>ОБЁРТКЕ.</span>
            </h2>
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
          <article className="home__feature home__feature--dark">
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
          </article>
        </div>
        <div className="home__onboarding">
          <details>
            <summary>Поддерживаемые образы</summary>
            <p>Публичные образы Docker Hub для Linux amd64. Приватные образы и запущенные контейнеры не проверяются.</p>
            <p>ИИ-разбор необязателен. Данные отправляются внешней модели только с вашего согласия.</p>
          </details>
        </div>
      </section>

      <section className="home__explore home__container" aria-labelledby="explore-title">
        <div className="home__explore-intro">
          <p className="home__section-kicker">/ 02 — ИССЛЕДУЙ ГЛУБЖЕ</p>
          <h2 id="explore-title">ПОД ПОВЕРХНОСТЬЮ.</h2>
        </div>
        <Tabs.Root className="home__explore-tabs" defaultValue="image" activationMode="automatic">
          <Tabs.List className="home__explore-list" aria-label="Ракурсы исследования образа">
            {exploreTabs.map((tab) => (
              <Tabs.Trigger className="home__explore-trigger" key={tab.value} value={tab.value}>
                <span aria-hidden="true">{tab.number} / </span>
                {tab.label}
              </Tabs.Trigger>
            ))}
          </Tabs.List>
          {exploreTabs.map((tab) => (
            <Tabs.Content className="home__explore-panel" key={tab.value} value={tab.value}>
              <div className="home__explore-copy">
                <h3>{tab.title}</h3>
                <p>{tab.description}</p>
              </div>
              <div className={`home__explore-art home__explore-art--${tab.value}`}>
                <div className="home__explore-art-top" aria-hidden="true">
                  <span>OCI / VISION</span>
                  <span>✳ {tab.number}</span>
                </div>
                <motion.div
                  className="home__explore-diagram"
                  aria-hidden="true"
                  initial={reducedMotion ? false : { opacity: 0, y: 18, rotate: -3 }}
                  animate={{ opacity: 1, y: 0, rotate: 0 }}
                  transition={{ duration: 0.45, ease: 'easeOut' }}
                >
                  {tab.illustration.map((item, index) => (
                    <span className="home__explore-tile" key={item}>
                      <small>0{index + 1}</small>
                      {item}
                    </span>
                  ))}
                </motion.div>
                <p className="home__explore-caption">{tab.caption}</p>
              </div>
            </Tabs.Content>
          ))}
        </Tabs.Root>
      </section>

      <section className="home__report-guide home__container" aria-labelledby="report-guide-title">
        <div className="home__report-intro">
          <p className="home__section-kicker">/ 03 — ОТЧЁТ</p>
          <h2 id="report-guide-title">
            КАК ЧИТАТЬ <span>ОТЧЁТ.</span>
          </h2>
          <p className="home__report-note">В демо — частичный результат на вымышленных данных.</p>
          <Link className="home__report-link" to="/demo/scans/partial-demo">
            Открыть демо-отчёт <ArrowUpRight size={16} aria-hidden="true" />
          </Link>
        </div>
        <ol className="home__report-list" role="list">
          {reportGuide.map(({ number, title, description }) => (
            <li className="home__report-row" key={title}>
              <span className="home__report-number" aria-hidden="true">
                {number} /
              </span>
              <div>
                <h3>{title}</h3>
                <p>{description}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section className="home__outro" aria-labelledby="outro-title">
        <div className="home__container home__outro-inner">
          <div className="home__outro-sun" aria-hidden="true">
            ✳
          </div>
          <p className="home__section-kicker">/ 04 — НАЧНИ ИССЛЕДОВАНИЕ</p>
          <h2 id="outro-title">
            СМОТРИ
            <br />
            <em>ГЛУБЖЕ.</em>
          </h2>
          <p className="home__outro-copy">
            Начните с образа. Или посмотрите пример отчёта — без регистрации.
          </p>
          <div className="home__actions home__actions--outro">
            <Link className="home__button home__button--primary" to="/scans/new">
              Проверить образ <ArrowUpRight size={19} aria-hidden="true" />
            </Link>
            <Link className="home__button home__button--outline" to="/demo/scans/partial-demo">
              Пример отчёта <ArrowRight size={19} aria-hidden="true" />
            </Link>
          </div>
          <div className="home__back-top">
            <a href="#home-top">Наверх ↑</a>
          </div>
        </div>
      </section>
    </main>
  );
}
