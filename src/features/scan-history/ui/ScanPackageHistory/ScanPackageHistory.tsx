import { useId, useMemo, useState, type FormEvent } from 'react';
import { WorkbenchLink } from '@/shared/ui/actions/WorkbenchLink';
import { ScanAccessError } from '@/shared/api/scans/httpScanTransport';
import type { ScanTransport } from '@/shared/api/scans/scanTransport';
import { InlineStatus } from '@/shared/ui/feedback/InlineStatus';
import { Alert } from '@/shared/ui/feedback/Alert';
import { Button } from '@/shared/ui/actions/Button';
import { EcosystemSelect } from '@/features/saved-package-lookup/ecosystem-select';
import { scanReportEvidenceHash } from '@/features/saved-report/evidence';
import { formatScanTime } from '@/features/scans/scanDisplay';
import { selectPackageHistorySample, type PackageRecord } from '../../model/packageHistorySample';
import type { TimelineEntry } from '../../model/scanTimeline';
import { usePackageHistoryLookup, type PackageHistoryRun } from '../../model/usePackageHistoryLookup';
import './scan-package-history.css';

const gapReason = {
  'not-checked': 'У последней записи нет подтверждённого результата SBOM.',
  'not-found': 'Сохранённая проверка или её SBOM недоступны.',
  unconfirmed: 'Не удалось подтвердить сборку или загрузить полный SBOM.',
} as const;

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
        {entry.date ? <time dateTime={entry.date.iso}>{formatScanTime(entry.date.iso)}</time> : 'недоступна'}
      </p>
      <p className="scan-timeline__meta">
        Дата SBOM:{' '}
        {lookup.kind === 'verified' ? (
          <time dateTime={lookup.checkedAt}>{formatScanTime(lookup.checkedAt)}</time>
        ) : (
          'недоступна'
        )}
      </p>
      {canLink ? (
        <WorkbenchLink
          to={exact ? `${report}${scanReportEvidenceHash({ kind: 'sbom', row: exact })}` : report}
          aria-label={
            exact
              ? `Открыть точную версию в SBOM: ${exact.name} ${exact.version}, проверка ${source.scanId}`
              : `Открыть полный отчёт: ${source.scanId}`
          }
        >
          {exact ? 'Открыть точную версию в SBOM' : 'Открыть полный отчёт'}
        </WorkbenchLink>
      ) : null}
    </li>
  );
}

type PackageHistoryInfo = {
  builds: number;
  hasOlder: boolean;
  unverified: number;
  demo: boolean;
};

export function ScanPackageHistory({
  entries,
  repository,
  platform,
  transport,
  scope,
  ...info
}: PackageHistoryInfo & {
  entries: readonly TimelineEntry[];
  repository: string;
  platform: string;
  transport: ScanTransport;
  scope: readonly unknown[];
}) {
  const id = useId();
  const sample = useMemo(
    () => selectPackageHistorySample(entries, repository, platform),
    [entries, repository, platform],
  );
  const lookup = usePackageHistoryLookup(sample, transport, scope, id);

  return <ScanPackageHistoryView {...info} id={id} sampleSize={sample.length} {...lookup} />;
}

function ScanPackageHistoryView({
  id,
  sampleSize,
  builds,
  hasOlder,
  unverified,
  demo,
  current,
  stale,
  submit,
  draft,
  onDraftChange,
}: PackageHistoryInfo & {
  id: string;
  sampleSize: number;
  current: PackageHistoryRun | null;
  stale: boolean;
  submit: (event: FormEvent<HTMLFormElement>) => Promise<void>;
  draft: { ecosystem: string; name: string; version: string };
  onDraftChange: (change: Partial<{ ecosystem: string; name: string; version: string }>) => void;
}) {
  const pending = current?.kind === 'pending';
  const [submitted, setSubmitted] = useState(false);
  const nameError = submitted && fieldError(draft.name, 128, 'имя пакета');
  const versionError = submitted && fieldError(draft.version, 80, 'точную версию');
  const first = current?.kind === 'done' ? current.rows.findIndex(({ exact }) => exact) : -1;
  const gaps =
    current?.kind === 'done' ? current.rows.filter(({ lookup }) => lookup.kind === 'unavailable').length : 0;

  return (
    <section className="scan-timeline__track scan-package-history" aria-labelledby={`${id}-heading`}>
      <header>
        <h2 id={`${id}-heading`}>История версии пакета</h2>
        {builds > sampleSize || hasOlder || unverified > 0 ? (
          <p className="scan-timeline__status">Выборка неполная · Сборок: {sampleSize}</p>
        ) : null}
      </header>
      <form
        className="scan-package-history__form"
        onSubmit={(event) => {
          setSubmitted(true);
          void submit(event);
        }}
      >
        <p id={`${id}-hint`} className="scan-timeline__status">
          Укажите имя и точную версию как в SBOM. Поиск читает только сохранённые отчёты.
        </p>
        <div className="scan-package-history__fields">
          <label>
            Экосистема
            <EcosystemSelect
              placeholder="Выберите экосистему"
              value={draft.ecosystem}
              onChange={(ecosystem) => onDraftChange({ ecosystem })}
            />
          </label>
          <div className="scan-package-history__field">
            <label htmlFor={`${id}-name`}>Имя пакета</label>
            <input
              id={`${id}-name`}
              name="packageName"
              value={draft.name}
              onChange={(event) => onDraftChange({ name: event.currentTarget.value })}
              required
              autoComplete="off"
              spellCheck={false}
              aria-invalid={nameError ? true : undefined}
              aria-describedby={nameError ? `${id}-name-error` : `${id}-hint`}
            />
            {nameError ? (
              <span id={`${id}-name-error`} role="alert">
                {nameError}
              </span>
            ) : null}
          </div>
          <div className="scan-package-history__field">
            <label htmlFor={`${id}-version`}>Точная версия</label>
            <input
              id={`${id}-version`}
              name="version"
              value={draft.version}
              onChange={(event) => onDraftChange({ version: event.currentTarget.value })}
              required
              autoComplete="off"
              spellCheck={false}
              aria-invalid={versionError ? true : undefined}
              aria-describedby={versionError ? `${id}-version-error` : `${id}-hint`}
            />
            {versionError ? (
              <span id={`${id}-version-error`} role="alert">
                {versionError}
              </span>
            ) : null}
          </div>
        </div>
        <Button type="submit" variant="secondary" aria-disabled={pending || undefined}>
          Найти версию
        </Button>
        <InlineStatus className="scan-timeline__status">
          {pending
            ? 'Проверяем сохранённые SBOM…'
            : current?.kind === 'done'
              ? `Достоверных SBOM: ${current.rows.length - gaps} из ${current.rows.length}.`
              : current?.kind === 'interrupted'
                ? 'Поиск прерван. Запустите поиск заново.'
                : stale
                  ? 'Выбор или загруженная история изменились. Запустите поиск заново.'
                  : ''}
        </InlineStatus>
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

function fieldError(input: string, limit: number, label: string) {
  const value = input.trim();

  if (!value) {
    return `Укажите ${label}.`;
  }

  if (value.length > limit) {
    return `Сократите ${label} до ${limit} символов.`;
  }

  if (/\s/u.test(value)) {
    return `Укажите ${label} без пробелов внутри.`;
  }

  return Array.from(value).some((char) => char < ' ' || char === '\u007f')
    ? 'Уберите непечатаемые символы.'
    : null;
}
