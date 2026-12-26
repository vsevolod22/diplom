import type { Ref } from 'react';
import { ArrowUpRight } from 'lucide-react';
import type { GitHubLunaContext } from '@/shared/api/scans/githubScanTransport';
import { explanationPoints } from '../model/explanation';
import { countLabel } from '../model/reportText';
import type { LunaAnalysisProps } from '../model/types';

type Props = Pick<LunaAnalysisProps, 'report' | 'onShowFinding'> &
  Pick<GitHubLunaContext, 'selection' | 'citations'> & {
    explanation: string[];
    headingRef: Ref<HTMLHeadingElement>;
  };

export function SavedExplanation({
  report,
  explanation,
  citations,
  selection,
  headingRef,
  onShowFinding,
}: Props) {
  const { points, sourceCount } = explanationPoints(report, explanation, citations);

  return (
    <div className="github-luna-analysis__saved">
      <div className="github-luna-analysis__saved-head">
        <div className="github-luna-analysis__saved-titles">
          <h3 ref={headingRef} tabIndex={-1}>
            Сохранённое объяснение
          </h3>
          <p className="github-luna-analysis__saved-meta">
            {countLabel(explanation.length, 'пункт', 'пункта', 'пунктов')}
            {sourceCount ? ` · ${countLabel(sourceCount, 'источник', 'источника', 'источников')}` : null}
          </p>
        </div>
      </div>
      {selection && selection.omittedFindings > 0 ? (
        <p className="github-luna-analysis__selection-count">
          В разборе: {selection.selectedFindings}
          {'. Не включено:'} {selection.omittedFindings}.
        </p>
      ) : null}
      <ol className="github-luna-analysis__points">
        {points.map(({ text, citations: pointCitations }, position) => (
          <li className="github-luna-analysis__point" key={position}>
            <span className="github-luna-analysis__point-index" aria-hidden="true">
              {position + 1}
            </span>
            <div className="github-luna-analysis__point-body">
              <p>{text}</p>
              {pointCitations.length ? (
                <ul className="github-luna-analysis__citations" aria-label="Ссылки на находки">
                  {pointCitations.map(({ id, label, severity, navigation }) => (
                    <li
                      key={id}
                      className="github-luna-analysis__citation"
                      data-severity={severity ?? undefined}
                    >
                      {label}
                      {onShowFinding && navigation ? (
                        <button
                          type="button"
                          className="github-luna-analysis__citation-jump"
                          aria-label={`К находке: ${label}`}
                          onClick={() => onShowFinding(navigation.index, navigation.check)}
                        >
                          <ArrowUpRight size={13} aria-hidden="true" />
                        </button>
                      ) : null}
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}
