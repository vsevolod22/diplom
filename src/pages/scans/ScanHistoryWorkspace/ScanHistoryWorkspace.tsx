import { ArrowUpRight, Box, FileArchive, GitCommitHorizontal, GitCompare, History, List } from 'lucide-react';
import { useCallback, useLayoutEffect, useRef, type ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useHistoryReturnPath, useHistoryVisitKey } from '@/features/scan-history';
import { scanHistoryTabPaths, scanWorkspacePaths, type ScanHistoryTab } from '@/features/scans/navigation';
import {
  GuideTabs,
  GuideTabsContent,
  GuideTabsList,
  GuideTabsTrigger,
} from '@/features/scans/ui/GuideTabs/GuideTabs';
import { useFocusAfterRemoval } from '@/shared/hooks/useFocusAfterRemoval';
import { ScanShell } from '@/widgets/scan-shell';
import { WorkbenchLink } from '@/shared/ui/actions/WorkbenchLink';
import '../scan-workbench-v2.css';
import './scan-history-workspace.css';
import '../list/history-masthead.css';

const tabs = [
  { value: 'history', label: 'История', icon: List },
  { value: 'image-tools', label: 'Инструменты образов', icon: Box },
  { value: 'compare-images', label: 'Сравнить образы', icon: GitCompare },
  { value: 'compare-github', label: 'Сравнить коммиты GitHub', icon: GitCommitHorizontal },
  { value: 'timeline', label: 'Хронология образов', icon: History },
] as const;

export function ScanHistoryWorkspace({
  activeTab,
  children,
}: {
  activeTab: ScanHistoryTab;
  children: ReactNode;
}) {
  const { pathname, search, hash } = useLocation();
  const navigate = useNavigate();
  const historyPath = useHistoryReturnPath(false);
  const visitKey = useHistoryVisitKey();
  const toolVisits = useRef<Partial<Record<ScanHistoryTab, string>>>({});
  const previousLocations = useRef<Partial<Record<ScanHistoryTab, string>>>({});
  const tabList = useRef<HTMLDivElement>(null);
  const panelFocus = useRef<HTMLElement | null>(null);
  const { trackRemoval, restoreFocus } = useFocusAfterRemoval();
  const activePanelRef = useCallback(
    (panel: HTMLDivElement | null) => {
      if (!panel) {
        return;
      }

      return () => {
        // A Select's portal belongs to the panel in React but lives outside it in the document.
        const focused = panelFocus.current;
        const removed = focused && focused === panel.ownerDocument.activeElement ? focused : panel;
        panelFocus.current = null;
        trackRemoval(
          removed,
          () => tabList.current?.querySelector<HTMLButtonElement>('[aria-selected="true"]') ?? null,
        )?.();
      };
    },
    [trackRemoval],
  );

  useLayoutEffect(() => {
    if (activeTab === 'image-tools' || activeTab === 'timeline') {
      toolVisits.current[activeTab] = visitKey;
    }

    previousLocations.current[activeTab] = `${pathname}${search}${hash}`;
    restoreFocus(true);
  }, [activeTab, pathname, search, hash, visitKey, restoreFocus]);

  useLayoutEffect(() => {
    const list = tabList.current;

    if (!list || list.scrollWidth <= list.clientWidth) {
      return;
    }

    const active = list.querySelector('[aria-selected="true"]');

    if (!active) {
      return;
    }

    const tab = active.getBoundingClientRect();
    const viewport = list.getBoundingClientRect();

    // Keep a linked section visible without scrolling the surrounding report.
    if (tab.left < viewport.left) {
      list.scrollLeft += tab.left - viewport.left;
    } else if (tab.right > viewport.right) {
      list.scrollLeft += tab.right - viewport.right;
    }
  }, [activeTab]);

  function activate(value: string) {
    const tab = tabs.find((entry) => entry.value === value);

    if (!tab || tab.value === activeTab) {
      return;
    }

    const destination = tab.value === 'history' ? historyPath : scanHistoryTabPaths[tab.value];
    const historyVisitKey = toolVisits.current[tab.value];
    navigate(previousLocations.current[tab.value] ?? destination, {
      preventScrollReset: true,
      state: historyVisitKey ? { historyVisitKey } : undefined,
    });
  }

  return (
    <ScanShell demo={false} compact>
      <section
        className="workbench-v2 workbench-v2--list scan-history-workspace"
        aria-labelledby="scan-workspace-title"
      >
        <header className="workbench-v2__heading history-masthead">
          <h1 id="scan-workspace-title" tabIndex={-1}>
            Мои проверки
          </h1>
          <div className="workbench-v2__list-actions">
            <Link className="workbench-v2__primary" to={scanWorkspacePaths(false).create}>
              Новая проверка <ArrowUpRight size={18} aria-hidden="true" />
            </Link>
            <WorkbenchLink to="/scans/archive">
              <FileArchive size={17} aria-hidden="true" />
              Архивы образов
            </WorkbenchLink>
          </div>
        </header>
        <GuideTabs value={activeTab} onValueChange={activate} activationMode="manual">
          <GuideTabsList ref={tabList} aria-label="Разделы проверок">
            {tabs.map(({ value, label, icon: Icon }) => (
              <GuideTabsTrigger key={value} value={value}>
                <Icon size={16} aria-hidden="true" /> {label}
              </GuideTabsTrigger>
            ))}
          </GuideTabsList>
          {tabs.map(({ value }) => {
            const active = value === activeTab;

            return (
              <GuideTabsContent
                key={`${value}:${active}`}
                value={value}
                ref={active ? activePanelRef : undefined}
                onFocusCapture={(event) => {
                  if (event.target instanceof HTMLElement) {
                    panelFocus.current = event.target;
                  }
                }}
              >
                {active ? children : null}
              </GuideTabsContent>
            );
          })}
        </GuideTabs>
      </section>
    </ScanShell>
  );
}
