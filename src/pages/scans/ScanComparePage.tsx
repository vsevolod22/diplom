import { useEffect, useId, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { toast } from 'sonner';

import { WorkbenchLink } from '@/shared/ui/actions/WorkbenchLink';
import { ScanShell } from '@/widgets/scan-shell';
import { isSavedScan } from '@/features/saved-report/target';
import { pairSearch } from '@/features/scans/comparison/navigation';
import { ScanPairUnavailable } from '@/features/scans/comparison/reports';
import { useLiveScanSession } from '@/features/scans/liveScanContext';
import { scanWorkspacePaths } from '@/features/scans/navigation';

import { fixtureScanTransport, unavailableScanTransport } from '@/shared/api/scans/fixtureScanTransport';
import { scanSession } from '@/shared/api/auth/scanSession';
import { ScanAccessError } from '@/shared/api/scans/httpScanTransport';
import { compareDemoIds, compareDemoScans } from '@/shared/api/scans/scanComparisonFixture';
import type { ScanTransport } from '@/shared/api/scans/scanTransport';
import { GuardedButton } from '@/shared/ui/actions/GuardedButton';
import { Alert } from '@/shared/ui/feedback/Alert';
import { useErrorToast } from '@/shared/ui/feedback/useErrorToast';
import { Button } from '@/shared/ui/actions/Button';
import { Skeleton } from '@/shared/ui/loading/Skeleton';
import { ComparePairForm } from './compare/ComparePairForm/ComparePairForm';
import { useComparePair } from './compare/useComparePair';
import { useCompareReports } from './compare/useCompareReports';
import {
  ScanComparisonResults,
  ScanConfigComparison,
  ScanFindingFollowup,
  ScanPairNote,
} from '@/features/scans/comparison/presentation';
import { useHistoryContinuation, useScanListPages } from '@/features/scan-history';
import './scan-workbench-v2.css';
import '@/features/scans/comparison/styles/scan-comparison.css';

const demoScope = ['scans', 'comparison-fixture'] as const;
const demoTransport: ScanTransport = {
  ...fixtureScanTransport,
  async list() {
    return compareDemoScans();
  },
  async listPage() {
    return { scans: compareDemoScans(), nextCursor: null };
  },
};


export function ScanComparePage({ demo = false, embedded = false }: { demo?: boolean; embedded?: boolean }) {
  const live = useLiveScanSession();
  const scope = demo ? demoScope : (live?.scope ?? ['live-scans', 'unavailable']);
  const transport = demo ? demoTransport : (live?.transport ?? unavailableScanTransport);
  return (
    <CompareSession
      key={JSON.stringify(scope)}
      scope={scope}
      transport={transport}
      demo={demo}
      owner={demo ? 'demo' : (live?.scope[2] ?? '')}
      embedded={embedded}
    />
  );
}


function CopyPair({ search }: { search: string }) {
  const [message, setMessage] = useState('');
  const copying = useRef(false);
  useLayoutEffect(() => () => { copying.current = false; }, []);

  async function copy() {
    if (copying.current) return;
    copying.current = true;
    try {
      const url = new URL(window.location.pathname, window.location.origin);
      url.search = search;
      await navigator.clipboard.writeText(url.href);
      if (copying.current) setMessage('Ссылка скопирована.');
    } catch {
      if (!copying.current) return;
      setMessage('');
      toast.error('Не удалось скопировать ссылку. Скопируйте её из адресной строки.', {
        id: 'scan-compare-copy-link',
      });
    } finally {
      copying.current = false;
    }
  }
  return (
    <div className="scan-compare__copy">
      <Button type="button" variant="ghost" onClick={() => void copy()}>
        Скопировать ссылку
      </Button>
      <span role="status">{message}</span>
    </div>
  );
}

function CompareSession({
  scope,
  transport,
  demo,
  owner,
  embedded,
}: {
  scope: readonly unknown[];
  transport: ScanTransport;
  demo: boolean;
  owner: string;
  embedded: boolean;
}) {
  const {
    committed,
    findingId,
    reassessment,
    valid,
    awaitingFollowup,
    invalidLink,
    committedSearch,
    shareSearch,
    selection,
    select,
    sameSelection,
    invalidA,
    invalidB,
    submitSelection,
  } = useComparePair(demo);
  const formId = useId();
  const aControlId = `${formId}-a`;
  const bControlId = `${formId}-b`;

  const { list: listPath } = scanWorkspacePaths(demo);
  const list = useScanListPages(transport, scope, demo, false);
  const [canRetryHistory, setCanRetryHistory] = useState(true);
  const hasNext = Boolean(list.snapshot?.nextCursor);
  const { showContinuation, requestNextPage } = useHistoryContinuation(hasNext, list.next);
  const denied = list.error instanceof ScanAccessError;
  const canList = !denied && transport.capabilities.list;
  const scans = denied ? [] : (list.snapshot?.scans.filter(isSavedScan) ?? []);
  const shouldRetryHistory = list.firstPageFailed && !denied && canRetryHistory;

  useEffect(() => {
    if (!shouldRetryHistory) return;
    setCanRetryHistory(false);
    list.reload();
  }, [shouldRetryHistory, list]);
  useErrorToast(list.error && !denied && !shouldRetryHistory ? 'Не удалось загрузить историю.' : null);

  const { pending, snapshots, copyReady, isSnapshotCurrent, error, refetch } = useCompareReports({
    scope,
    transport,
    committed,
    valid,
    denied,
  });
  const unavailablePair = error instanceof ScanPairUnavailable;
  useErrorToast(error && !unavailablePair && !denied && !pending ? 'Не удалось загрузить отчёты.' : null);

  function canCopyReleaseSummary() {
    if (!isSnapshotCurrent()) return false;
    if (demo) return true;
    const { subject, generation } = scanSession();
    return !!subject && generation === scope[1] && subject === scope[2];
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (denied) return;
    if (list.firstPageFailed) list.reload();
    const outcome = submitSelection();
    if (outcome === 'incomplete') {
      const firstEmpty = event.currentTarget.elements.namedItem(!selection.a ? aControlId : bControlId);
      if (firstEmpty instanceof HTMLElement) firstEmpty.focus();
      return;
    }
    if (outcome === 'repeat' && !pending) void refetch();
  }

  const Heading = embedded ? 'h2' : 'h1';
  return (
    <ScanShell demo={demo} compact embedded={embedded}>
      <section className="workbench-v2 scan-compare" aria-labelledby="scan-compare-title">
        <header className="workbench-v2__heading">
          <Heading id="scan-compare-title">Сравнение проверок</Heading>
          {canList ? (
            <details className="scan-compare__help">
              <summary>Условия сравнения</summary>
              <p>Один репозиторий и платформа. Сборки определяются по digest.</p>
            </details>
          ) : null}
        </header>
        {demo ? (
          <div className="scan-compare__demo">
            <WorkbenchLink
              to={`?${pairSearch({ a: compareDemoIds.a, b: compareDemoIds.b })}`}
            >
              Обновление пакета
            </WorkbenchLink>
            <WorkbenchLink
              to={`?${pairSearch({ a: compareDemoIds.a, b: compareDemoIds.partial })}`}
            >
              Неполная проверка
            </WorkbenchLink>
            <WorkbenchLink
              to={`?${pairSearch({ a: compareDemoIds.b, b: compareDemoIds.reassessment }, undefined, true)}`}
            >
              Переоценка сборки
            </WorkbenchLink>
          </div>
        ) : null}
        {canList ? (
          <ComparePairForm
            formId={formId}
            scans={scans}
            committed={committed}
            selection={selection}
            invalidA={invalidA}
            invalidB={invalidB}
            pending={pending}
            sameSelection={sameSelection}
            onSelect={select}
            onSubmit={submit}
            historyAction={showContinuation && !list.firstPageFailed ? (
              <GuardedButton
                aria-disabled={list.pending || !hasNext || undefined}
                variant="ghost"
                onClick={requestNextPage}
              >
                {list.pending
                  ? 'Загружаем…'
                  : !hasNext
                    ? 'Все проверки загружены'
                    : 'Загрузить ещё проверки'}
              </GuardedButton>
            ) : null}
          />
        ) : null}
        {list.pending && !list.snapshot ? <p role="status">Загружаем историю…</p> : null}
        {!sameSelection && snapshots ? (
          <p role="status">Показана предыдущая пара.</p>
        ) : null}
        {!canList ? (
          <Alert role="alert">История проверок недоступна.</Alert>
        ) : null}
        {!denied &&
        !list.pending &&
        !list.error &&
        list.snapshot &&
        !scans.length &&
        list.snapshot.nextCursor === null &&
        !valid ? (
          <p>В истории пока нет завершённых проверок.</p>
        ) : null}
        {awaitingFollowup && selection.a === committed.a && !denied ? (
          <p>Выберите проверку B для этой находки.</p>
        ) : null}
        {invalidLink && canList ? (
          <Alert role="alert">В ссылке нет полной пары. Выберите проверки A и B.</Alert>
        ) : null}
        <p className="sr-only" role="status">
          {pending ? 'Загружаем сохранённые отчёты…' : snapshots ? 'Сравнение загружено.' : ''}
        </p>
        {pending ? (
          <div className="scan-compare__columns" role="group" aria-busy="true" aria-label="Загрузка отчётов">
            <Skeleton className="scan-compare__skeleton" />
            <Skeleton className="scan-compare__skeleton" />
          </div>
        ) : null}
        {!denied && !pending && unavailablePair ? <Alert role="alert">{error.message}</Alert> : null}
        {snapshots ? (
          <ScanComparisonResults
            key={committedSearch}
            snapshots={snapshots}
            listPath={listPath}
            canCopyReleaseSummary={sameSelection && copyReady ? canCopyReleaseSummary : undefined}
            actions={<CopyPair key={shareSearch} search={shareSearch} />}
            reassessment={{
              active: reassessment,
              toggleTo: `?${pairSearch(committed, findingId, !reassessment)}`,
            }}
            followup={
              findingId && !reassessment ? (
                <ScanFindingFollowup a={snapshots[0]} b={snapshots[1]} findingId={findingId} />
              ) : null
            }
            supplement={
              <>
                <ScanConfigComparison a={snapshots[0]} b={snapshots[1]} />
                {snapshots.every((item) => isSavedScan(item.status)) ? (
                  <ScanPairNote owner={owner} aId={committed.a} bId={committed.b} demo={demo} />
                ) : null}
              </>
            }
            selectors={[
              scans.find((scan) => scan.scanId === committed.a)?.targetLabel,
              scans.find((scan) => scan.scanId === committed.b)?.targetLabel,
            ]}
          />
        ) : null}
      </section>
    </ScanShell>
  );
}
