import { ArrowRight, Box, ChevronRight } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type Ref,
  type RefObject,
} from 'react';
import { Link } from 'react-router-dom';
import { ScanShell } from '@/features/scans/ScanShell';
import { useLiveScanSession } from '@/features/scans/liveScanContext';
import { scanExecutionLabel } from '@/features/scans/scanProgressPresentation';
import { stateLabels } from '@/features/scans/scanStateLabels';
import { fixtureScanTransport, unavailableScanTransport } from '@/shared/api/scans/fixtureScanTransport';
import { ScanAccessError } from '@/shared/api/scans/httpScanTransport';
import { ScanListIdentityError, type ScanStatus, type ScanTransport } from '@/shared/api/scans/scanTransport';
import { Alert, Badge } from '@/shared/ui/scan-primitives';
import { compareDemoScans } from '@/shared/api/scans/scanComparisonFixture';
import { ScanBulletinChecklist } from './ScanBulletinChecklist';
import { ScanPackageImpact } from './ScanPackageImpact';
import { ScanReleaseVerification } from './ScanReleaseVerification';
import { ScanFailureSummary } from './ScanFailureSummary';
import { ScanSbomWatchPanel } from './ScanSbomWatchPanel';
import type { BulletinDraft } from './scanBulletinChecklistModel';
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

function HistoryAction({
  children,
  pending,
  onActivate,
  variant = 'secondary',
  ref,
}: {
  children: ReactNode;
  pending: boolean;
  onActivate: () => void;
  variant?: 'secondary' | 'ghost';
  ref?: Ref<HTMLButtonElement>;
}) {
  return (
    <button
      ref={ref}
      type="button"
      className={`scan-button scan-button--${variant} aria-disabled:cursor-wait aria-disabled:opacity-75`}
      aria-disabled={pending || undefined}
      onClick={() => {
        if (!pending) onActivate();
      }}
    >
      {children}
    </button>
  );
}

const demoPackageScans = compareDemoScans().flatMap((scan) =>
  scan.imageReference ? [{ ...scan, targetLabel: scan.imageReference }] : [],
);

export function ScanListPage({ demo = false }: { demo?: boolean }) {
  const live = useLiveScanSession();
  const transport = demo ? fixtureScanTransport : (live?.transport ?? unavailableScanTransport);
  const scope = demo ? ['scans', 'fixture'] : (live?.scope ?? ['live-scans', 'unavailable']);
  return (
    <ScanListSession
      key={JSON.stringify(scope)}
      transport={transport}
      scope={scope}
      demo={demo}
      owner={demo ? 'demo' : (live?.scope[2] ?? '')}
    />
  );
}

function ScanListSession({
  transport,
  scope,
  demo,
  owner,
}: {
  transport: ScanTransport;
  scope: readonly unknown[];
  demo: boolean;
  owner: string;
}) {
  const stateId = useId();
  const list = useScanListPages(transport, scope, demo);
  const canCreate = transport.capabilities.create || demo;
  const canList = transport.capabilities.list;
  const denied = list.error instanceof ScanAccessError;
  const snapshot = denied || !canList ? null : list.snapshot;
  const emptyHistory = snapshot?.scans.length === 0;
  const showEmptyHistory = emptyHistory && !list.pending && !list.error && !list.refreshError;
  const [retryingInitial, setRetryingInitial] = useState(false);
  const [bulletinDraft, setBulletinDraft] = useState<BulletinDraft | null>(null);
  const showInitialRetry = canList && !denied && !snapshot;
  const initialRetryPending = showInitialRetry && retryingInitial && list.pending;
  const heading = useRef<HTMLHeadingElement>(null);
  const reload = useRef<HTMLButtonElement>(null);
  const handoff = useRef<{ button: HTMLButtonElement; target: RefObject<HTMLElement | null> } | null>(null);

  useEffect(() => {
    if (retryingInitial && !initialRetryPending) setRetryingInitial(false);
  }, [initialRetryPending, retryingInitial]);

  // Check ownership before the DOM removes the button, not just whether focus ends up on the body.
  const trackRemoval = useCallback(
    (button: HTMLButtonElement | null, target: RefObject<HTMLElement | null>) => {
      if (!button) return;
      return () => {
        const doc = button.ownerDocument;
        if (doc.activeElement === button && doc.hasFocus()) handoff.current = { button, target };
      };
    },
    [],
  );
  const initialRetryRef = useCallback(
    (button: HTMLButtonElement | null) => trackRemoval(button, heading),
    [trackRemoval],
  );
  const paginationActionRef = useCallback(
    (button: HTMLButtonElement | null) => trackRemoval(button, reload),
    [trackRemoval],
  );

  useLayoutEffect(() => {
    const lost = handoff.current;
    handoff.current = null;
    if (!lost || lost.button.isConnected || denied || !canList) return;
    const doc = lost.button.ownerDocument;
    if (doc.activeElement === doc.body) (lost.target.current ?? heading.current)?.focus();
  });

  return (
    <ScanShell demo={demo} compact>
      <section aria-labelledby="scan-list" className="workbench-v2 workbench-v2--list scan-journey-list">
        <header className="workbench-v2__heading">
          <h1
            id="scan-list"
            ref={heading}
            tabIndex={-1}
            className="focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-(--wb-accent)"
          >
            Мои проверки
          </h1>
          <div className="workbench-v2__list-actions">
            {snapshot && snapshot.scans.length > 0 ? (
              <>
                <Link className="workbench-v2__text-link" to={demo ? '/demo/scans/compare' : '/scans/compare'}>
                  Сравнить проверки
                </Link>
                <Link className="workbench-v2__text-link" to={demo ? '/demo/scans/timeline' : '/scans/timeline'}>
                  Хронология проверок
                </Link>
              </>
            ) : null}
            {canCreate ? (
              <Link className="workbench-v2__primary" to={demo ? '/demo/scans/new' : '/scans/new'}>
                Новая проверка <ArrowRight size={18} aria-hidden="true" />
              </Link>
            ) : null}
          </div>
        </header>
        {!demo && owner && canList && !denied ? (
          <ScanSbomWatchPanel owner={owner} scope={scope} transport={transport} />
        ) : null}
        <p
          className="sr-only"
          role="status"
          aria-live="polite"
          aria-atomic="true"
          aria-label="Загрузка списка проверок"
        >
          {canList && !denied
            ? list.pending
              ? snapshot
                ? 'Загружаем страницу…'
                : 'Загружаем список…'
              : snapshot && (!emptyHistory || showEmptyHistory)
                ? `Загружено проверок: ${snapshot.scans.length}.`
                : ''
            : ''}
        </p>
        {snapshot && (!emptyHistory || list.pending) ? (
          <p className="workbench-v2__snapshot">
            {emptyHistory ? (
              'Обновляем список…'
            ) : (
              <>
                Загружено проверок: <strong>{snapshot.scans.length}</strong>.
                {list.pending
                  ? ' Загружаем страницу…'
                  : list.refreshPending
                    ? ' Обновляем активные проверки…'
                    : ''}
              </>
            )}
          </p>
        ) : null}
        {!canList ? (
          <Alert role="status" tone="neutral">
            <strong className="block">Список недоступен без подтверждённой сессии.</strong>
            <Link to="/demo/scans" className="workbench-v2__text-link">
              Посмотреть вымышленные записи
            </Link>
          </Alert>
        ) : null}
        {list.error || initialRetryPending ? (
          <Alert role={list.error ? 'alert' : undefined} tone={list.error ? 'danger' : 'neutral'}>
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
            ) : emptyHistory ? (
              'Не удалось обновить список. Текущее состояние истории неизвестно.'
            ) : snapshot ? (
              'Новые данные не загружены. Показаны последние полученные проверки.'
            ) : list.error ? (
              'Не удалось загрузить проверки. Список пока неизвестен.'
            ) : null}
            {showInitialRetry ? (
              <HistoryAction
                ref={initialRetryRef}
                pending={list.pending}
                onActivate={() => {
                  // The request clears the error, but its retry button can stay mounted.
                  setRetryingInitial(true);
                  list.reload();
                }}
              >
                {list.pending ? 'Загружаем список…' : 'Повторить загрузку'}
              </HistoryAction>
            ) : null}
          </Alert>
        ) : null}
        {list.pending && showInitialRetry ? (
          <div className="workbench-v2__history" aria-busy="true" aria-label="Загрузка истории проверок">
            {initialRetryPending ? null : <p className="workbench-v2__loading-label">Загружаем список…</p>}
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
        {showEmptyHistory ? (
          <div className="workbench-v2__empty">
            <span className="workbench-v2__empty-icon">
              <Box size={28} aria-hidden="true" />
            </span>
            <h2>Проверок пока нет</h2>
            <p>
              {canCreate && !demo
                ? 'Выберите «Новая проверка», чтобы указать образ.'
                : 'Здесь появятся отчёты по вашим образам.'}
            </p>
          </div>
        ) : null}
        {snapshot && owner && !list.error ? (
          <ScanFailureSummary scans={snapshot.scans} transport={transport} demo={demo} />
        ) : null}
        {!demo && snapshot ? (
          <ScanReleaseVerification
            scans={snapshot.scans}
            complete={snapshot.nextCursor === null && !list.pending && !list.error && !list.refreshError}
            transport={transport}
          />
        ) : null}
        {snapshot && owner ? (
          <>
            {demo ? <p>Для поиска пакетов в демо используется отдельный набор сохранённых SBOM.</p> : null}
            <ScanPackageImpact
              scans={demo ? demoPackageScans : snapshot.scans}
              complete={snapshot.nextCursor === null && !list.pending && !list.error && !list.refreshError}
              transport={transport}
              scope={scope}
              demo={demo}
              onSaveBulletin={setBulletinDraft}
            />
            <ScanBulletinChecklist
              owner={owner}
              demo={demo}
              scans={demo ? demoPackageScans : snapshot.scans}
              transport={transport}
              scope={scope}
              draft={bulletinDraft}
            />
          </>
        ) : null}
        {snapshot && snapshot.scans.length > 0 ? (
          <div className="workbench-v2__history" aria-busy={list.pending}>
            <div className="workbench-v2__columns" aria-hidden="true">
              <span>Образ</span>
              <span>Состояние</span>
            </div>
            <ol className="workbench-v2__records">
              {snapshot.scans.map((scan) => {
                const active = ['queued', 'running', 'cancelling'].includes(scan.state);
                const action = active ? 'Ход проверки' : 'Открыть отчёт';
                const phaseInBadge = scan.state === 'queued' || scan.state === 'cancelling';
                const id = encodeURIComponent(scan.scanId);
                return (
                  <li key={scan.scanId}>
                    <Link
                      className="workbench-v2__record"
                      to={`${demo ? '/demo' : ''}/scans/${id}`}
                      aria-label={`${action}: ${scan.targetLabel}, ID ${scan.scanId}`}
                      aria-describedby={`${stateId}-${id}`}
                    >
                      <div className="workbench-v2__target">
                        <span className="workbench-v2__image-icon">
                          <Box size={21} aria-hidden="true" />
                        </span>
                        <h2>{scan.targetLabel.replace(/@sha256:[a-f0-9]{64}/g, ' · точная сборка')}</h2>
                      </div>
                      <div className="workbench-v2__state" id={`${stateId}-${id}`}>
                        <Badge
                          tone={stateTone[scan.state]}
                          className={phaseInBadge ? 'workbench-v2__state-detail' : undefined}
                        >
                          {phaseInBadge ? scanExecutionLabel(scan) : stateLabels[scan.state]}
                        </Badge>
                        {scan.state === 'running' ? (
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
                      <span className="workbench-v2__open" aria-hidden="true">
                        <ChevronRight size={19} />
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ol>
          </div>
        ) : null}
        {snapshot ? (
          <div className="workbench-v2__pagination">
            {list.refreshError ? (
              <Alert role="alert" tone="warning">
                Не удалось обновить активные проверки. Показаны последние полученные данные; автообновление
                приостановлено.
                <HistoryAction
                  ref={paginationActionRef}
                  pending={list.pending}
                  onActivate={list.retryRefresh}
                >
                  Повторить обновление активных проверок
                </HistoryAction>
              </Alert>
            ) : null}
            <div className="workbench-v2__pagination-actions">
              {snapshot.nextCursor !== null &&
              !list.firstPageFailed &&
              !(list.error instanceof ScanListIdentityError) ? (
                <HistoryAction ref={paginationActionRef} pending={list.pending} onActivate={list.next}>
                  {list.error ? 'Повторить загрузку страницы' : 'Показать ещё'}
                </HistoryAction>
              ) : null}
              <HistoryAction
                ref={reload}
                pending={list.pending}
                variant={list.firstPageFailed ? 'secondary' : 'ghost'}
                onActivate={list.reload}
              >
                {list.firstPageFailed ? 'Повторить загрузку списка' : 'Обновить список'}
              </HistoryAction>
            </div>
          </div>
        ) : null}
        {!demo ? (
          <p className="workbench-v2__footnote">
            Отчёт относится к проверенной сборке, не к будущим версиям. Отмена текущей проверки доступна на её
            странице.
          </p>
        ) : null}
      </section>
    </ScanShell>
  );
}
