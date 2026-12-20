import { useLayoutEffect, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { reportCoverageIds } from '@/features/scans/report/navigation';
import { scanCommitTarget, scanImageTarget, shortScanId } from '@/features/scans/scanDisplay';
import { readSubmittedImageTag } from '@/features/scans/submittedImageTag';
import { useScanSession } from '@/shared/api/auth/useScanSession';
import type { GitHubScan } from '@/shared/api/scans/githubScanTransport';
import type { ScanHistoryFilters, ScanHistoryPage } from '@/shared/api/scans/scanHistoryTransport';
import type { ScanSummary } from '@/shared/api/scans/scanTransport';
import { useWorkspacePreference } from '@/shared/hooks/useWorkspacePreference';
import {
  empty,
  launchEvent,
  noticeKey,
  observe,
  parse,
  reconcileFilteredNotices,
  type Notice,
} from '../events';
import { githubNoticeDetail, imageNoticeDetail } from '../noticeDetails';
import { NotificationCenter } from '../ui';

const descriptions = {
  queued: ['Проверка принята', 'info'],
  running: ['Идёт проверка', 'info'],
  cancelling: ['Идёт отмена', 'info'],
  completed: ['Проверка завершена', 'success'],
  partial: ['Получена часть результатов', 'warning'],
  cancelled: ['Проверка отменена', 'info'],
  failed: ['Проверка не удалась', 'error'],
} as const;

function githubObservation(row: GitHubScan) {
  return {
    scanId: row.scanId,
    source: 'github',
    state: row.state,
    target: row.commitUrl,
    detail: githubNoticeDetail(row),
  };
}

function imageObservation(row: ScanSummary) {
  return {
    scanId: row.scanId,
    state: row.state,
    target: row.imageReference ?? row.targetLabel,
    detail: imageNoticeDetail(row),
  };
}

function isVisible(item: Notice) {
  return !item.hidden && (item.source === 'image' || import.meta.env.VITE_GITHUB_SCAN_ENABLED === 'true');
}

export function WorkspaceNotifications({ enabled = true }: { enabled?: boolean }) {
  const { subject, generation } = useScanSession();
  const [records, update, persistence] = useWorkspacePreference('notifications', false, empty, parse);
  const latest = useRef(records);
  useLayoutEffect(() => {
    latest.current = records;
  }, [records]);
  const client = useQueryClient();
  useLayoutEffect(() => {
    if (!enabled || !subject) {
      return;
    }

    const historyStarts = new WeakMap<object, readonly Notice[]>();
    const receive = (rows: unknown[]) => {
      if (rows.length) {
        update((prior) => observe(prior, rows, new Date().toISOString()));
      }
    };
    const launch = (event: Event) => receive([(event as CustomEvent).detail]);
    window.addEventListener(launchEvent, launch);
    const unsubscribe = client.getQueryCache().subscribe((event) => {
      if (event.type !== 'updated') {
        return;
      }

      const [root, epoch, owner, area, detail] = event.query.queryKey;

      if (root !== 'live-scans' || epoch !== generation || owner !== subject) {
        return;
      }

      if (area === 'scan-history' && event.action.type === 'fetch') {
        historyStarts.set(event.query, latest.current);
      }

      if (event.action.type !== 'success') {
        return;
      }

      const data = event.query.state.data;

      if (!data || typeof data !== 'object') {
        return;
      }

      if (area === 'scan-history' || (area === 'github' && detail === 'list')) {
        if (!('pages' in data) || !Array.isArray(data.pages)) {
          return;
        }

        const rows: unknown[] = data.pages.flatMap((page: unknown): unknown[] =>
          page && typeof page === 'object' && 'scans' in page && Array.isArray(page.scans) ? page.scans : [],
        );

        if (area === 'scan-history') {
          const pages = data.pages as ScanHistoryPage[];
          const previous = historyStarts.get(event.query);
          historyStarts.delete(event.query);
          update((prior) =>
            reconcileFilteredNotices(
              observe(prior, rows, new Date().toISOString()),
              pages,
              detail as ScanHistoryFilters,
              previous,
            ),
          );
        } else {
          receive(
            rows.map((row) => (row && typeof row === 'object' ? githubObservation(row as GitHubScan) : null)),
          );
        }
      } else if (area === 'scan' || area === 'list-pages') {
        const rows: unknown[] = 'scans' in data && Array.isArray(data.scans) ? data.scans : [data];
        receive(
          rows.map((row) => (row && typeof row === 'object' ? imageObservation(row as ScanSummary) : null)),
        );
      } else if (area === 'github' && detail === 'detail') {
        receive([githubObservation(data as GitHubScan)]);
      }
    });

    return () => {
      unsubscribe();
      window.removeEventListener(launchEvent, launch);
    };
  }, [client, enabled, generation, subject, update]);

  if (!enabled) {
    return null;
  }

  function mark(item: Notice) {
    return { ...item, read: true };
  }

  return (
    <NotificationCenter
      key={generation}
      retrySave={persistence.failed ? persistence.retry : undefined}
      items={records
        .filter(isVisible)
        .reverse()
        .map((item) => {
          const [title, tone] = descriptions[item.state];
          const github = item.source === 'github';
          const commit = github && item.target ? scanCommitTarget(item.target) : null;
          const image = !github && item.target ? scanImageTarget(item.target) : null;
          const tag = image && readSubmittedImageTag(subject, item.scanId, item.target);
          const target = commit
            ? `GitHub · ${commit.repository} · SHA ${commit.sha.slice(0, 12)}`
            : image
              ? `Docker · ${tag || image.image}${image.digest ? ` · ${image.digest.slice(0, 19)}…` : ''}`
              : `${github ? 'GitHub' : 'Docker'} · цель неизвестна`;
          const incomplete = item.state === 'partial' || item.state === 'failed';
          const section = !incomplete
            ? ''
            : github
              ? item.state === 'failed'
                ? '#github-status'
                : '#github-report-coverage'
              : `#${reportCoverageIds.heading}`;

          return {
            id: noticeKey(item),
            title: item.statusUnconfirmed ? 'Статус проверки требует уточнения' : title,
            tone,
            createdAt: item.createdAt,
            read: item.read,
            target,
            detail: item.statusUnconfirmed
              ? 'Проверка больше не отображается с прежним статусом. Откройте отчёт, чтобы узнать текущий статус.'
              : item.detail,
            scanId: `ID ${shortScanId(item.scanId)}`,
            href: `/scans/${github ? 'github/' : ''}${item.scanId}${section}`,
          };
        })}
      onRead={(id) => update((items) => items.map((item) => (noticeKey(item) === id ? mark(item) : item)))}
      onReadAll={() => update((items) => items.map((item) => (isVisible(item) ? mark(item) : item)))}
      onClear={() => {
        const selected = new Map(records.filter(isVisible).map((item) => [noticeKey(item), item]));
        update((items) =>
          items.map((item) => {
            const previous = selected.get(noticeKey(item));

            if (!previous || previous.createdAt !== item.createdAt || previous.state !== item.state) {
              return item;
            }

            return { ...mark(item), hidden: true };
          }),
        );
      }}
    />
  );
}
