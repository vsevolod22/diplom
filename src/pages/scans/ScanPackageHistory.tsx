import { useCallback, useId, useLayoutEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useQueryClient, type QueryKey } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { ScanAccessError } from '@/shared/api/scans/httpScanTransport';
import { REPORT_ECOSYSTEMS } from '@/shared/api/scans/publicImageProfile';
import type { ScanTransport } from '@/shared/api/scans/scanTransport';
import { Alert, Button } from '@/shared/ui/scan-primitives';
import type { SbomRow } from '@/features/saved-report';
import { lookupSavedPackages, PACKAGE_LOOKUP_LIMIT, type PackageLookup, type PackageSource } from '@/features/saved-package-lookup';
import { parsePackageQuery, type PackageQuery } from '@/features/saved-package-lookup/query';
import { scanReportEvidenceHash } from '@/features/saved-report/evidence';
import type { timelineEntries } from './scanTimeline';
import './scan-package-history.css';

type TimelineEntry = ReturnType<typeof timelineEntries>['entries'][number];
type SampleEntry = { entry: TimelineEntry; source: PackageSource };
type PackageRecord = SampleEntry & { lookup: PackageLookup; exact: SbomRow | undefined };
type RunState = { sample: SampleEntry[]; transport: ScanTransport } & (
  | { kind: 'pending' }
  | { kind: 'failed'; error: unknown }
  | { kind: 'done'; query: PackageQuery; rows: PackageRecord[] }
);

const utcDate = new Intl.DateTimeFormat('ru-RU', {
  dateStyle: 'medium',
  timeStyle: 'medium',
  timeZone: 'UTC',
});
const gapReason = {
  'not-checked': 'У последней записи нет подтверждённого результата SBOM.',
  'not-found': 'Сохранённая проверка или её SBOM недоступны.',
  unconfirmed: 'Не удалось подтвердить сборку или загрузить полный SBOM.',
} as const;

function selectSample(entries: readonly TimelineEntry[], repository: string, platform: string) {
  const seen = new Set<string>();
  const sample: SampleEntry[] = [];
  // Entries are newest first. Select the representative before inspecting any report.
  for (const entry of entries) {
    if (seen.has(entry.digest)) continue;
    seen.add(entry.digest);
    sample.push({
      entry,
      source: { scanId: entry.scanId, image: `${repository}@${entry.digest}`, platform },
    });
    if (sample.length === PACKAGE_LOOKUP_LIMIT) break;
  }
  return sample.reverse();
}

function UtcTime({ iso }: { iso: string }) {
  return <time dateTime={iso}>{utcDate.format(new Date(iso))} UTC</time>;
}

function HistoryRecord({ row, first, demo }: { row: PackageRecord; first: boolean; demo: boolean }) {
  const { entry, source, lookup, exact } = row;
  const report = `${demo ? '/demo' : ''}/scans/${encodeURIComponent(source.scanId)}`;
  const canLink = lookup.kind === 'verified' || lookup.reason === 'not-checked';
  return (
    <li data-result={lookup.kind === 'unavailable' ? 'gap' : exact ? 'found' : 'absent'}>
      <h3>
        {lookup.kind === 'unavailable'
          ? 'Нет достоверного SBOM'
          : exact
            ? 'Точная версия найдена'
            : 'Точная версия не обнаружена'}
      </h3>
      {first ? (
        <p className="scan-package-history__first">
          Версия впервые обнаружена среди проверенных в этой выборке.
        </p>
      ) : null}
      {lookup.kind === 'unavailable' ? (
        <p>{gapReason[lookup.reason]}</p>
      ) : !exact && lookup.versions.length ? (
        <p>
          Обнаружены другие версии: <code>{lookup.versions.map(({ version }) => version).join(', ')}</code>
        </p>
      ) : null}
      <p className="scan-timeline__meta scan-package-history__identity">
        <span>
          Digest: <code>{entry.digest}</code>
        </span>
        <span>
          Платформа: <code>{source.platform}</code>
        </span>
      </p>
      <p className="scan-timeline__meta">
        {entry.date?.kind === 'checked' ? 'Время проверки (история): ' : 'Дата записи в истории: '}
        {entry.date ? <UtcTime iso={entry.date.iso} /> : 'недоступна'}
      </p>
      <p className="scan-timeline__meta">
        Дата SBOM: {lookup.kind === 'verified' ? <UtcTime iso={lookup.checkedAt} /> : 'недоступна'}
      </p>
      {canLink ? (
        <Link
          className="workbench-v2__text-link"
          to={exact ? `${report}${scanReportEvidenceHash({ kind: 'sbom', row: exact })}` : report}
          aria-label={
            exact
              ? `Открыть точную версию в SBOM: ${exact.name} ${exact.version}, проверка ${source.scanId}`
              : `Открыть полный отчёт: ${source.scanId}`
          }
        >
          {exact ? 'Открыть точную версию в SBOM' : 'Открыть полный отчёт'}
        </Link>
      ) : null}
    </li>
  );
}

export function ScanPackageHistory({
  entries,
  builds,
  repository,
  platform,
  hasOlder,
  unverified,
  transport,
  scope,
  demo,
}: {
  entries: readonly TimelineEntry[];
  builds: number;
  repository: string;
  platform: string;
  hasOlder: boolean;
  unverified: number;
  transport: ScanTransport;
  scope: readonly unknown[];
  demo: boolean;
}) {
  const id = useId();
  const client = useQueryClient();
  const active = useRef<QueryKey | null>(null);
  const [run, setRun] = useState<RunState | null>(null);
  const [invalid, setInvalid] = useState(false);
  const sample = useMemo(() => selectSample(entries, repository, platform), [entries, repository, platform]);
  const current = run?.sample === sample && run.transport === transport ? run : null;
  const pending = current?.kind === 'pending';

  const cancel = useCallback(() => {
    const key = active.current;
    active.current = null;
    if (key) void client.cancelQueries({ queryKey: key, exact: true });
  }, [client]);
  useLayoutEffect(() => cancel, [cancel, sample, transport]);

  function editQuery() {
    cancel();
    setInvalid(false);
    setRun(null);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (active.current || !sample.length) return;
    const form = new FormData(event.currentTarget);
    const query = parsePackageQuery(
      String(form.get('ecosystem') ?? ''),
      String(form.get('packageName') ?? ''),
      String(form.get('version') ?? ''),
    );
    if (!query) {
      setInvalid(true);
      return;
    }
    const key = [...scope, 'package-history', id];
    const context = { sample, transport };
    active.current = key;
    setInvalid(false);
    setRun({ ...context, kind: 'pending' });
    try {
      const lookups = await client.fetchQuery({
        queryKey: key,
        staleTime: 0,
        gcTime: 0,
        retry: false,
        networkMode: 'always',
        queryFn: ({ signal }) =>
          lookupSavedPackages(
            transport,
            sample.map(({ source }) => source),
            query,
            signal,
          ),
      });
      if (active.current !== key) return;
      const rows = sample.map((item, index) => {
        const lookup = lookups[index];
        const exact =
          lookup.kind === 'verified'
            ? lookup.versions.find(({ version }) => version === query.version)
            : undefined;
        return { ...item, lookup, exact };
      });
      setRun({ ...context, kind: 'done', query, rows });
    } catch (error) {
      if (active.current === key) setRun({ ...context, kind: 'failed', error });
    } finally {
      if (active.current === key) active.current = null;
    }
  }

  const first = current?.kind === 'done' ? current.rows.findIndex(({ exact }) => exact) : -1;
  const gaps =
    current?.kind === 'done' ? current.rows.filter(({ lookup }) => lookup.kind === 'unavailable').length : 0;

  return (
    <section className="scan-timeline__track scan-package-history" aria-labelledby={`${id}-heading`}>
      <header>
        <h2 id={`${id}-heading`}>История версии пакета</h2>
        <p className="scan-timeline__status">
          Только загруженная история выбранного репозитория и платформы: {sample.length} из {builds} digest.
          Берём до {PACKAGE_LOOKUP_LIMIT} самых недавних уникальных digest: по одной последней записи с
          итоговым статусом на каждый digest.
        </p>
        {builds > sample.length ? (
          <p className="scan-timeline__status">За пределами лимита: {builds - sample.length} digest.</p>
        ) : null}
        {hasOlder ? (
          <p className="scan-timeline__status">Незагруженные ранние страницы не входят в выборку.</p>
        ) : null}
        {unverified > 0 ? (
          <p className="scan-timeline__status">
            Во всей загруженной истории исключено записей без подтверждённой сборки: {unverified}.
          </p>
        ) : null}
      </header>
      <form
        className="scan-package-history__form"
        onChange={editQuery}
        onSubmit={(event) => void submit(event)}
      >
        <p id={`${id}-hint`} className="scan-timeline__status">
          Укажите имя и точную версию как в SBOM. Поиск читает только сохранённые отчёты.
        </p>
        <div className="scan-package-history__fields">
          <label>
            Экосистема
            <select name="ecosystem" defaultValue="" required>
              <option value="" disabled>
                Выберите экосистему
              </option>
              {REPORT_ECOSYSTEMS.map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </select>
          </label>
          <label>
            Имя пакета
            <input
              name="packageName"
              required
              autoComplete="off"
              spellCheck={false}
              aria-describedby={invalid ? `${id}-error` : `${id}-hint`}
            />
          </label>
          <label>
            Точная версия
            <input
              name="version"
              required
              autoComplete="off"
              spellCheck={false}
              aria-describedby={invalid ? `${id}-error` : `${id}-hint`}
            />
          </label>
        </div>
        {invalid ? (
          <Alert id={`${id}-error`} role="alert">
            Укажите имя (до 128 символов) и версию (до 80 символов) без пробелов внутри.
          </Alert>
        ) : null}
        <Button type="submit" variant="secondary" aria-disabled={pending || undefined}>
          Найти версию
        </Button>
        <p className="scan-timeline__status" role="status" aria-atomic="true">
          {pending
            ? 'Проверяем сохранённые SBOM…'
            : current?.kind === 'done'
              ? `Достоверных SBOM: ${current.rows.length - gaps} из ${current.rows.length}. Пробелов: ${gaps}.`
              : run && !current
                ? 'Выбор или загруженная история изменились. Запустите поиск заново.'
                : ''}
        </p>
        {current?.kind === 'failed' ? (
          <Alert role="alert" tone="warning">
            {current.error instanceof ScanAccessError
              ? current.error.status === 401
                ? 'Сессия больше не действует. Войдите заново, чтобы проверить сохранённые SBOM.'
                : 'Сохранённые отчёты недоступны этому аккаунту.'
              : 'Не удалось проверить сохранённые SBOM. Запустите поиск ещё раз.'}
          </Alert>
        ) : null}
      </form>
      {current?.kind === 'done' ? (
        <div className="scan-package-history__results">
          <p>
            Результаты для{' '}
            <code>
              {current.query.name} {current.query.version}
            </code>{' '}
            ({current.query.ecosystem})
          </p>
          <p className="scan-timeline__status">
            От старых к новым по порядку записей в хронологии, а не по дате SBOM. По этой выборке нельзя
            определить, когда версия появилась в образе.
          </p>
          <ol className="scan-timeline__entries" role="list" aria-label="Версия пакета по сборкам">
            {current.rows.map((row, index) => (
              <HistoryRecord key={row.entry.scanId} row={row} first={index === first} demo={demo} />
            ))}
          </ol>
        </div>
      ) : null}
    </section>
  );
}
