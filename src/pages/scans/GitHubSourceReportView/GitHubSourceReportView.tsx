import { useId, useLayoutEffect, useMemo, useRef, useState, type Key, type ReactNode, type Ref } from 'react';
import { toast } from 'sonner';
import { gitHubStaticAdvice, gitHubVulnerabilityAdvice } from '@/features/scans/report/model/findingAdvice';
import { FindingAdviceDetails } from '@/features/scans/report/ui/FindingAdviceDetails/FindingAdviceDetails';
import {
  downloadGitHubReport,
  githubAdvisoryReference,
  type GitHubStaticCheck,
} from '@/shared/api/scans/githubReportExport';
import type { GitHubSourceReport } from '@/shared/api/scans/githubScanTransport';
import { Button } from '@/shared/ui/actions/Button';
import { ScanSelect } from '@/shared/ui/fields/ScanSelect';
import './github-source-report.css';

type Advisory = GitHubSourceReport['vulnerabilities']['findings'][number];
type IndexedAdvisory = { item: Advisory; originalIndex: number };
type Severity = Advisory['severity'];
type CheckOutcome = GitHubSourceReport['dependencies']['outcome'];
type AdvisoryFilters = { search: string; severity: Severity | ''; packageName: string };
export type FindingReveal = { index: number; check?: GitHubStaticCheck };
type AdvisoryView = { filters: AdvisoryFilters; page: number; lastReveal: FindingReveal | null };

const severityLabels = {
  CRITICAL: 'Критические',
  HIGH: 'Высокие',
  MEDIUM: 'Средние',
  LOW: 'Низкие',
  UNKNOWN: 'Неизвестные',
} as const satisfies Record<Severity, string>;
const severityOrder = Object.keys(severityLabels) as Severity[];
const severityOptions = [
  { value: '', label: 'Все уровни' },
  ...severityOrder.map((value) => ({ value, label: severityLabels[value] })),
];
const emptyFilters: AdvisoryFilters = { search: '', severity: '', packageName: '' };
const PAGE_SIZE = 20;
const dateFormat = new Intl.DateTimeFormat('ru', { dateStyle: 'medium', timeStyle: 'short' });

function checkMessage(outcome: CheckOutcome, count: number) {
  switch (outcome) {
    case 'checked':
      return `Найдено: ${count}`;
    case 'partial':
      return count > 0 ? `Частично · найдено: ${count}` : 'Частично · итог неизвестен';
    case 'unsupported':
      return 'Не поддерживается';
    case 'failed':
      return 'Проверка не выполнена';
  }
}

function matchesSearch(query: string, ...fields: (string | null)[]) {
  return query === '' || fields.some((value) => value?.toLowerCase().includes(query));
}

function ReportTime({ value }: { value: string }) {
  return <time dateTime={value}>{dateFormat.format(new Date(value))}</time>;
}

function ReportRows<T>({
  rows,
  label,
  pageIndex,
  onPageChange,
  rowKey,
  renderRow,
}: {
  rows: readonly T[];
  label: string;
  pageIndex: number;
  onPageChange: (page: number) => void;
  rowKey?: (item: T) => Key;
  renderRow: (item: T, index: number) => ReactNode;
}) {
  const previousButton = useRef<HTMLButtonElement>(null);
  const nextButton = useRef<HTMLButtonElement>(null);
  const pendingFocus = useRef<{ trigger: HTMLButtonElement; target: HTMLButtonElement } | null>(null);

  useLayoutEffect(() => {
    const transfer = pendingFocus.current;
    pendingFocus.current = null;
    if (!transfer?.trigger.disabled) return;
    const { activeElement, body } = transfer.trigger.ownerDocument;
    if (activeElement === body || activeElement === transfer.trigger) transfer.target.focus();
  }, [pageIndex]);

  if (rows.length === 0) return <p role="status">Ничего не найдено.</p>;

  const pageCount = Math.ceil(rows.length / PAGE_SIZE);
  const page = Math.min(pageIndex, pageCount - 1);
  const start = page * PAGE_SIZE;
  const end = Math.min(start + PAGE_SIZE, rows.length);

  function goToPage(nextPage: number, trigger: HTMLButtonElement) {
    const first = nextPage === 0;
    const last = nextPage === pageCount - 1;
    // At either boundary the active button becomes disabled; wait for its counterpart to be enabled.
    if ((first || last) && trigger.ownerDocument.activeElement === trigger) {
      const target = first ? nextButton.current : previousButton.current;
      if (target) pendingFocus.current = { trigger, target };
    }
    onPageChange(nextPage);
  }

  return (
    <div className="github-source-report__list">
      <p className={pageCount > 1 ? 'github-source-report__muted' : 'sr-only'} role="status">
        {pageCount > 1 ? `${start + 1}–${end} из ${rows.length}` : `Найдено: ${rows.length}`}
      </p>
      <ul className="github-source-report__rows" aria-label={label}>
        {rows.slice(start, end).map((item, offset) => (
          <li key={rowKey?.(item) ?? start + offset}>{renderRow(item, start + offset)}</li>
        ))}
      </ul>
      {pageCount > 1 ? (
        <nav className="github-source-report__actions" aria-label={`Страницы: ${label}`}>
          <Button
            ref={previousButton}
            type="button"
            variant="secondary"
            disabled={page === 0}
            onClick={(event) => goToPage(page - 1, event.currentTarget)}
          >
            Назад
          </Button>
          <span>
            Страница {page + 1} из {pageCount}
          </span>
          <Button
            ref={nextButton}
            type="button"
            variant="secondary"
            disabled={page + 1 === pageCount}
            onClick={(event) => goToPage(page + 1, event.currentTarget)}
          >
            Далее
          </Button>
        </nav>
      ) : null}
    </div>
  );
}

function ReportCoverage({ report }: { report: GitHubSourceReport }) {
  const headingId = useId();
  const { dependencies, vulnerabilities, secrets, configuration } = report;
  const checks: { label: string; outcome: CheckOutcome; count: number; detail?: ReactNode }[] = [
    { label: 'Зависимости JavaScript', outcome: dependencies.outcome, count: dependencies.packages.length },
    {
      label: 'Уязвимости',
      outcome: vulnerabilities.outcome,
      count: vulnerabilities.findings.length,
      detail: vulnerabilities.dbUpdatedAt ? (
        <>
          База обновлена: <ReportTime value={vulnerabilities.dbUpdatedAt} />
        </>
      ) : null,
    },
    {
      label: 'Возможные секреты',
      outcome: secrets.outcome,
      count: secrets.findings.length,
      detail: secrets.inspectedFiles > 0 ? `Проверено файлов: ${secrets.inspectedFiles}` : null,
    },
    {
      label: 'Конфигурация (Dockerfile и Compose)',
      outcome: configuration.outcome,
      count: configuration.findings.length,
      detail: configuration.inspectedFiles > 0 ? `Проверено файлов: ${configuration.inspectedFiles}` : null,
    },
  ];

  return (
    <section className="github-source-report__panel" aria-labelledby={headingId}>
      <h3 id={headingId}>Охват проверки</h3>
      <dl className="github-source-report__file-counts">
        <div>
          <dt>Файлов в архиве</dt>
          <dd>{report.trackedFiles}</dd>
        </div>
        <div>
          <dt>Доступно для анализа</dt>
          <dd>{report.inspectedFiles}</dd>
        </div>
        <div>
          <dt>Пропущено</dt>
          <dd>{report.omittedFiles}</dd>
        </div>
      </dl>
      <dl className="github-source-report__coverage">
        {checks.map(({ label, outcome, count, detail }) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd data-outcome={outcome}>
              {checkMessage(outcome, count)}
              {detail ? <small>{detail}</small> : null}
            </dd>
          </div>
        ))}
      </dl>
      <p className="github-source-report__muted">
        Дата проверки: <ReportTime value={report.checkedAt} />
      </p>
      <details>
        <summary>SHA-256 архива</summary>
        <code>{report.archiveSha256}</code>
      </details>
    </section>
  );
}

function AdvisoryRow({
  item,
  commitUrl,
  focusRef,
}: {
  item: Advisory;
  commitUrl: string;
  focusRef?: Ref<HTMLDivElement>;
}) {
  const reference = githubAdvisoryReference(item.id);
  const fix = item.fixedVersions?.join(', ') ?? item.fixedVersion;
  const advice = gitHubVulnerabilityAdvice(item, commitUrl);
  return (
    <div className="github-source-report__advisory" tabIndex={-1} ref={focusRef}>
      <div className="github-source-report__row-heading">
        {reference ? (
          <a href={reference.url} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">
            {reference.id}
          </a>
        ) : (
          <strong>Идентификатор недоступен</strong>
        )}
        <span className="github-source-report__severity-label" data-severity={item.severity}>
          {severityLabels[item.severity]}
        </span>
      </div>
      <div className="github-source-report__row-heading">
        <code>
          {item.packageName}@{item.installedVersion}
        </code>
        {fix === null ? (
          <span className="github-source-report__muted">Версия с исправлением не указана</span>
        ) : (
          <span>
            Версия по данным сканера: <code>{fix}</code>
          </span>
        )}
      </div>
      {item.summary ? <p className="github-source-report__muted">{item.summary}</p> : null}
      <FindingAdviceDetails advice={{ ...advice, links: [] }} />
    </div>
  );
}

function Dependencies({ result }: { result: GitHubSourceReport['dependencies'] }) {
  const headingId = useId();
  const [{ search, page }, setView] = useState({ search: '', page: 0 });
  const query = search.trim().toLowerCase();
  const rows = useMemo(
    () =>
      result.packages.filter((item) => matchesSearch(query, `${item.name}@${item.version}`, item.manifest)),
    [query, result.packages],
  );
  if (result.lockfiles.length === 0 && result.packages.length === 0) return null;

  return (
    <section className="github-source-report__panel" aria-labelledby={headingId}>
      <h3 id={headingId}>Зависимости</h3>
      {result.lockfiles.length > 0 ? (
        <details>
          <summary>Lock-файлы: {result.lockfiles.length}</summary>
          <ul className="github-source-report__lockfiles">
            {result.lockfiles.map((file) => (
              <li key={file}>
                <code>{file}</code>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
      {result.packages.length > 0 ? (
        <>
          <label className="github-source-report__field">
            Поиск по пакетам
            <input
              type="search"
              placeholder="Название, версия или lock-файл"
              value={search}
              onChange={(event) => setView({ search: event.target.value, page: 0 })}
            />
          </label>
          <ReportRows
            rows={rows}
            label="Пакеты"
            pageIndex={page}
            onPageChange={(nextPage) => setView((current) => ({ ...current, page: nextPage }))}
            renderRow={(item) => (
              <>
                <code>
                  {item.name}@{item.version}
                </code>
                <p className="github-source-report__muted">
                  Lock-файл: <code>{item.manifest}</code>
                </p>
              </>
            )}
          />
        </>
      ) : null}
    </section>
  );
}

function StaticFindings({
  report,
  check,
  reveal,
}: {
  report: GitHubSourceReport;
  check: GitHubStaticCheck;
  reveal: FindingReveal | null;
}) {
  const headingId = useId();
  const [view, setView] = useState<{ page: number; lastReveal: FindingReveal | null }>({
    page: 0,
    lastReveal: null,
  });
  const target = useRef<HTMLDivElement>(null);
  const result = report[check];
  if (reveal !== view.lastReveal) {
    setView({
      lastReveal: reveal,
      page: reveal && result.findings[reveal.index] ? Math.floor(reveal.index / PAGE_SIZE) : view.page,
    });
  }
  useLayoutEffect(() => {
    if (reveal) target.current?.focus();
  }, [reveal]);
  const isSecretCheck = check === 'secrets';
  if (result.findings.length === 0) return null;

  return (
    <section className="github-source-report__panel" aria-labelledby={headingId}>
      <h3 id={headingId}>{isSecretCheck ? 'Возможные секреты' : 'Конфигурация'}</h3>
      {isSecretCheck ? (
        <details>
          <summary>Что проверено</summary>
          <p>Проверялся формат ключей. Их действительность не проверялась.</p>
        </details>
      ) : null}
      <ReportRows
        rows={result.findings}
        label={isSecretCheck ? 'Возможные секреты' : 'Находки конфигурации'}
        pageIndex={view.page}
        onPageChange={(page) => setView((current) => ({ ...current, page }))}
        renderRow={(item, index) => {
          const advice = gitHubStaticAdvice(check, item);
          return (
            <div
              className="github-source-report__static"
              tabIndex={-1}
              ref={reveal?.index === index ? target : undefined}
            >
              <strong>{advice.title}</strong>
              <FindingAdviceDetails advice={advice} />
            </div>
          );
        }}
      />
    </section>
  );
}

function ReportExports({ report, pdfAction }: { report: GitHubSourceReport; pdfAction?: ReactNode }) {
  const headingId = useId();

  function download(format: Parameters<typeof downloadGitHubReport>[1]) {
    try {
      downloadGitHubReport(report, format);
    } catch {
      toast.error('Не удалось скачать файл.', { id: 'github-report-export' });
    }
  }

  return (
    <section className="github-source-report__panel" aria-labelledby={headingId}>
      <h3 id={headingId}>Экспорт</h3>
      <div className="github-source-report__actions">
        {pdfAction}
        <Button type="button" variant="secondary" onClick={() => download('cyclonedx')}>
          Список пакетов (CycloneDX)
        </Button>
        <Button type="button" variant="secondary" onClick={() => download('sarif')}>
          Находки (SARIF)
        </Button>
      </div>
    </section>
  );
}

export function GitHubSourceReportView({
  report,
  revealFinding = null,
  pdfAction,
}: {
  report: GitHubSourceReport;
  revealFinding?: FindingReveal | null;
  pdfAction?: ReactNode;
}) {
  const headingId = useId();
  const overviewId = useId();
  const advisoriesId = useId();
  const severityId = useId();
  const advisoryHeading = useRef<HTMLHeadingElement>(null);
  const revealedRow = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<AdvisoryView>({ filters: emptyFilters, page: 0, lastReveal: null });
  const { filters, page } = view;
  const { vulnerabilities } = report;
  const bySeverity = useMemo(() => {
    const groups: Record<Severity, IndexedAdvisory[]> = {
      CRITICAL: [],
      HIGH: [],
      MEDIUM: [],
      LOW: [],
      UNKNOWN: [],
    };
    vulnerabilities.findings.forEach((item, originalIndex) => {
      groups[item.severity].push({ item, originalIndex });
    });
    return groups;
  }, [vulnerabilities.findings]);
  const ranked = useMemo(() => severityOrder.flatMap((level) => bySeverity[level]), [bySeverity]);

  // A new signal is a single navigation action, even when it targets the same stored index again.
  if (revealFinding !== view.lastReveal) {
    const position = revealFinding?.check
      ? -1
      : ranked.findIndex(({ originalIndex }) => originalIndex === revealFinding?.index);
    setView(
      position < 0
        ? { ...view, lastReveal: revealFinding }
        : { filters: emptyFilters, page: Math.floor(position / PAGE_SIZE), lastReveal: revealFinding },
    );
  }

  useLayoutEffect(() => {
    if (revealFinding && !revealFinding.check) revealedRow.current?.focus();
  }, [revealFinding]);

  const search = filters.search.trim().toLowerCase();
  const packageName = filters.packageName.trim().toLowerCase();
  const { severity } = filters;
  const rows = useMemo(() => {
    const candidates = severity === '' ? ranked : bySeverity[severity];
    return candidates.filter(
      ({ item }) =>
        matchesSearch(packageName, item.packageName) &&
        matchesSearch(
          search,
          item.id,
          `${item.packageName}@${item.installedVersion}`,
          item.fixedVersions?.join(', ') ?? item.fixedVersion,
          item.manifest,
        ),
    );
  }, [bySeverity, packageName, ranked, search, severity]);
  const hasAdvisories = vulnerabilities.findings.length > 0;
  const checkedAdvisories = vulnerabilities.outcome === 'checked';

  function changeFilters(next: AdvisoryFilters) {
    setView((previous) => ({ ...previous, filters: next, page: 0 }));
  }

  function openAdvisories(severity: Severity | '') {
    changeFilters({ ...emptyFilters, severity });
    advisoryHeading.current?.focus();
  }

  return (
    <section className="github-source-report" aria-labelledby={headingId}>
      <h2 id={headingId}>Результаты проверки</h2>
      <div className="github-source-report__overview" data-severity-panel={hasAdvisories || undefined}>
        <ReportCoverage report={report} />
        {hasAdvisories ? (
          <section className="github-source-report__panel" aria-labelledby={overviewId}>
            <h3 id={overviewId}>Уязвимости по серьёзности</h3>
            <div className="github-source-report__severity-counts">
              {severityOrder.map((level) => {
                const count = bySeverity[level].length;
                return count > 0 ? (
                  <Button
                    key={level}
                    type="button"
                    variant="secondary"
                    data-severity={level}
                    aria-controls={advisoriesId}
                    onClick={() => openAdvisories(level)}
                  >
                    <strong>{count}</strong> {severityLabels[level]}
                  </Button>
                ) : (
                  <span key={level} className="github-source-report__empty-severity">
                    <strong>{checkedAdvisories ? 0 : '—'}</strong> {severityLabels[level]}
                  </span>
                );
              })}
            </div>
            <Button
              type="button"
              variant="secondary"
              aria-controls={advisoriesId}
              onClick={() => openAdvisories('')}
            >
              Все уязвимости
            </Button>
          </section>
        ) : null}
        <ReportExports report={report} pdfAction={pdfAction} />
      </div>
      {hasAdvisories ? (
        <section
          id={advisoriesId}
          className="github-source-report__panel"
          aria-labelledby={`${advisoriesId}-heading`}
        >
          <h3 id={`${advisoriesId}-heading`} ref={advisoryHeading} tabIndex={-1}>
            Уязвимости зависимостей
          </h3>
          <div className="github-source-report__filters">
            <label className="github-source-report__field">
              Поиск по уязвимостям
              <input
                type="search"
                placeholder="CVE, GHSA или lock-файл"
                value={filters.search}
                onChange={(event) => changeFilters({ ...filters, search: event.target.value })}
              />
            </label>
            <div className="github-source-report__field">
              <label htmlFor={severityId}>Серьёзность</label>
              <ScanSelect
                id={severityId}
                value={severity}
                options={severityOptions}
                onValueChange={(value) =>
                  changeFilters({ ...filters, severity: value as AdvisoryFilters['severity'] })
                }
              />
            </div>
            <label className="github-source-report__field">
              Название пакета
              <input
                type="search"
                placeholder="Например, lodash"
                value={filters.packageName}
                onChange={(event) => changeFilters({ ...filters, packageName: event.target.value })}
              />
            </label>
          </div>
          <ReportRows
            rows={rows}
            label="Уязвимости"
            pageIndex={page}
            onPageChange={(nextPage) => setView((previous) => ({ ...previous, page: nextPage }))}
            rowKey={({ originalIndex }) => originalIndex}
            renderRow={({ item, originalIndex }) => (
              <AdvisoryRow
                item={item}
                commitUrl={report.commitUrl}
                focusRef={originalIndex === revealFinding?.index ? revealedRow : undefined}
              />
            )}
          />
        </section>
      ) : null}
      <StaticFindings
        report={report}
        check="secrets"
        reveal={revealFinding?.check === 'secrets' ? revealFinding : null}
      />
      <StaticFindings
        report={report}
        check="configuration"
        reveal={revealFinding?.check === 'configuration' ? revealFinding : null}
      />
      <Dependencies result={report.dependencies} />
    </section>
  );
}
