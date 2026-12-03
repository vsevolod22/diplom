import type { MouseEventHandler, ReactNode, Ref, ToggleEventHandler } from 'react';
import { ChevronDown, FileText } from 'lucide-react';
import { ReportRemediation, ReportSourceLink, clarifyCitedPackageNames } from '@/features/report-sources';
import type { ReportSourceNavigate } from '@/features/report-sources/navigation';
import type { SummaryReply, SummarySource } from '@/shared/api/scans/llmSummaryClient';
import { summaryContextId, summaryParagraphId, summarySourcesId } from '../../model/summaryFragment';

const contextTitle = 'На каких данных построен разбор';

type SummaryParagraph = {
  id: string;
  number: number;
  text: string;
  sources: SummarySource[];
};

export function buildSummaryParagraphs(
  hypotheses: SummaryReply['hypotheses'],
  verifiedSources: readonly SummarySource[],
): SummaryParagraph[] {
  return hypotheses.map((paragraph, index) => {
    const sources = verifiedSources.filter((source) => paragraph.citations.includes(source.findingId));
    return {
      number: index + 1,
      id: summaryParagraphId(index + 1),
      text: clarifyCitedPackageNames(paragraph.text, sources.map((source) => source.finding)),
      sources,
    };
  });
}

type SummaryContentsProps = {
  labelId: string;
  entries: readonly { id: string; number: number; hasSources: boolean }[];
  onJump: MouseEventHandler<HTMLAnchorElement>;
};

export function SummaryContents({ labelId, entries, onJump }: SummaryContentsProps) {
  const sourcedEntries = entries.filter(({ hasSources }) => hasSources);

  return (
    <nav className="scan-summary-panel__contents" aria-labelledby={labelId}>
      <h4 id={labelId}>Содержание</h4>
      <a href={`#${summaryContextId}`} onClick={onJump}>
        {contextTitle}
      </a>
      {entries.length > 0 ? (
        <div className="scan-summary-panel__contents-row">
          <span>Абзацы объяснения</span>
          <ul role="list" aria-label="Абзацы объяснения">
            {entries.map(({ id, number }) => (
              <li key={id}>
                <a href={`#${id}`} aria-label={`К абзацу ${number}`} onClick={onJump}>
                  {number}
                </a>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {sourcedEntries.length > 0 ? (
        <div className="scan-summary-panel__contents-row">
          <span>Источники по абзацам</span>
          <ul role="list" aria-label="Источники по абзацам">
            {sourcedEntries.map(({ id, number }) => (
              <li key={id}>
                <a href={`#${summarySourcesId(number)}`} aria-label={`К источникам абзаца ${number}`} onClick={onJump}>
                  {number}
                </a>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </nav>
  );
}

type SummaryResultContextProps = {
  contextSelection: SummaryReply['contextSelection'];
  navigationDisabled: boolean;
  onNavigate: ReportSourceNavigate | undefined;
};

export function SummaryResultContext({ contextSelection, navigationDisabled, onNavigate }: SummaryResultContextProps) {
  return (
    <div className="scan-summary-panel__context" aria-label="Объём контекста модели">
      <h4 id={summaryContextId} tabIndex={-1} className="scan-summary-panel__jump-target">
        <FileText size={18} aria-hidden="true" /> {contextTitle}
      </h4>
      {contextSelection ? (
        <>
          <p>
            Модель получила {contextSelection.selectedFindings} из{' '}
            {contextSelection.totalFindings} находок;{' '}
            {contextSelection.omittedFindings} не включены в контекст.
          </p>
          <p>
            Включаются все критические находки (в том числе с критической оценкой отдельного источника)
            и находки с неизвестной опасностью; остальные отбираются по уровню опасности в пределах
            объёма контекста. Это отбор для объяснения, а не удаление находок из отчёта.
          </p>
          <p>
            {contextSelection.omittedFindings > 0
              ? 'Не включённые находки тоже требуют проверки.'
              : 'Полный контекст не означает, что все проверки поддерживаются.'}
          </p>
        </>
      ) : (
        <p>
          Объём контекста модели неизвестен: в этом сохранённом разборе нет данных об отборе находок.
          Полнота охвата не подтверждена; число цитат не равно числу переданных модели находок.
        </p>
      )}
      <p>
        <ReportSourceLink category="all" onNavigate={onNavigate} disabled={navigationDisabled}>
          Полный отчёт сканеров · находки и исправления
        </ReportSourceLink>{' '}
        — проверьте все категории и страницы. Объём контекста не зависит от текущего фильтра или
        страницы.
      </p>
    </div>
  );
}

type SummaryExplanationProps = {
  paragraphs: readonly SummaryParagraph[];
  toggleRef: Ref<HTMLElement>;
  onToggle: ToggleEventHandler<HTMLDetailsElement>;
  navigationDisabled: boolean;
  onNavigate: ReportSourceNavigate | undefined;
  renderSourceCheck: (paragraph: number, source: SummarySource) => ReactNode;
};

export function SummaryExplanation({
  paragraphs,
  toggleRef,
  onToggle,
  navigationDisabled,
  onNavigate,
  renderSourceCheck,
}: SummaryExplanationProps) {
  return (
    <details className="scan-summary-explanation" onToggle={onToggle}>
      <summary ref={toggleRef}>
        Прочитать объяснение и проверить его источники
        <ChevronDown size={20} aria-hidden="true" />
      </summary>
      {paragraphs.map(({ id, number, text, sources }) => (
        <div className="scan-summary-panel__recommendation" key={id}>
          <h4
            id={id}
            tabIndex={-1}
            className="scan-summary-panel__paragraph-heading scan-summary-panel__jump-target"
          >
            <span>{String(number).padStart(2, '0')}</span> Абзац объяснения
          </h4>
          <p className="scan-summary-panel__prose">{text}</p>
          {sources.length > 0 ? (
            <div className="scan-summary-panel__sources" aria-label={`Источники абзаца ${number}`}>
              <h5
                id={summarySourcesId(number)}
                tabIndex={-1}
                className="scan-summary-panel__sources-label scan-summary-panel__jump-target"
              >
                На чём основан абзац {number} · находок: {sources.length}
              </h5>
              <ul>
                {sources.map((source) => (
                  <li key={source.findingId}>
                    <ReportRemediation
                      presentation="summary"
                      source={source}
                      onNavigate={onNavigate}
                      disabled={navigationDisabled}
                    />
                    {renderSourceCheck(number, source)}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      ))}
    </details>
  );
}
