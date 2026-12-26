import { useEffect, useId, useRef, useState } from 'react';
import { ArrowUpRight, CalendarClock, GitCommitHorizontal, Sparkles } from 'lucide-react';
import { useLocation } from 'react-router-dom';

import '@/shared/ui/dialogs/scan-info-dialog.css';

import { LunaFinding } from './LunaFinding/LunaFinding';
import { ReportDigest } from './ReportDigest/ReportDigest';
import { focusFragment, focusSection } from './model/reportNavigation';
import { commitBinding } from './model/reportText';
import type { LunaAnalysisProps as Props, SendFailure } from './model/types';
import './github-luna-analysis.css';

const checkedAtFormat = new Intl.DateTimeFormat('ru', { dateStyle: 'medium', timeStyle: 'short' });
const lunaSectionId = 'github-luna-analysis';

export function GitHubLunaLink() {
  return (
    <a className="github-scan-status__analysis" href={`#${lunaSectionId}`} onClick={focusFragment}>
      <Sparkles size={16} aria-hidden="true" />
      Разовое объяснение Luna
    </a>
  );
}

export function GitHubLunaAnalysis(props: Props) {
  const { scope, scanId, report, transport } = props;

  if (!transport.isCurrent()) {
    return null;
  }

  const reportKey = JSON.stringify([scanId, report.archiveSha256, report.checkedAt]);

  return <LunaAnalysisSession key={JSON.stringify([scope, reportKey])} reportKey={reportKey} {...props} />;
}

function LunaAnalysisSession({
  report,
  reportKey,
  scanId,
  scope,
  transport,
  onShowFinding,
  onDiscussFinding,
}: Props & { reportKey: string }) {
  const headingId = useId();
  const section = useRef<HTMLElement>(null);
  const { hash } = useLocation();
  useEffect(() => {
    if (hash !== `#${lunaSectionId}`) {
      return;
    }

    const target = section.current;
    const active = target?.ownerDocument.activeElement;

    if (target && (active === target.ownerDocument.body || active?.id === 'site-content')) {
      focusSection(target);
    }
  }, [hash]);

  const [sent, setSent] = useState<ReadonlyMap<string, SendFailure | null>>(() => new Map());
  const { repository, sha } = commitBinding(report.commitUrl);

  return (
    <section
      ref={section}
      id={lunaSectionId}
      tabIndex={-1}
      className="github-scans__panel github-luna-analysis"
      aria-labelledby={headingId}
    >
      <header className="github-luna-analysis__header">
        <div className="github-luna-analysis__title">
          <h2 id={headingId}>Объяснение Luna</h2>
          <p className="github-luna-analysis__binding">Краткая сводка по CVE и приоритетам отчёта.</p>
          <p className="github-luna-analysis__binding">
            <a className="underline underline-offset-4" href="#github-status" onClick={focusFragment}>
              К началу отчёта
            </a>
          </p>
          <p className="github-luna-analysis__binding">
            <span className="github-luna-analysis__binding-label">Коммит</span>
            <a href={report.commitUrl} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">
              <GitCommitHorizontal size={15} aria-hidden="true" />
              <span>{repository}</span>
              {sha ? <code>{sha.slice(0, 7)}</code> : null}
              <ArrowUpRight size={13} aria-hidden="true" />
            </a>
            <span className="github-luna-analysis__binding-date">
              <CalendarClock size={14} aria-hidden="true" />
              <span>Проверено</span>
              <time dateTime={report.checkedAt}>{checkedAtFormat.format(new Date(report.checkedAt))}</time>
            </span>
          </p>
        </div>
      </header>
      <ReportDigest report={report} onDiscussFinding={onDiscussFinding} />
      <LunaFinding
        report={report}
        scanId={scanId}
        reportKey={reportKey}
        scope={scope}
        transport={transport}
        sent={sent}
        onSend={(attempt, failure) => setSent((previous) => new Map(previous).set(attempt, failure))}
        onClearAttempt={(attempt) =>
          setSent((previous) => {
            const next = new Map(previous);
            next.delete(attempt);

            return next;
          })
        }
        onShowFinding={onShowFinding}
      />
    </section>
  );
}
