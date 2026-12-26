import { useCallback, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useInRouterContext, useLocation } from 'react-router-dom';
import * as Tabs from '@radix-ui/react-tabs';
import type { GitHubSourceReport } from '@/shared/api/scans/githubScanTransport';
import { AdvisoryFindings } from './AdvisoryFindings/AdvisoryFindings';
import { ScanSelectVisibility } from '@/shared/ui/fields/ScanSelect';
import { Dependencies } from './Dependencies/Dependencies';
import { describeReportCoverage } from './reportCoverage';
import { emptyFilters, indexAdvisories, type AdvisoryFilters } from './reportFilters';
import { ReportOverview } from './ReportOverview/ReportOverview';
import {
  fragmentTabs,
  newReportVisit,
  reportTabs,
  stageHeadingIds,
  tabLabels,
  visitForFinding,
  type FindingReveal,
  type GitHubReportVisit,
  type StageTab,
} from './reportVisit';
import { StaticFindings } from './StaticFindings/StaticFindings';
import './github-source-report.css';

export type { AdvisoryFilters, FindingReveal, GitHubReportVisit };

function focusHeading(id: string) {
  const target = document.getElementById(id);

  if (!target) {
    return;
  }

  target.focus({ preventScroll: true });
  target.scrollIntoView?.({ block: 'start' });
}

function ReportFragmentFocus({
  onFragment,
  restored,
}: {
  onFragment: (tab: StageTab, fragment: string) => void;
  restored: boolean;
}) {
  const { hash, key } = useLocation();
  const restoredKey = useRef(restored ? key : null);
  useLayoutEffect(() => {
    // On Back the last selected tab supersedes the fragment that opened this visit.
    if (restoredKey.current === key) {
      return;
    }

    const fragment = hash.slice(1);
    const tab = fragmentTabs[fragment];

    if (tab) {
      onFragment(tab, fragment);
    }
  }, [hash, key, onFragment]);

  return null;
}

export function GitHubSourceReportView({
  report,
  revealFinding = null,
  pdfAction,
  initialVisit,
  onVisitChange,
}: {
  report: GitHubSourceReport;
  revealFinding?: FindingReveal | null;
  pdfAction?: ReactNode;
  initialVisit?: GitHubReportVisit;
  onVisitChange?: (view: GitHubReportVisit) => void;
}) {
  const inRouter = useInRouterContext();
  const headingId = useId();
  const overviewId = useId();
  const advisoriesId = useId();
  const severityId = useId();
  const revealedRow = useRef<HTMLDivElement>(null);
  const pendingFocus = useRef<string | null>(null);
  const [lastReveal, setLastReveal] = useState<FindingReveal | null>(null);
  const [view, setView] = useState<GitHubReportVisit>(() => initialVisit ?? newReportVisit());
  const { findings } = report.vulnerabilities;
  const advisories = useMemo(() => indexAdvisories(findings), [findings]);
  const coverage = describeReportCoverage(report);
  const visibleTabs = reportTabs.filter((tab) => tab === 'summary' || coverage[tab].visible);
  const activeTab = visibleTabs.includes(view.activeTab) ? view.activeTab : 'summary';
  const activeTabRef = useRef(activeTab);
  activeTabRef.current = activeTab;

  // A new signal is a single navigation action, even when it targets the same stored index again.
  if (revealFinding !== lastReveal) {
    setLastReveal(revealFinding);
    setView(visitForFinding(view, revealFinding, report, advisories.ranked));
  }

  useLayoutEffect(() => {
    const targetId = pendingFocus.current;

    if (targetId) {
      pendingFocus.current = null;
      focusHeading(targetId);
    }
  }, [view]);

  useLayoutEffect(() => {
    if (revealFinding && !revealFinding.check) {
      revealedRow.current?.focus();
    }
  }, [revealFinding]);

  useLayoutEffect(() => {
    onVisitChange?.(view);
  }, [view, onVisitChange]);

  const openTab = useCallback((tab: StageTab, targetId = stageHeadingIds[tab]) => {
    pendingFocus.current = targetId;
    setView((previous) => ({ ...previous, activeTab: tab }));
  }, []);

  const handleFragment = useCallback(
    (tab: StageTab, fragment: string) => {
      if (activeTabRef.current === tab) {
        focusHeading(fragment);

        return;
      }

      openTab(tab, fragment);
    },
    [openTab],
  );

  function changeTab(next: string) {
    const tab = visibleTabs.find((value) => value === next);

    if (tab) {
      setView((previous) => ({ ...previous, activeTab: tab }));
    }
  }

  function changeFilters(filters: AdvisoryFilters) {
    setView((previous) => ({ ...previous, filters, page: 0 }));
  }

  function openAdvisories(severity: AdvisoryFilters['severity']) {
    pendingFocus.current = stageHeadingIds.vulnerabilities;
    setView((previous) => ({
      ...previous,
      filters: { ...emptyFilters, severity },
      page: 0,
      activeTab: 'vulnerabilities',
    }));
  }

  function renderStage(tab: StageTab) {
    switch (tab) {
      case 'summary':
        return (
          <ReportOverview
            report={report}
            coverage={coverage}
            bySeverity={advisories.bySeverity}
            headingId={overviewId}
            advisoriesId={advisoriesId}
            onOpenTab={openTab}
            onOpenAdvisories={openAdvisories}
            pdfAction={pdfAction}
          />
        );
      case 'dependencies':
        return (
          <Dependencies
            result={report.dependencies}
            message={coverage.dependencies.message}
            view={view.dependencies}
            onChange={(dependencies) => setView((current) => ({ ...current, dependencies }))}
          />
        );
      case 'vulnerabilities':
        return (
          <AdvisoryFindings
            panelId={advisoriesId}
            severityId={severityId}
            report={report}
            message={coverage.vulnerabilities.message}
            index={advisories}
            view={view}
            onFiltersChange={changeFilters}
            onPageChange={(page) => setView((current) => ({ ...current, page }))}
            revealIndex={revealFinding?.index}
            revealedRow={revealedRow}
          />
        );
      case 'secrets':
      case 'configuration':
        return (
          <StaticFindings
            check={tab}
            result={report[tab]}
            coverage={coverage[tab]}
            page={view[tab]}
            onPageChange={(page) => setView((current) => ({ ...current, [tab]: page }))}
            reveal={revealFinding?.check === tab ? revealFinding : null}
          />
        );
    }
  }

  return (
    <section className="github-source-report" aria-labelledby={headingId}>
      {inRouter ? <ReportFragmentFocus onFragment={handleFragment} restored={!!initialVisit} /> : null}
      <h2 id={headingId}>Результаты проверки</h2>
      <Tabs.Root
        value={activeTab}
        onValueChange={changeTab}
        activationMode="manual"
        className="github-source-report__tabs"
      >
        <Tabs.List
          className="github-source-report__tab-list"
          aria-label="Разделы отчёта"
          data-count={visibleTabs.length}
        >
          {visibleTabs.map((tab) => (
            <Tabs.Trigger key={tab} value={tab} className="github-source-report__tab">
              {tabLabels[tab]}
            </Tabs.Trigger>
          ))}
        </Tabs.List>
        {visibleTabs.map((tab) => {
          const hidden = activeTab !== tab;

          return (
            <Tabs.Content
              key={tab}
              value={tab}
              forceMount
              hidden={hidden}
              inert={hidden}
              tabIndex={-1}
              className="github-source-report__tab-panel"
            >
              <ScanSelectVisibility hidden={hidden}>{renderStage(tab)}</ScanSelectVisibility>
            </Tabs.Content>
          );
        })}
      </Tabs.Root>
    </section>
  );
}
