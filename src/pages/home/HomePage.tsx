import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Box,
  Fingerprint,
  Layers3,
  Plus,
  ScanLine,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import * as Accordion from '@radix-ui/react-accordion';
import * as Tabs from '@radix-ui/react-tabs';
import { motion, useScroll, useTransform } from 'motion/react';
import { useCallback, useRef, useState, useSyncExternalStore, type ReactNode, type RefObject } from 'react';
import { Link } from 'react-router-dom';
import { HomeOutroLens, HomeReportTrace } from './HomeFinalMotion';
import { HomeMagicCard } from './HomeHoverEffects';
import { HomeLayerModel } from './HomeLayerModel';
import { HomeNextSteps } from './HomeNextSteps';
import { HomeReveal } from './HomeReveal';
import { HomeScrollChapters } from './HomeScrollChapters';
import { HomeTagSwipe } from './HomeTagSwipe';
import { HomeTextReveal } from './HomeTextReveal';
import { HomeTicker } from './HomeTicker';
import './HomePage.css';
import './HomeScanMotion.css';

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

function PreviewSweep({ target }: { target: RefObject<HTMLDivElement | null> }) {
  const { scrollYProgress } = useScroll({ target, offset: ['start 0.86', 'end 0.58'] });
  const transform = useTransform(scrollYProgress, [0, 1], ['translateY(0%)', 'translateY(75%)']);

  return <motion.div className="home__stack-sweep" style={{ transform }} aria-hidden="true" />;
}

const exploreTabs = [
  {
    value: 'image',
    label: 'Образ',
    number: '01',
    title: 'Тег на входе. Дайджест в отчёте.',
    description: (
      <>Вы выбираете тег Docker Hub, например <code>alpine:3.21</code>. В отчёте остаются дайджест и платформа той сборки, которую проверили.</>
    ),
    caption: 'Слои образа · схема',
  },
  {
    value: 'secrets',
    label: 'Секреты',
    number: '02',
    title: 'Совпадение — не утечка.',
    description: (
      <>В демо <code>alpine:latest</code> поиск секретов дал одно совпадение. Значение скрыто; отчёт не утверждает, что ключ действующий.</>
    ),
    caption: 'Совпадение · схема',
  },
  {
    value: 'coverage',
    label: 'Покрытие',
    number: '03',
    title: 'Сбой — не «чисто».',
    description: 'В том же демо поиск секретов выполнен. Проверки уязвимостей и состава пакетов не дали результата — поэтому отчёт частичный.',
    caption: 'Покрытие · схема',
  },
] as const;

function HomeExplorer({ reducedMotion }: { reducedMotion: boolean }) {
  const [scene, setScene] = useState({ chapter: 0, direction: 'forward' });
  const current = exploreTabs[scene.chapter] ?? exploreTabs[0];
  const selectChapter = useCallback((chapter: number) => {
    setScene((previous) => previous.chapter === chapter ? previous : {
      chapter,
      direction: chapter > previous.chapter ? 'forward' : 'backward',
    });
  }, []);

  return (
    <HomeScrollChapters chapters={exploreTabs.length} reducedMotion={reducedMotion} onChapter={selectChapter}>
      <Tabs.Root
        className="home__explore-tabs"
        data-chapter-direction={scene.direction}
        value={current.value}
        onValueChange={(value) => {
          const next = exploreTabs.findIndex((tab) => tab.value === value);
          if (next !== -1) selectChapter(next);
        }}
        activationMode="automatic"
      >
        <Tabs.List
          className="home__explore-list"
          aria-label="Ракурсы исследования образа"
          data-chapter={scene.chapter}
        >
          {exploreTabs.map((tab) => (
            <Tabs.Trigger className="home__explore-trigger" key={tab.value} value={tab.value}>
              <span aria-hidden="true">{tab.number} / </span>
              {tab.label}
            </Tabs.Trigger>
          ))}
        </Tabs.List>
        <div className="home__explore-stage">
          <div className="home__explore-panels">
            {exploreTabs.map((tab) => (
              <Tabs.Content
                className="home__explore-panel"
                key={tab.value}
                value={tab.value}
                forceMount
                inert={tab.value !== current.value}
                aria-hidden={tab.value !== current.value || undefined}
                aria-describedby="home-explore-caption"
              >
                <div className="home__explore-copy">
                  <h3>{tab.title}</h3>
                  <p>{tab.description}</p>
                </div>
              </Tabs.Content>
            ))}
          </div>
          <div className="home__explore-art">
            <div className="home__explore-art-top" aria-hidden="true">
              <span>OCI / РАЗРЕЗ ОБРАЗА</span>
              <span>✳ {current.number}</span>
            </div>
            <HomeLayerModel mode={current.value} reducedMotion={reducedMotion} />
            <p className="home__explore-caption" id="home-explore-caption">{current.caption}</p>
          </div>
        </div>
      </Tabs.Root>
    </HomeScrollChapters>
  );
}

const demoReport = '/demo/scans/partial-demo';

const reportGuide = [
  {
    number: '01',
    title: 'Что нашли',
    result: '1 возможный секрет',
    description: 'Поиск отметил одно совпадение. Значение скрыто: по отчёту нельзя сказать, работает ли этот ключ или пароль.',
    anchor: '#scan-report-secrets',
    link: 'К находке',
  },
  {
    number: '02',
    title: 'Что не удалось проверить',
    result: '2 проверки без результата',
    description: 'Сканер уязвимостей недоступен, а список пакетов не удалось собрать. «Не проверено» не означает «находок нет».',
    anchor: '#report-coverage-heading',
    link: 'К покрытию проверки',
  },
  {
    number: '03',
    title: 'Какую сборку проверяли',
    result: 'Только тег',
    description: 'В этом примере есть тег, но нет подтверждённых дайджеста и платформы. По одному тегу нельзя точно восстановить сборку.',
  },
];

function HomeReportGuide({ reducedMotion }: { reducedMotion: boolean }) {
  const reportListRef = useRef<HTMLOListElement>(null);

  return (
    <section className="home__report-guide home__container" aria-labelledby="report-guide-title">
      <div className="home__report-intro">
        <p className="home__section-kicker">/ 03 — ОТЧЁТ</p>
        <h2 id="report-guide-title">
          КАК ЧИТАТЬ <span>ОТЧЁТ.</span>
        </h2>
        <p className="home__report-note">
          <code translate="no">alpine:latest</code> — частичный результат на вымышленных данных.
        </p>
        <Link className="home__report-link" to={demoReport}>
          Открыть демо-отчёт <ArrowUpRight size={16} aria-hidden="true" />
        </Link>
      </div>
      <div className="home__report-track">
        <Accordion.Root type="multiple" defaultValue={[reportGuide[0].number]} asChild>
          <ol className="home__report-list" role="list" ref={reportListRef}>
            {reportGuide.map(({ number, title, result, description, anchor, link }) => (
              <Accordion.Item className="home__report-row" value={number} key={number} asChild>
                <li>
                  <Accordion.Header asChild>
                    <h3>
                      <Accordion.Trigger className="home__report-trigger">
                        <span className="home__report-number" aria-hidden="true">{number} /</span>
                        <span className="home__report-label">
                          <span>{title}</span>
                          <span className="home__report-result">{result}</span>
                        </span>
                        <Plus className="home__report-icon" size={20} aria-hidden="true" />
                      </Accordion.Trigger>
                    </h3>
                  </Accordion.Header>
                  <Accordion.Content className="home__report-content">
                    <p>{description}</p>
                    {anchor ? (
                      <Link className="home__report-link" to={`${demoReport}${anchor}`}>
                        {link} <ArrowUpRight size={14} aria-hidden="true" />
                      </Link>
                    ) : null}
                  </Accordion.Content>
                </li>
              </Accordion.Item>
            ))}
          </ol>
        </Accordion.Root>
        <HomeReportTrace target={reportListRef} reducedMotion={reducedMotion} />
      </div>
    </section>
  );
}

export function HomePage() {
  const reducedMotion = useSyncExternalStore(subscribeReducedMotion, readReducedMotion, () => true);
  const previewStackRef = useRef<HTMLDivElement>(null);
  const outroRef = useRef<HTMLElement>(null);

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
                <div className="home__stack-frame" ref={previewStackRef}>
                  <ol
                    className="home__preview-stack"
                    aria-label="Этапы исследования: образ, слои, пакеты, находки"
                  >
                    <li className="home__stack-row">
                      <span className="home__stack-number">01</span>
                      <Box size={19} aria-hidden="true" />
                      <span>Образ</span>
                      <span className="home__stack-end" aria-hidden="true">↗</span>
                    </li>
                    <li className="home__stack-row">
                      <span className="home__stack-number">02</span>
                      <Layers3 size={19} aria-hidden="true" />
                      <span>Слои</span>
                      <span className="home__stack-end" aria-hidden="true">↗</span>
                    </li>
                    <li className="home__stack-row">
                      <span className="home__stack-number">03</span>
                      <Fingerprint size={19} aria-hidden="true" />
                      <span>Пакеты</span>
                      <span className="home__stack-end" aria-hidden="true">↗</span>
                    </li>
                    <li className="home__stack-row home__stack-row--accent">
                      <span className="home__stack-number">04</span>
                      <ShieldAlert size={19} aria-hidden="true" />
                      <span>Находки</span>
                      <span className="home__stack-end" aria-hidden="true">↗</span>
                    </li>
                  </ol>
                  {!reducedMotion && <PreviewSweep target={previewStackRef} />}
                </div>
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

      <HomeTagSwipe reducedMotion={reducedMotion} />

      <section className="home__explore home__container" aria-labelledby="explore-title">
        <div className="home__explore-intro">
          <p className="home__section-kicker">/ 02 — ИССЛЕДУЙ ГЛУБЖЕ</p>
          <HomeTextReveal id="explore-title" variant="scan" reducedMotion={reducedMotion}>
            ПОД ПОВЕРХНОСТЬЮ.
          </HomeTextReveal>
        </div>
        <HomeExplorer reducedMotion={reducedMotion} />
      </section>

      <HomeReportGuide reducedMotion={reducedMotion} />

      <HomeNextSteps reducedMotion={reducedMotion} />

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
