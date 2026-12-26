import type { ReactElement, ReactNode } from 'react';
import * as Tabs from '@radix-ui/react-tabs';
import { reportSourceTargets } from '@/features/report-sources/navigation';
import { reportCoverageIds, reportTabs, type ReportTab } from '@/features/scans/report/navigation';
import { ReportPanel } from '../ReportPanel/ReportPanel';
import type { useReportNavigation } from '../useReportNavigation';

type Navigation = ReturnType<typeof useReportNavigation>;
type PanelContent = (visible: boolean) => ReactNode;

type Props = {
  navigation: Navigation;
  tabbed: boolean;
  active: boolean;
  overview: ReactNode;
  details: ReactElement;
  chat: ReactElement | null;
  renderFindings: PanelContent;
  renderCoverage: PanelContent;
  renderSummary: PanelContent | null;
};

function ReportNavigation({
  navigation,
  tabbed,
  showSummary,
  showChat,
}: {
  navigation: Navigation;
  tabbed: boolean;
  showSummary: boolean;
  showChat: boolean;
}) {
  const { chatOpener, handleChatLink, tabList, changeFilter, openCoverage } = navigation;
  const chatLink = showChat ? (
    <a ref={chatOpener} className="scan-a1__chat-action" href="#scan-report-chat" onClick={handleChatLink}>
      Задать вопрос
    </a>
  ) : null;

  if (!tabbed) {
    return (
      <nav className="scan-a1__report-nav" aria-label="Разделы отчёта">
        <a href={`#${reportSourceTargets.all}`} onClick={() => changeFilter('all')}>
          Находки и исправления
        </a>
        <a href={`#${reportCoverageIds.disclosure}`} onClick={openCoverage}>
          Что проверено
        </a>
        {chatLink}
      </nav>
    );
  }

  return (
    <div className="scan-a1__tab-bar">
      <Tabs.List ref={tabList} className="scan-a1__tab-list" aria-label="Разделы отчёта">
        {reportTabs
          .filter(({ id }) => id !== 'ai' || showSummary)
          .map(({ id, label }) => (
            <Tabs.Trigger key={id} value={id} className="scan-a1__tab">
              {label}
            </Tabs.Trigger>
          ))}
      </Tabs.List>
      {chatLink}
    </div>
  );
}

export function ScanReportTabs({
  navigation,
  tabbed,
  active,
  overview,
  details,
  chat,
  renderFindings,
  renderCoverage,
  renderSummary,
}: Props) {
  const { activeTab, activateTab, handleOverviewLink } = navigation;

  // Each panel stays mounted. Its content must agree with ReportPanel's hidden/inert state.
  function panel(value: ReportTab, render: PanelContent) {
    const selected = activeTab === value;

    return (
      <ReportPanel value={value} tabbed={tabbed} selected={selected}>
        {render(!tabbed || selected)}
      </ReportPanel>
    );
  }

  return (
    <Tabs.Root value={activeTab} activationMode="manual" onValueChange={activateTab}>
      <div onClick={handleOverviewLink}>{overview}</div>
      <ReportNavigation
        navigation={navigation}
        tabbed={tabbed}
        showSummary={renderSummary !== null}
        showChat={chat !== null}
      />
      {/* Keep the keyed details sheet under one parent when it moves past the findings. */}
      {active ? details : null}
      <div className={tabbed ? 'scan-a1__tab-panels' : 'scan-a1__grid'}>
        {panel('findings', renderFindings)}
        {panel('coverage', renderCoverage)}
        {renderSummary ? panel('ai', renderSummary) : null}
      </div>
      {!active ? details : null}
      {chat}
    </Tabs.Root>
  );
}
