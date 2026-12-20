import * as Accordion from '@radix-ui/react-accordion';
import { ArrowUpRight, Plus } from 'lucide-react';
import { useRef } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { HomeReportTrace } from '../HomeFinalMotion/HomeFinalMotion';
import type { HomeMotionProps } from '../../homeMotion';
import './HomeGitHub.css';

const checks = [
  {
    number: '01',
    title: 'Права контейнера',
    subtitle: 'Dockerfile и Compose',
    description: (
      <>
        <p>
          <code>privileged: true</code> даёт контейнеру практически полный доступ к хосту: все возможности
          ядра и все устройства. В этом примере из <code>compose.yaml</code> такие права есть у веб-сервера:
        </p>
        <pre>
          <code>
            {'services:\n  web:\n    image: nginx:alpine\n'}
            <mark>{'    privileged: true'}</mark>
          </code>
        </pre>
        <p>
          Если nginx только раздаёт статические файлы, <code>privileged: true</code> не нужен — удалите эту
          строку. В этом примере официальный образ nginx открывает порт 80 без дополнительных прав. Если
          доступ к конкретному устройству действительно необходим, выдайте его точечно через{' '}
          <code>devices</code>, а не включайте privileged-режим целиком.
        </p>
      </>
    ),
  },
  {
    number: '02',
    title: 'Уязвимые зависимости',
    subtitle: 'npm, pnpm, Yarn и Bun',
    description: (
      <p>
        Сверяем версии JavaScript-пакетов из lock-файлов с базой уязвимостей. В отчёте указываем название
        пакета, его версию и идентификатор уязвимости.
      </p>
    ),
  },
  {
    number: '03',
    title: 'Ключи и токены',
    subtitle: 'GitHub, Stripe и закрытые ключи',
    description: (
      <p>
        Ищем в файлах строки, похожие на секреты. В отчёте показываем номер строки, но скрываем само значение.
      </p>
    ),
  },
];

export function HomeGitHub({ reducedMotion }: HomeMotionProps) {
  const reportListRef = useRef<HTMLOListElement>(null);
  const { state, hash, search } = useLocation();
  const navigate = useNavigate();

  return (
    <section className="home-github home__report-guide home__container" aria-labelledby="github-title">
      <div className="home__report-intro">
        <p className="home__section-kicker">/ 03 — GITHUB</p>
        <h2 id="github-title">
          ПРОВЕРКА <span>ДО СБОРКИ</span>
        </h2>
        <p className="home__report-note">
          Найдите публичный репозиторий GitHub по названию или вставьте ссылку на репозиторий или коммит.
          Собирать образ не нужно.
        </p>
        <Link className="home__report-link" to="/scans/github">
          Проверить репозиторий <ArrowUpRight size={16} aria-hidden="true" />
        </Link>
      </div>
      <div className="home__report-track">
        <Accordion.Root
          type="multiple"
          defaultValue={Array.isArray(state?.homeGitHub) ? state.homeGitHub : [checks[0].number]}
          onValueChange={(homeGitHub) => {
            void navigate(
              { search, hash },
              { replace: true, preventScrollReset: true, state: { ...state, homeGitHub } },
            );
          }}
          asChild
        >
          <ol className="home__report-list" role="list" ref={reportListRef}>
            {checks.map(({ number, title, subtitle, description }) => (
              <Accordion.Item className="home__report-row" value={number} key={number} asChild>
                <li>
                  <Accordion.Header asChild>
                    <h3>
                      <Accordion.Trigger className="home__report-trigger">
                        <span className="home__report-number" aria-hidden="true">
                          {number} /
                        </span>
                        <span className="home__report-label">
                          <span>{title}</span>
                          <span className="home__report-result">{subtitle}</span>
                        </span>
                        <Plus className="home__report-icon" size={20} aria-hidden="true" />
                      </Accordion.Trigger>
                    </h3>
                  </Accordion.Header>
                  <Accordion.Content className="home__report-content">{description}</Accordion.Content>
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
