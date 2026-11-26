import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Fingerprint,
  Layers3,
  ScanLine,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import * as Tabs from '@radix-ui/react-tabs';
import { motion, useReducedMotion } from 'motion/react';
import { Link } from 'react-router-dom';
import { HomeImageWorkspace } from './HomeImageWorkspace';
import { HomeScanQuestions } from './HomeScanQuestions';
import { HomeSignalStrip } from './HomeSignalStrip';
import './HomePage.css';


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
  const reducedMotion = useReducedMotion();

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
              <p className="home__hero-scope">Публичные образы Docker Hub · Linux amd64</p>
              <p className="home__hero-disclaimer">
                Запуск — после <Link to="/login">входа</Link>, при наличии доступа. Пример с вымышленными
                данными доступен без входа.
              </p>
            </div>
          </div>

          <motion.div
            className="home__visual"
            initial={reducedMotion ? false : { opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.85, delay: 0.24 }}
          >
            <div className="home__visual-halo" aria-hidden="true" />
            <HomeImageWorkspace />
          </motion.div>
          <a className="home__scroll" href="#approach">
            Что проверяем <ArrowDownRight size={17} aria-hidden="true" />
          </a>
        </section>
      </div>

      <HomeSignalStrip />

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
            <div className="home__feature-art home__feature-art--layers" aria-hidden="true">
              <span />
              <span />
              <span />
            </div>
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
            <div className="home__feature-art home__feature-art--rings" aria-hidden="true">
              <span />
              <span />
              <span />
              <i>✳</i>
            </div>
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
            <div className="home__feature-art home__feature-art--signal" aria-hidden="true">
              <span>!</span>
              <i />
              <i />
              <i />
            </div>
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
        <HomeScanQuestions />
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
