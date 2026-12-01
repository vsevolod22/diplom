import { useId, useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowRightLeft } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { ScanShell } from '@/features/scans/ScanShell';
import { useLiveScanSession } from '@/features/scans/liveScanContext';
import { stateLabels } from '@/features/scans/scanStateLabels';
import { fixtureScanTransport, unavailableScanTransport } from '@/shared/api/scans/fixtureScanTransport';
import { ScanAccessError } from '@/shared/api/scans/httpScanTransport';
import {
  compareDemoIds,
  compareDemoRevision,
  compareDemoScans,
  isCompareDemoId,
} from '@/shared/api/scans/scanComparisonFixture';
import { isComparisonFindingId, type ScanSummary, type ScanTransport } from '@/shared/api/scans/scanTransport';
import { Alert, Button, Skeleton } from '@/shared/ui/scan-primitives';
import { ScanSelect } from '@/shared/ui/ScanSelect';
import { loadScanComparison, ScanPairUnavailable } from './loadScanComparison';
import { isSavedScan } from './scanComparison';
import { ScanComparisonResults } from './ScanComparisonResults';
import { ScanConfigComparison } from './ScanConfigComparison';
import { ScanFindingFollowup } from './ScanFindingFollowup';
import { ScanPairNote } from './ScanPairNote';
import { useScanListPages } from './useScanListPages';
import './scan-workbench-v2.css';
import './scan-comparison.css';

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
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
type Pair = { a: string; b: string };

const pairSearch = ({ a, b }: Pair, finding?: string, reassessment = false) =>
  new URLSearchParams({
    a,
    b,
    ...(finding ? { finding } : {}),
    ...(reassessment ? { mode: 'db' } : {}),
  }).toString();

export function ScanComparePage({ demo = false }: { demo?: boolean }) {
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
    />
  );
}

function scanChoices(scans: ScanSummary[], committed: Pair, selection: Pair) {
  const labels = new Map([['', 'Выберите проверку']]);
  const historyIds = new Set(scans.map(({ scanId }) => scanId));
  for (const id of [committed.a, committed.b, selection.a, selection.b]) {
    if (id && !historyIds.has(id)) labels.set(id, `Проверка из ссылки · ${id}`);
  }
  for (const scan of scans) {
    const target = scan.targetLabel
      .replace(/^registry-1\.docker\.io\//, '')
      .replace(/@sha256:[a-f0-9]{64}$/, '');
    const digest = scan.digest?.slice(7, 15) ?? 'без digest';
    labels.set(scan.scanId, `${digest} · ${target} · ${stateLabels[scan.state]} · ${scan.scanId}`);
  }
  return Array.from(labels, ([value, label]) => ({ value, label }));
}

function ScanChoice({
  id,
  side,
  label,
  value,
  options,
  errorId,
  onSelect,
}: {
  id: string;
  side: 'A' | 'B';
  label: string;
  value: string;
  options: ReturnType<typeof scanChoices>;
  errorId?: string;
  onSelect: (id: string) => void;
}) {
  return (
    <div className="scan-compare__choice">
      <label htmlFor={id}>
        <b>{side}</b> {label}
      </label>
      <ScanSelect
        id={id}
        value={value}
        options={options}
        onValueChange={onSelect}
        aria-required="true"
        aria-invalid={errorId ? true : undefined}
        aria-describedby={errorId}
      />
    </div>
  );
}

function CopyPair({ search }: { search: string }) {
  const [message, setMessage] = useState('');
  async function copy() {
    try {
      const url = new URL(window.location.pathname, window.location.origin);
      url.search = search;
      await navigator.clipboard.writeText(url.href);
      setMessage('Ссылка скопирована.');
    } catch {
      setMessage('Скопируйте ссылку из адресной строки.');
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
}: {
  scope: readonly unknown[];
  transport: ScanTransport;
  demo: boolean;
  owner: string;
}) {
  const [params, setParams] = useSearchParams();
  const formId = useId();
  const aControlId = `${formId}-a`;
  const bControlId = `${formId}-b`;
  const errorId = `${formId}-error`;
  const listPath = demo ? '/demo/scans' : '/scans';
  const list = useScanListPages(transport, scope, demo, false);
  const [pagedHistory, setPagedHistory] = useState(false);
  const hasNext = Boolean(list.snapshot?.nextCursor);
  const denied = list.error instanceof ScanAccessError;
  const scans = denied ? [] : (list.snapshot?.scans.filter(isSavedScan) ?? []);
  const parseId = (key: 'a' | 'b') => {
    const values = params.getAll(key);
    const id = values[0] ?? '';
    return values.length === 1 && (demo ? isCompareDemoId(id) : uuid.test(id)) ? id : '';
  };
  const committed = { a: parseId('a'), b: parseId('b') };
  const findings = params.getAll('finding');
  const findingId =
    committed.a && findings.length === 1 && isComparisonFindingId(findings[0]) ? findings[0] : undefined;
  const modes = params.getAll('mode');
  const reassessment = modes.length === 1 && modes[0] === 'db';
  const committedSearch = pairSearch(committed);
  const shareSearch = pairSearch(committed, findingId, reassessment);
  const [draft, setDraft] = useState({ search: committedSearch, pair: committed });
  const selection = draft.search === committedSearch ? draft.pair : committed;
  const [invalidSearch, setInvalidSearch] = useState<string | null>(null);
  const invalidA = invalidSearch === committedSearch && !selection.a;
  const invalidB = invalidSearch === committedSearch && !selection.b;
  const options = scanChoices(scans, committed, selection);
  const select = (pair: Pair) => setDraft({ search: committedSearch, pair });
  const valid = !!(committed.a && committed.b);
  const awaitingFollowup = Boolean(findingId && !params.has('b') && !reassessment);
  const invalidLink =
    !valid &&
    !awaitingFollowup &&
    (params.has('a') || params.has('b') || params.has('finding') || params.has('mode'));
  const result = useQuery({
    queryKey: [...scope, 'compare', committed.a, committed.b],
    queryFn: ({ signal }) => loadScanComparison(transport, committed.a, committed.b, signal),
    enabled: valid && transport.capabilities.list && !denied,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    networkMode: 'always',
  });
  const pending = valid && result.isFetching && !denied;
  const sameSelection = pairSearch(selection) === committedSearch;
  const snapshots = !denied && result.isSuccess && !pending ? result.data : null;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (denied) return;
    if (!selection.a || !selection.b) {
      setInvalidSearch(committedSearch);
      const firstEmpty = event.currentTarget.elements.namedItem(!selection.a ? aControlId : bControlId);
      if (firstEmpty instanceof HTMLElement) firstEmpty.focus();
      return;
    }
    setInvalidSearch(null);
    if (!sameSelection) {
      const reversedPair = selection.a === committed.b && selection.b === committed.a;
      const nextFindingId = selection.a === committed.a ? findingId : undefined;
      select(committed);
      setParams(pairSearch(selection, nextFindingId, reassessment && reversedPair));
    } else if (!pending) void result.refetch();
  }

  return (
    <ScanShell demo={demo} compact>
      <section className="workbench-v2 scan-compare" aria-labelledby="scan-compare-title">
        <header className="workbench-v2__heading">
          <div>
            <h1 id="scan-compare-title">Сравнение проверок</h1>
            <p>Выберите две проверки одного репозитория. Сборки определяются по digest, а не по тегу.</p>
          </div>
        </header>
        {demo ? (
          <div className="scan-compare__demo">
            <Link
              className="workbench-v2__text-link"
              to={`?${pairSearch({ a: compareDemoIds.a, b: compareDemoIds.b })}`}
            >
              Демо: обновление пакета
            </Link>
            <Link
              className="workbench-v2__text-link"
              to={`?${pairSearch({ a: compareDemoIds.a, b: compareDemoIds.partial })}`}
            >
              Демо: неполная проверка
            </Link>
            <Link
              className="workbench-v2__text-link"
              to={`?${pairSearch({ a: compareDemoIds.b, b: compareDemoIds.reassessment }, undefined, true)}`}
            >
              Демо: переоценка сборки
            </Link>
            <small>
              Фикстура <code>{compareDemoRevision}</code>
            </small>
          </div>
        ) : null}
        {!denied && transport.capabilities.list ? (
          <form onSubmit={submit}>
            <div className="scan-compare__columns">
              <ScanChoice
                id={aControlId}
                side="A"
                label="Исходная проверка"
                value={selection.a}
                options={options}
                errorId={invalidA ? errorId : undefined}
                onSelect={(a) => select({ ...selection, a })}
              />
              <ScanChoice
                id={bControlId}
                side="B"
                label="Повторная проверка"
                value={selection.b}
                options={options}
                errorId={invalidB ? errorId : undefined}
                onSelect={(b) => select({ ...selection, b })}
              />
            </div>
            {invalidA || invalidB ? (
              <p id={errorId} className="scan-compare__error" role="alert">
                {invalidA && invalidB
                  ? 'Выберите проверки A и B.'
                  : invalidA
                    ? 'Выберите исходную проверку A.'
                    : 'Выберите повторную проверку B.'}
              </p>
            ) : null}
            <div className="scan-compare__actions">
              <button
                type="submit"
                className="workbench-v2__primary"
                aria-disabled={(pending && sameSelection) || undefined}
              >
                {pending && sameSelection
                  ? 'Сравниваем…'
                  : sameSelection && valid
                    ? 'Повторить сравнение'
                    : 'Сравнить'}
              </button>
              <button
                type="button"
                className="scan-button scan-compare__swap"
                disabled={!selection.a || !selection.b || selection.a === selection.b}
                onClick={() => select({ a: selection.b, b: selection.a })}
              >
                <ArrowRightLeft size={16} aria-hidden="true" /> Поменять A и B
              </button>
              {(hasNext || pagedHistory) && !list.firstPageFailed ? (
                <Button
                  type="button"
                  variant="ghost"
                  aria-disabled={list.pending || !hasNext || undefined}
                  onClick={() => {
                    if (list.pending || !hasNext) return;
                    setPagedHistory(true);
                    list.next();
                  }}
                >
                  {list.pending
                    ? 'Загружаем…'
                    : !hasNext
                      ? 'Все проверки загружены'
                      : list.error
                        ? 'Повторить загрузку страницы'
                        : 'Загрузить ещё проверки'}
                </Button>
              ) : null}
            </div>
          </form>
        ) : null}
        {list.pending && !list.snapshot ? <p role="status">Загружаем историю…</p> : null}
        {!sameSelection && snapshots ? (
          <p role="status">Показана предыдущая пара. Нажмите «Сравнить», чтобы применить выбор.</p>
        ) : null}
        {denied || !transport.capabilities.list ? (
          <Alert role="alert">История проверок недоступна.</Alert>
        ) : null}
        {!denied && list.error ? (
          <Alert role="alert" tone="neutral">
            Не удалось загрузить историю.{' '}
            <Button type="button" variant="ghost" onClick={list.reload}>
              Обновить список
            </Button>
          </Alert>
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
          <p>Выберите повторную проверку B для выбранной находки.</p>
        ) : null}
        {invalidLink ? (
          <Alert role="alert">В ссылке не указаны две проверки. Выберите их из списка.</Alert>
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
        {!denied && !pending && result.isError ? (
          <Alert role="alert" tone="neutral">
            {result.error instanceof ScanPairUnavailable
              ? result.error.message
              : 'Не удалось загрузить пару. Повторите сравнение.'}
          </Alert>
        ) : null}
        {snapshots ? (
          <ScanComparisonResults
            key={committedSearch}
            snapshots={snapshots}
            listPath={listPath}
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
