import { useId, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ScanShell } from '@/features/scans/ScanShell';
import { useLiveScanSession } from '@/features/scans/liveScanContext';
import { stateLabels } from '@/features/scans/scanStateLabels';
import { fixtureScanTransport, unavailableScanTransport } from '@/shared/api/scans/fixtureScanTransport';
import { ScanAccessError } from '@/shared/api/scans/httpScanTransport';
import { compareDemoScans } from '@/shared/api/scans/scanComparisonFixture';
import { ScanListIdentityError, type ScanTransport } from '@/shared/api/scans/scanTransport';
import { Alert, Button } from '@/shared/ui/scan-primitives';
import { ScanSelect } from '@/shared/ui/ScanSelect';
import { ScanPackageHistory } from './ScanPackageHistory';
import { groupTimeline, timelineEntries } from './scanTimeline';
import { useScanListPages } from '@/features/scan-history';
import './scan-workbench-v2.css';
import './scan-timeline.css';

const demoScope = ['scans', 'timeline-fixture'] as const;
const demoTransport: ScanTransport = {
  ...fixtureScanTransport,
  async list() {
    return compareDemoScans();
  },
  async listPage() {
    return { scans: compareDemoScans(), nextCursor: null };
  },
};
const utcDate = new Intl.DateTimeFormat('ru-RU', {
  dateStyle: 'medium',
  timeStyle: 'medium',
  timeZone: 'UTC',
});

export function ScanTimelinePage({ demo = false }: { demo?: boolean }) {
  const live = useLiveScanSession();
  const scope = demo ? demoScope : (live?.scope ?? ['live-scans', 'unavailable']);
  const transport = demo ? demoTransport : (live?.transport ?? unavailableScanTransport);
  return (
    <ScanShell demo={demo} compact>
      <TimelineSession key={JSON.stringify(scope)} transport={transport} scope={scope} demo={demo} />
    </ScanShell>
  );
}

function TimelineCompareLink({ path, a, b, label }: { path: string; a: string; b: string; label: string }) {
  return (
    <Link
      className="workbench-v2__text-link"
      to={`${path}?${new URLSearchParams({ a, b })}`}
      aria-label={`${label}: от ${a} к ${b}`}
    >
      {label}
    </Link>
  );
}

function TimelineSession({
  transport,
  scope,
  demo,
}: {
  transport: ScanTransport;
  scope: readonly unknown[];
  demo: boolean;
}) {
  const filterId = useId();
  const repositoryId = `${filterId}-repository`;
  const platformId = `${filterId}-platform`;
  const list = useScanListPages(transport, scope, demo, false);
  const [selection, setSelection] = useState({ repository: '', platform: '' });
  const [requestedOlder, setRequestedOlder] = useState(false);
  const denied = list.error instanceof ScanAccessError;
  const canRead = transport.capabilities.list && !denied;
  const snapshot = canRead ? list.snapshot : null;
  const hasOlder = Boolean(snapshot?.nextCursor);
  const loading = canRead && (list.pending || (!snapshot && !list.error));
  const canPage = hasOlder && !list.firstPageFailed && !(list.error instanceof ScanListIdentityError);
  const scans = snapshot?.scans;
  const { repositories, unverified } = useMemo(() => groupTimeline(scans ?? [], demo), [scans, demo]);
  const repository = repositories.has(selection.repository)
    ? selection.repository
    : (repositories.keys().next().value ?? '');
  const platforms = repositories.get(repository);
  const platform = platforms?.has(selection.platform)
    ? selection.platform
    : (platforms?.keys().next().value ?? '');
  const checks = platforms?.get(platform);
  const { entries, builds } = useMemo(() => timelineEntries(checks ?? [], demo), [checks, demo]);
  const timelinePath = demo ? '/demo/scans/timeline' : '/scans/timeline';
  const comparePath = demo ? '/demo/scans/compare' : '/scans/compare';

  return (
    <section className="workbench-v2 scan-timeline" aria-labelledby="scan-timeline-title">
      <header className="workbench-v2__heading">
        <div>
          <h1 id="scan-timeline-title">Хронология проверок</h1>
          <p>
            Сборки различаются по точному digest, а каждая сохранённая проверка остаётся отдельной записью.
          </p>
        </div>
      </header>
      {!transport.capabilities.list ? (
        <Alert role="status" tone="neutral">
          История доступна только в подтверждённой сессии.{' '}
          <Link className="workbench-v2__text-link" to="/demo/scans/timeline">
            Посмотреть демо
          </Link>
        </Alert>
      ) : list.error instanceof ScanAccessError ? (
        <Alert role="alert" tone="danger">
          {list.error.status === 401 ? (
            <>
              Сессия больше не действует.{' '}
              <Link className="workbench-v2__text-link" to="/login" state={{ returnTo: timelinePath }}>
                Войдите заново
              </Link>
            </>
          ) : (
            <>
              История недоступна этому аккаунту.{' '}
              <Link className="workbench-v2__text-link" to="/account">
                Открыть аккаунт
              </Link>
            </>
          )}
        </Alert>
      ) : list.error ? (
        <Alert role="alert" tone="warning">
          {!snapshot
            ? 'Не удалось загрузить историю. Пока неизвестно, есть ли сохранённые проверки.'
            : list.firstPageFailed || !canPage
              ? 'Не удалось обновить историю. Показаны последние загруженные записи. Обновите историю, чтобы продолжить.'
              : 'Не удалось загрузить более ранние записи. Показаны только успешно загруженные страницы.'}
        </Alert>
      ) : null}
      {canRead ? (
        <p className="scan-timeline__status" role="status" aria-atomic="true">
          {snapshot ? `Загружено записей: ${snapshot.scans.length}. ` : ''}
          {loading
            ? 'Загружаем историю…'
            : hasOlder
              ? 'Есть более ранние страницы. Сравнения построены только по загруженным записям.'
              : snapshot && !list.error
                ? 'Все страницы истории загружены.'
                : ''}
        </p>
      ) : null}
      {unverified > 0 ? (
        <p className="scan-timeline__status">
          Не удалось подтвердить точную сборку у записей: {unverified}. Эти записи не участвуют в хронологии.
        </p>
      ) : null}
      {entries.length ? (
        <>
          <div className="scan-timeline__filters">
            <div>
              <label htmlFor={repositoryId}>Репозиторий</label>
              <ScanSelect
                id={repositoryId}
                value={repository}
                options={Array.from(repositories.keys(), (name) => ({ value: name, label: name }))}
                onValueChange={(repository) => setSelection({ repository, platform })}
              />
            </div>
            <div>
              <label htmlFor={platformId}>Платформа</label>
              <ScanSelect
                id={platformId}
                value={platform}
                options={Array.from(platforms?.keys() ?? [], (name) => ({ value: name, label: name }))}
                onValueChange={(platform) => setSelection({ repository, platform })}
              />
            </div>
          </div>
          <ScanPackageHistory
            entries={entries}
            builds={builds}
            repository={repository}
            platform={platform}
            hasOlder={hasOlder}
            unverified={unverified}
            transport={transport}
            scope={scope}
            demo={demo}
          />
          <section className="scan-timeline__track" aria-labelledby="scan-timeline-builds">
            <header>
              <h2 id="scan-timeline-builds">Сохранённые проверки</h2>
              <p className="scan-timeline__status" role="status" aria-atomic="true">
                Для выбранного репозитория и платформы: {builds} сборок, {entries.length} проверок. Сначала
                новые.
              </p>
            </header>
            <ol className="scan-timeline__entries" role="list" aria-labelledby="scan-timeline-builds">
              {entries.map(({ scanId, state, digest, date, olderBuild, olderRepeat }) => (
                <li key={scanId}>
                  <div className="scan-timeline__entry-heading">
                    <h3>
                      {olderBuild && olderRepeat
                        ? 'Возврат к прежней сборке'
                        : olderRepeat
                          ? 'Повторная проверка сборки'
                          : olderBuild
                            ? 'Смена сборки'
                            : 'Проверка сборки'}
                    </h3>
                    <p>{stateLabels[state]}</p>
                  </div>
                  <code className="scan-timeline__digest">{digest}</code>
                  <p className="scan-timeline__meta">
                    {date ? (
                      <>
                        {date.kind === 'created' ? 'Создана: ' : 'Время проверки: '}
                        <time dateTime={date.iso}>{utcDate.format(new Date(date.iso))} UTC</time>
                      </>
                    ) : (
                      'Дата недоступна'
                    )}
                  </p>
                  <p className="scan-timeline__meta">
                    ID <code>{scanId}</code>
                  </p>
                  {olderBuild || olderRepeat ? (
                    <div className="scan-timeline__links">
                      {olderBuild ? (
                        <TimelineCompareLink
                          path={comparePath}
                          a={olderBuild.scanId}
                          b={scanId}
                          label="Сравнить с предыдущей сборкой"
                        />
                      ) : null}
                      {olderRepeat ? (
                        <TimelineCompareLink
                          path={comparePath}
                          a={olderRepeat.scanId}
                          b={scanId}
                          label="Сравнить проверки этой сборки"
                        />
                      ) : null}
                    </div>
                  ) : null}
                </li>
              ))}
            </ol>
          </section>
        </>
      ) : snapshot && !loading && (hasOlder || !list.error) ? (
        <p>
          {hasOlder
            ? 'На загруженных страницах нет сохранённых проверок с подтверждённым digest.'
            : unverified
              ? 'Нет сохранённых проверок с подтверждённым digest.'
              : 'В истории пока нет сохранённых проверок.'}
        </p>
      ) : null}
      {canRead && (!demo || list.error || hasOlder) ? (
        <div className="scan-timeline__actions">
          {hasOlder || requestedOlder ? (
            <Button
              type="button"
              variant="secondary"
              aria-disabled={loading || !canPage || undefined}
              onClick={() => {
                if (loading || !canPage) return;
                setRequestedOlder(true);
                list.next();
              }}
            >
              {loading
                ? 'Загружаем…'
                : !hasOlder
                  ? 'Более ранних страниц нет'
                  : !canPage
                    ? 'Сначала обновите историю'
                    : list.error
                      ? 'Повторить загрузку страницы'
                      : 'Загрузить более ранние записи'}
            </Button>
          ) : null}
          <Button
            type="button"
            variant="secondary"
            aria-disabled={loading || undefined}
            onClick={() => {
              if (!loading) list.reload();
            }}
          >
            {list.firstPageFailed ? 'Повторить загрузку истории' : 'Обновить историю'}
          </Button>
        </div>
      ) : null}
    </section>
  );
}
