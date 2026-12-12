import * as Accordion from '@radix-ui/react-accordion';
import { ArrowUpRight, Plus } from 'lucide-react';
import { useRef } from 'react';
import { Link } from 'react-router-dom';
import { reportSourceTargets } from '@/features/report-sources/navigation';
import { reportCoverageIds } from '@/features/scans/report/navigation';
import { HomeReportTrace } from '../HomeFinalMotion/HomeFinalMotion';
import { DEMO_REPORT_PATH } from '../../homePaths';
import './HomeReportGuide.css';

const reportGuide = [
  {
    number: '01',
    title: 'Что нашли',
    result: '1 возможный секрет',
    description: 'Сканер отметил строку, похожую на секрет. Откройте находку и проверьте, для чего эта строка нужна в сборке.',
    anchor: `#${reportSourceTargets.secret}`,
    link: 'К находке',
  },
  {
    number: '02',
    title: 'Что не удалось проверить',
    result: '2 проверки без результата',
    description: 'Сканер уязвимостей недоступен, а список пакетов собрать не удалось. «Не проверено» не значит, что находок нет.',
    anchor: `#${reportCoverageIds.heading}`,
    link: 'К покрытию проверки',
  },
  {
    number: '03',
    title: 'Какую сборку проверяли',
    result: 'Только тег',
    description: 'В этом примере есть тег, но нет подтверждённых дайджеста и платформы. По одному тегу нельзя точно восстановить сборку.',
  },
];

export function HomeReportGuide({ reducedMotion }: { reducedMotion: boolean }) {
  const reportListRef = useRef<HTMLOListElement>(null);

  return (
    <section className="home__report-guide home__container" aria-labelledby="report-guide-title">
      <div className="home__report-intro">
        <p className="home__section-kicker">/ 03 — ПРИМЕР ОТЧЁТА</p>
        <h2 id="report-guide-title">
          КАК ЧИТАТЬ <span>ОТЧЁТ.</span>
        </h2>
        <p className="home__report-note">
          Демо: <code translate="no">alpine:latest</code>. Нажмите на раздел, чтобы увидеть подробности.
        </p>
        <Link className="home__report-link" to={DEMO_REPORT_PATH}>
          Открыть отчёт <ArrowUpRight size={16} aria-hidden="true" />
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
                      <Link className="home__report-link" to={`${DEMO_REPORT_PATH}${anchor}`}>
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
