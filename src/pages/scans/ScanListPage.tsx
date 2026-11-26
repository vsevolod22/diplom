import { ArrowRight, Box, ChevronRight, ListChecks } from 'lucide-react';
import { useId } from 'react';
import { Link } from 'react-router-dom';
import { ScanShell } from '@/features/scans/ScanShell';
import { useLiveScanSession } from '@/features/scans/liveScanContext';
import { scanExecutionLabel } from '@/features/scans/scanProgressPresentation';
import { stateLabels } from '@/features/scans/scanStateLabels';
import { fixtureScanTransport, unavailableScanTransport } from '@/shared/api/scans/fixtureScanTransport';
import { ScanAccessError } from '@/shared/api/scans/httpScanTransport';
import { ScanListIdentityError, type ScanStatus, type ScanTransport } from '@/shared/api/scans/scanTransport';
import { Alert, Badge, Button } from '@/shared/ui/scan-primitives';
import { useScanListPages } from './useScanListPages';
import './scan-workbench-v2.css';
import '@/features/scans/scan-journey-motion.css';

const stateTone: Record<ScanStatus['state'], 'neutral' | 'info' | 'warning' | 'danger'> = {
  queued: 'neutral',
  running: 'info',
  cancelling: 'warning',
  completed: 'neutral',
  partial: 'warning',
  failed: 'danger',
  cancelled: 'neutral',
};

export function ScanListPage({ demo = false }: { demo?: boolean }) {
  const live = useLiveScanSession();
  const transport = demo ? fixtureScanTransport : (live?.transport ?? unavailableScanTransport);
  const scope = demo ? ['scans', 'fixture'] : (live?.scope ?? ['live-scans', 'unavailable']);
  return <ScanListSession key={JSON.stringify(scope)} transport={transport} scope={scope} demo={demo} />;
}

function ScanListSession({
  transport,
  scope,
  demo,
}: {
  transport: ScanTransport;
  scope: readonly unknown[];
  demo: boolean;
}) {
  const stateId = useId();
  const list = useScanListPages(transport, scope, demo);
  const canCreate = transport.capabilities.create || demo;
  const denied = list.error instanceof ScanAccessError;
  const snapshot = denied || !transport.capabilities.list ? null : list.snapshot;
  const emptyHistory = snapshot?.scans.length === 0;
  return (
    <ScanShell demo={demo} compact>
      <section aria-labelledby="scan-list" className="workbench-v2 workbench-v2--list scan-journey-list">
        <header className="workbench-v2__heading">
          <h1 id="scan-list">Мои проверки</h1>
          {canCreate ? (
            <Link className="workbench-v2__primary" to={demo ? '/demo/scans/new' : '/scans/new'}>
              Новая проверка <ArrowRight size={18} aria-hidden="true" />
            </Link>
          ) : null}
        </header>
        <p
          className="sr-only"
          role="status"
          aria-live="polite"
          aria-atomic="true"
          aria-label="Загрузка списка проверок"
        >
          {transport.capabilities.list && !denied
            ? list.pending
              ? snapshot
                ? 'Загружаем страницу…'
                : 'Загружаем список…'
              : snapshot
                ? `Загружено проверок: ${snapshot.scans.length}.`
                : ''
            : ''}
        </p>
        {snapshot && (!emptyHistory || list.pending || list.error || list.refreshError) ? (
          <p className="workbench-v2__snapshot">
            <ListChecks size={16} aria-hidden="true" />
            <span>
              Загружено проверок: <strong>{snapshot.scans.length}</strong>.
              {list.error || list.refreshError ? ' Последние полученные данные.' : ''}
              {list.pending
                ? ' Загружаем страницу…'
                : list.refreshPending
                  ? ' Обновляем активные проверки…'
                  : ''}
            </span>
          </p>
        ) : null}
        {!transport.capabilities.list ? (
          <Alert role="status" tone="neutral">
            <strong>Список недоступен без подтверждённой сессии.</strong>
            <span className="mt-2 block">Отсутствие списка не означает «сканов нет».</span>
            <Link to="/demo/scans" className="workbench-v2__text-link">
              Посмотреть вымышленные записи
            </Link>
          </Alert>
        ) : null}
        {list.pending && !snapshot && transport.capabilities.list && !denied ? (
          <div className="workbench-v2__history" aria-busy="true" aria-label="Загрузка истории проверок">
            <p className="workbench-v2__loading-label">Загружаем список…</p>
            {[0, 1, 2].map((row) => (
              <div className="workbench-v2__skeleton" key={row} aria-hidden="true">
                <span className="workbench-v2__skeleton-icon" />
                <div>
                  <span />
                  <span />
                </div>
                <span className="workbench-v2__skeleton-badge" />
              </div>
            ))}
          </div>
        ) : null}
        {list.error ? (
          <Alert role="alert" tone="danger">
            {list.error instanceof ScanAccessError && list.error.status === 403 ? (
              <>
                Проверки пока недоступны этому аккаунту. Вход выполнен, но запуск и история закрыты.{' '}
                <Link to="/account" className="workbench-v2__text-link">
                  Открыть аккаунт
                </Link>
                .
              </>
            ) : list.error instanceof ScanAccessError && list.error.status === 401 ? (
              <>
                Сессия больше не действует.{' '}
                <Link to="/login" state={{ returnTo: '/scans' }} className="workbench-v2__text-link">
                  Войдите заново
                </Link>
                .
              </>
            ) : list.error instanceof ScanListIdentityError ? (
              list.error.message
            ) : snapshot ? (
              'Новые данные не загружены. Показаны последние полученные проверки.'
            ) : (
              'Не удалось загрузить проверки. Список пока неизвестен.'
            )}
            {transport.capabilities.list && !denied && !snapshot ? (
              <Button type="button" variant="secondary" disabled={list.pending} onClick={list.reload}>
                {list.pending ? 'Загружаем список…' : 'Повторить загрузку'}
              </Button>
            ) : null}
          </Alert>
        ) : null}
        {emptyHistory ? (
          <div className="workbench-v2__empty">
            <span className="workbench-v2__empty-icon">
              <Box size={28} aria-hidden="true" />
            </span>
            <h2>{list.pending || list.error ? 'В загруженной истории нет проверок' : 'Проверок пока нет'}</h2>
            <p>
              {canCreate && !demo && !list.pending && !list.error
                ? 'Выберите «Новая проверка», чтобы указать образ и запустить первую проверку.'
                : 'Здесь появятся отчёты по вашим образам.'}
            </p>
          </div>
        ) : null}
        {snapshot && snapshot.scans.length > 0 ? (
          <div className="workbench-v2__history" aria-busy={list.pending}>
            <div className="workbench-v2__columns" aria-hidden="true">
              <span>Образ</span>
              <span>Состояние</span>
              <span>Отчёт</span>
            </div>
            <ol className="workbench-v2__records">
              {snapshot.scans.map((scan) => (
                <li key={scan.scanId}>
                  <Link
                    className="workbench-v2__record"
                    to={`${demo ? '/demo' : ''}/scans/${encodeURIComponent(scan.scanId)}`}
                    aria-label={`Открыть отчёт: ${scan.targetLabel}, ID ${scan.scanId}`}
                    aria-describedby={`${stateId}-${encodeURIComponent(scan.scanId)}`}
                  >
                    <div className="workbench-v2__target">
                      <span className="workbench-v2__image-icon">
                        <Box size={21} aria-hidden="true" />
                      </span>
                      <h2>{scan.targetLabel.replace(/@sha256:[a-f0-9]{64}/g, ' · точная сборка')}</h2>
                    </div>
                    <div className="workbench-v2__state" id={`${stateId}-${encodeURIComponent(scan.scanId)}`}>
                      <Badge tone={stateTone[scan.state]}>{stateLabels[scan.state]}</Badge>
                      {['queued', 'running', 'cancelling'].includes(scan.state) ? (
                        <span className="workbench-v2__state-detail">{scanExecutionLabel(scan)}</span>
                      ) : scan.state === 'partial' ? (
                        <span className="workbench-v2__state-detail">Есть непроверенные области</span>
                      ) : null}
                    </div>
                    <p className="workbench-v2__metadata">
                      <span title={scan.scanId}>
                        ID{' '}
                        {scan.scanId.length > 16
                          ? `${scan.scanId.slice(0, 8)}…${scan.scanId.slice(-4)}`
                          : scan.scanId}
                      </span>
                      {scan.digest ? <span title={scan.digest}>{scan.digest.slice(0, 19)}…</span> : null}
                    </p>
                    <span className="workbench-v2__open">
                      <span>Открыть</span>
                      <ChevronRight size={19} aria-hidden="true" />
                    </span>
                  </Link>
                </li>
              ))}
            </ol>
          </div>
        ) : null}
        {snapshot ? (
          <div className="workbench-v2__pagination">
            {list.refreshError ? (
              <Alert role="alert" tone="warning">
                Не удалось обновить активные проверки. Показаны последние полученные данные; автообновление
                приостановлено.
                <Button type="button" variant="secondary" disabled={list.pending} onClick={list.retryRefresh}>
                  Повторить обновление активных проверок
                </Button>
              </Alert>
            ) : null}
            <div className="workbench-v2__pagination-actions">
              {snapshot.nextCursor !== null && !list.firstPageFailed && !(list.error instanceof ScanListIdentityError) ? (
                <Button type="button" variant="secondary" disabled={list.pending} onClick={list.next}>
                  {list.pending
                    ? 'Загружаем страницу…'
                    : list.error
                      ? 'Повторить загрузку страницы'
                      : 'Показать ещё'}
                </Button>
              ) : null}
              <Button type="button" variant="secondary" disabled={list.pending} onClick={list.reload}>
                {list.firstPageFailed ? 'Повторить загрузку списка' : 'Обновить список'}
              </Button>
            </div>
          </div>
        ) : null}
        {!demo ? (
          <p className="workbench-v2__footnote">
            Отчёт относится к проверенной сборке, не к будущим версиям. Отмена текущей проверки доступна
            внутри отчёта.
          </p>
        ) : null}
      </section>
    </ScanShell>
  );
}
