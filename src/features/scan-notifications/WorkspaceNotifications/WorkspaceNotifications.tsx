import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useScanSession } from '@/shared/api/auth/useScanSession';
import { useWorkspacePreference } from '@/shared/hooks/useWorkspacePreference';
import { empty, launchEvent, noticeKey, observe, parse, type Notice } from '../events';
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

export function WorkspaceNotifications() {
  const { subject, generation } = useScanSession();
  const [records, update] = useWorkspacePreference('notifications', false, empty, parse);
  const client = useQueryClient();
  useEffect(() => {
    if (!subject) return;
    const receive = (rows: unknown[]) => {
      if (rows.length) update((prior) => observe(prior, rows, new Date().toISOString()));
    };
    const launch = (event: Event) => receive([(event as CustomEvent).detail]);
    window.addEventListener(launchEvent, launch);
    const unsubscribe = client.getQueryCache().subscribe((event) => {
      if (event.type !== 'updated' || event.action.type !== 'success') return;
      const [root, epoch, owner, area, detail] = event.query.queryKey;
      if (root !== 'live-scans' || epoch !== generation || owner !== subject) return;
      const data = event.query.state.data;
      if (!data || typeof data !== 'object') return;
      if (area === 'scan-history' || (area === 'github' && detail === 'list')) {
        if (!('pages' in data) || !Array.isArray(data.pages)) return;
        const rows: unknown[] = data.pages.flatMap((page: unknown): unknown[] =>
          page && typeof page === 'object' && 'scans' in page && Array.isArray(page.scans) ? page.scans : [],
        );
        receive(area === 'github'
          ? rows.map((row) => row && typeof row === 'object' ? { ...row, source: 'github' } : null)
          : rows);
      } else if (area === 'scan' || area === 'list-pages') {
        receive('scans' in data && Array.isArray(data.scans) ? data.scans : [data]);
      } else if (area === 'github' && detail === 'detail') {
        receive([{ ...data, source: 'github' }]);
      }
    });
    return () => {
      unsubscribe();
      window.removeEventListener(launchEvent, launch);
    };
  }, [client, generation, subject, update]);
  function mark(item: Notice) {
    return { ...item, read: true };
  }
  return (
    <NotificationCenter
      items={records
        .filter(
          (item) =>
            !item.hidden && (item.source === 'image' || import.meta.env.VITE_GITHUB_SCAN_ENABLED === 'true'),
        )
        .reverse()
        .map((item) => {
          const [title, tone] = descriptions[item.state];
          const github = item.source === 'github';
          return {
            id: noticeKey(item),
            title,
            tone,
            createdAt: item.createdAt,
            read: item.read,
            target: `${github ? 'GitHub' : 'Docker'} · ${item.scanId.slice(0, 8)}`,
            href: `/scans/${github ? 'github/' : ''}${item.scanId}`,
          };
        })}
      onRead={(id) => update((items) => items.map((item) => (noticeKey(item) === id ? mark(item) : item)))}
      onReadAll={() => update((items) => items.map(mark))}
      onClear={() => update((items) => items.map((item) => ({ ...mark(item), hidden: true })))}
    />
  );
}
