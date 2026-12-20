import {
  useCallback,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type Key,
  type ReactNode,
  type Ref,
} from 'react';
import { useInRouterContext, useLocation } from 'react-router-dom';
import * as Tabs from '@radix-ui/react-tabs';
import { toast } from 'sonner';
import { formatScanTime } from '@/features/scans/scanDisplay';
import { gitHubStaticAdvice, gitHubVulnerabilityAdvice } from '@/features/scans/report/model/findingAdvice';
import { FindingAdviceDetails } from '@/features/scans/report/ui/FindingAdviceDetails/FindingAdviceDetails';
import {
  downloadGitHubReport,
  githubAdvisoryReference,
  type GitHubStaticCheck,
} from '@/shared/api/scans/githubReportExport';
import type { GitHubSourceReport } from '@/shared/api/scans/githubScanTransport';
import { Button } from '@/shared/ui/actions/Button';
import { ScanSelect, ScanSelectVisibility } from '@/shared/ui/fields/ScanSelect';
import { advisorySummaryForDisplay } from '@/shared/utils/advisorySummaryForDisplay';
import { GITHUB_ADVISORY_SEVERITY_ORDER, rankGitHubAdvisories } from '../githubAdvisoryOrder';
import { GitHubArchiveCheck } from '../GitHubArchiveCheck/GitHubArchiveCheck';
import './github-source-report.css';

type Advisory = GitHubSourceReport['vulnerabilities']['findings'][number];
type IndexedAdvisory = { item: Advisory; originalIndex: number };
type Severity = Advisory['severity'];
type CheckOutcome = GitHubSourceReport['dependencies']['outcome'];
type StaticResult = GitHubSourceReport['secrets'];
export type AdvisoryFilters = { search: string; severity: Severity | ''; packageName: string };
export type FindingReveal = { index: number; check?: GitHubStaticCheck };

type StageTab = 'summary' | 'dependencies' | 'vulnerabilities' | 'secrets' | 'configuration';
export type GitHubReportVisit = {
  filters: AdvisoryFilters;
  page: number;
  activeTab: StageTab;
  dependencies: { search: string; page: number };
  secrets: number;
  configuration: number;
};

const severityLabels = {
  CRITICAL: 'Критические',
  HIGH: 'Высокие',
  MEDIUM: 'Средние',
  LOW: 'Низкие',
  UNKNOWN: 'Неизвестные',
} as const satisfies Record<Severity, string>;
const severityOrder = GITHUB_ADVISORY_SEVERITY_ORDER;
const severityOptions = [
  { value: '', label: 'Все уровни' },
  ...severityOrder.map((value) => ({ value, label: severityLabels[value] })),
];
const emptyFilters: AdvisoryFilters = { search: '', severity: '', packageName: '' };
const PAGE_SIZE = 20;
const coverageId = 'github-report-coverage';
const dependenciesHeadingId = 'github-report-dependencies';
const vulnerabilitiesHeadingId = 'github-report-vulnerabilities';
const secretsHeadingId = 'github-report-secrets';
const configurationHeadingId = 'github-report-configuration';
const stageHeadingIds: Record<StageTab, string> = {
  summary: coverageId,
  dependencies: dependenciesHeadingId,
  vulnerabilities: vulnerabilitiesHeadingId,
  secrets: secretsHeadingId,
  configuration: configurationHeadingId,
};
const fragmentTabs: Record<string, StageTab> = {
  [coverageId]: 'summary',
  [dependenciesHeadingId]: 'dependencies',
  [vulnerabilitiesHeadingId]: 'vulnerabilities',
  [secretsHeadingId]: 'secrets',
  [configurationHeadingId]: 'configuration',
};
const tabLabels: Record<StageTab, string> = {
  summary: 'Сводка',
  dependencies: 'Зависимости',
  vulnerabilities: 'Уязвимости',
  secrets: 'Секреты',
  configuration: 'Конфигурация',
};

function checkMessage(outcome: CheckOutcome, count: number) {
  switch (outcome) {
    case 'checked':
      return `Найдено: ${count}`;
    case 'partial':
      return count > 0 ? `Частично · в отчёте: ${count}` : 'Частично · итог неизвестен';
    case 'unsupported':
      return 'Не поддерживается';
    case 'failed':
      return 'Проверка не выполнена';
  }
}

function staticOutcomeMessage(result: StaticResult) {
  switch (result.outcome) {
    case 'checked':
      return `Найдено: ${result.findings.length}`;
    case 'failed':
      return 'Проверка не выполнена';
    case 'unsupported':
      return 'Не поддерживается';
    case 'partial':
      if (result.inspectedFiles === 0) {
        return 'Частично · проверенных файлов нет';
      }

      if (result.findingsComplete === true) {
        return result.findings.length > 0
          ? `Частично · в проверенных файлах найдено: ${result.findings.length}`
          : 'Частично · в проверенных файлах совпадений нет';
      }

      if (result.findingsComplete === false) {
        return result.findings.length > 0
          ? `Частично · сохранено находок: ${result.findings.length} (список обрезан)`
          : 'Частично · результат проверенной части не сохранён';
      }

      return result.findings.length > 0
        ? `Частично · в отчёте: ${result.findings.length}`
        : 'Частично · итог проверенной части не сохранён';
  }
}

function matchesSearch(query: string, ...fields: (string | null)[]) {
  return query === '' || fields.some((value) => value?.toLowerCase().includes(query));
}

function ReportTime({ value }: { value: string }) {
  return <time dateTime={value}>{formatScanTime(value)}</time>;
}

function ReportRows<T>({
  rows,
  label,
  pageIndex,
  onPageChange,
  rowKey,
  renderRow,
  partial = false,
  resetFilters,
}: {
  rows: readonly T[];
  label: string;
  pageIndex: number;
  onPageChange: (page: number) => void;
  rowKey?: (item: T) => Key;
  renderRow: (item: T, index: number) => ReactNode;
  partial?: boolean;
  resetFilters?: () => void;
}) {
  const rowsRef = useRef<HTMLUListElement>(null);
  const countRef = useRef<HTMLParagraphElement>(null);
  const countId = useId();
  const pendingFocus = useRef<HTMLButtonElement | null>(null);

  useLayoutEffect(() => {
    const trigger = pendingFocus.current;
    pendingFocus.current = null;

    if (trigger) {
      const { activeElement, body } = trigger.ownerDocument;

      if (activeElement === body || activeElement === trigger) {
        rowsRef.current?.focus({ preventScroll: true });
      }

      countRef.current?.scrollIntoView?.({ block: 'start' });
    }
  }, [pageIndex]);

  if (rows.length === 0) {
    return (
      <div className="github-source-report__empty">
        <img src="/art/empty-tray.svg" alt="" width={100} height={74} />
        <p role="status">{partial ? 'Частично · ' : ''}По фильтрам ничего не найдено</p>
        {resetFilters ? (
          <Button type="button" variant="secondary" onClick={resetFilters}>
            Сбросить фильтры
          </Button>
        ) : null}
      </div>
    );
  }

  const pageCount = Math.ceil(rows.length / PAGE_SIZE);
  const page = Math.min(pageIndex, pageCount - 1);
  const start = page * PAGE_SIZE;
  const end = Math.min(start + PAGE_SIZE, rows.length);

  function goToPage(nextPage: number, trigger: HTMLButtonElement) {
    pendingFocus.current = trigger;
    onPageChange(nextPage);
  }

  return (
    <div className="github-source-report__list">
      <p
        id={countId}
        ref={countRef}
        className={pageCount > 1 || partial ? 'github-source-report__muted' : 'sr-only'}
        role="status"
      >
        {partial ? 'Частично · в отчёте: ' : null}
        {pageCount > 1
          ? `${start + 1}–${end} из ${rows.length}`
          : partial
            ? rows.length
            : `Найдено: ${rows.length}`}
      </p>
      <ul
        className="github-source-report__rows"
        ref={rowsRef}
        tabIndex={-1}
        role="list"
        aria-label={label}
        aria-describedby={partial || pageCount > 1 ? countId : undefined}
      >
        {rows.slice(start, end).map((item, offset) => (
          <li key={rowKey?.(item) ?? start + offset}>{renderRow(item, start + offset)}</li>
        ))}
      </ul>
      {pageCount > 1 ? (
        <nav className="github-source-report__actions" aria-label={`Страницы: ${label}`}>
          <Button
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

const archiveOmissionReasons = [
  {
    key: 'nonRegular',
    label: 'Ссылки и другие нестандартные записи',
    hint: 'Записи архива, не являющиеся обычными файлами.',
  },
  {
    key: 'excludedDirectory',
    label: 'Файлы в исключённых каталогах',
    hint: 'Например, node_modules, dist, build, vendor.',
  },
  {
    key: 'unsupportedText',
    label: 'Двоичные или неподдерживаемый текст',
    hint: 'Не UTF-8 или управляющие байты.',
  },
  {
    key: 'perFileLimit',
    label: 'Превышен размер файла',
    hint: 'Больше 256 КБ; для lock-файлов — больше 2 МБ.',
  },
  {
    key: 'totalTextLimit',
    label: 'Превышен общий объём текста',
    hint: 'Общий лимит 16 МБ после приоритетного отбора.',
  },
] as const;

type CoverageReason = { key: string; label: string; count: number; hint?: string };

function CoverageReasonList({ label, items }: { label: string; items: CoverageReason[] }) {
  const visible = items.filter(({ count }) => count > 0);

  if (visible.length === 0) {
    return null;
  }

  return (
    <ul className="github-source-report__reasons" aria-label={label}>
      {visible.map(({ key, label: reasonLabel, count, hint }) => (
        <li key={key}>
          <strong>
            {reasonLabel}: {count}
          </strong>
          {hint ? <small>{hint}</small> : null}
        </li>
      ))}
    </ul>
  );
}

function coverageReasonText(items: CoverageReason[]) {
  return items
    .filter(({ count }) => count > 0)
    .map(({ label, count }) => `${label}: ${count}`)
    .join(' · ');
}

function staticCoverageLine(result: StaticResult, available: number) {
  if (result.coverage) {
    const { inScope, outOfScope } = result.coverage;

    return `Проверено: ${result.inspectedFiles} из ${available} доступных · в область: ${inScope}, вне области: ${outOfScope}`;
  }

  const skipped = Math.max(0, available - result.inspectedFiles);

  return (
    `Проверено: ${result.inspectedFiles} из ${available} доступных` +
    (skipped > 0 ? ` · не проверено: ${skipped}` : '')
  );
}

function staticCoverageReasons(
  check: GitHubStaticCheck,
  result: StaticResult,
  available: number,
): {
  reasons: CoverageReason[];
  note: string | null;
} {
  const coverage = result.coverage;

  if (!coverage) {
    const skipped = available - result.inspectedFiles;

    if (check === 'configuration' && result.outcome === 'unsupported') {
      return {
        reasons: [],
        note: 'Причина не сохранена: возможны отсутствие файлов, пропуск или неподдерживаемый формат.',
      };
    }

    return {
      reasons: [],
      note:
        skipped > 0 || result.outcome === 'partial'
          ? 'Причина и область этапа не сохранены в этом отчёте.'
          : null,
    };
  }

  const reasons: CoverageReason[] = [];

  if (check === 'secrets') {
    reasons.push({
      key: 'outOfScope',
      label: 'Вне области проверки (тип или имя файла)',
      count: coverage.outOfScope,
      hint: 'Текстовые файлы поддерживаемых типов и файлы секретов.',
    });
  }

  reasons.push(
    {
      key: 'tooLarge',
      label: 'Файл больше лимита этапа',
      count: coverage.tooLarge,
      hint: check === 'secrets' ? 'Больше 128 КБ.' : 'Больше 64 КБ.',
    },
    {
      key: 'totalBytesLimit',
      label: 'Превышен общий объём этапа',
      count: coverage.totalBytesLimit,
      hint: check === 'secrets' ? 'Общий лимит 2 МБ.' : 'Общий лимит 512 КБ.',
    },
    {
      key: 'fileLimit',
      label: 'Превышен лимит числа файлов этапа',
      count: coverage.fileLimit,
      hint: check === 'secrets' ? 'Не более 512 файлов.' : 'Не более 1024 файлов.',
    },
    {
      key: 'unsupportedFormat',
      label: 'Неподдерживаемый формат или кодировка',
      count: coverage.unsupportedFormat,
    },
    {
      key: 'invalidName',
      label: 'Недопустимый путь файла',
      count: coverage.invalidName,
    },
    {
      key: 'archiveOmitted',
      label: 'Пропущено при отборе архива',
      count: coverage.archiveOmitted,
      hint: 'Файл не вошёл в доступные для анализа файлы снимка.',
    },
  );
  const hasConfigFile = coverage.inScope > 0 || coverage.archiveOmitted > 0;
  const note =
    check === 'configuration' && !hasConfigFile && result.inspectedFiles === 0
      ? 'В доступных файлах снимка нет Dockerfile или Compose.'
      : null;

  return { reasons, note };
}

function StageOpenLink({
  tab,
  label,
  onOpenTab,
}: {
  tab: StageTab;
  label: string;
  onOpenTab: (tab: StageTab) => void;
}) {
  return (
    <a
      className="github-source-report__stage-link"
      href={`#${stageHeadingIds[tab]}`}
      aria-label={`Открыть раздел «${label}»`}
      onClick={(event) => {
        if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
          return;
        }

        event.preventDefault();
        onOpenTab(tab);
      }}
    >
      Открыть
    </a>
  );
}

function ReportFragmentFocus({
  onFragment,
  restored,
}: {
  onFragment: (tab: StageTab, fragment: string) => void;
  restored: boolean;
}) {
  const { hash, key } = useLocation();
  const restoredKey = useRef(restored ? key : null);
  useLayoutEffect(() => {
    // On Back the last selected tab supersedes the fragment that opened this visit.
    if (restoredKey.current === key) {
      return;
    }

    const fragment = hash.slice(1);
    const tab = fragmentTabs[fragment];

    if (tab) {
      onFragment(tab, fragment);
    }
  }, [hash, key, onFragment]);

  return null;
}

function StagePanel({ value, active, children }: { value: StageTab; active: boolean; children: ReactNode }) {
  const hidden = !active;

  return (
    <Tabs.Content
      value={value}
      forceMount
      hidden={hidden}
      inert={hidden}
      tabIndex={-1}
      className="github-source-report__tab-panel"
    >
      <ScanSelectVisibility hidden={hidden}>{children}</ScanSelectVisibility>
    </Tabs.Content>
  );
}

function ReportSummary({
  report,
  visibleTabs,
  onOpenTab,
}: {
  report: GitHubSourceReport;
  visibleTabs: readonly StageTab[];
  onOpenTab: (tab: StageTab) => void;
}) {
  const {
    trackedFiles,
    inspectedFiles,
    omittedFiles,
    dependencies,
    vulnerabilities,
    secrets,
    configuration,
  } = report;
  const staticDetail = (check: GitHubStaticCheck, result: StaticResult, label: string) => {
    const { reasons, note } = staticCoverageReasons(check, result, inspectedFiles);
    const reasonText = coverageReasonText(reasons);

    return (
      <>
        <small>{staticCoverageLine(result, inspectedFiles)}</small>
        {note ? <small>{note}</small> : null}
        {reasonText ? <small className="github-source-report__reason-line">{reasonText}</small> : null}
        {visibleTabs.includes(check) ? (
          <StageOpenLink tab={check} label={label} onOpenTab={onOpenTab} />
        ) : null}
      </>
    );
  };
  const checks: {
    tab: StageTab;
    key?: GitHubStaticCheck;
    label: string;
    short: string;
    outcome: CheckOutcome;
    count: number;
    detail?: ReactNode;
  }[] = [
    {
      tab: 'dependencies',
      label: 'Зависимости JavaScript',
      short: 'Зависимости',
      outcome: dependencies.outcome,
      count: dependencies.packages.length,
      detail: (
        <>
          {dependencies.lockfiles.length > 0 ? (
            <small>Lock-файлов: {dependencies.lockfiles.length}</small>
          ) : null}
          {visibleTabs.includes('dependencies') ? (
            <StageOpenLink tab="dependencies" label="Зависимости" onOpenTab={onOpenTab} />
          ) : null}
        </>
      ),
    },
    {
      tab: 'vulnerabilities',
      label: 'Уязвимости',
      short: 'Уязвимости',
      outcome: vulnerabilities.outcome,
      count: vulnerabilities.findings.length,
      detail: (
        <>
          {vulnerabilities.dbUpdatedAt ? (
            <small>
              База обновлена: <ReportTime value={vulnerabilities.dbUpdatedAt} />
            </small>
          ) : null}
          {visibleTabs.includes('vulnerabilities') ? (
            <StageOpenLink tab="vulnerabilities" label="Уязвимости" onOpenTab={onOpenTab} />
          ) : null}
        </>
      ),
    },
    {
      tab: 'secrets',
      key: 'secrets',
      label: 'Возможные секреты',
      short: 'Секреты',
      outcome: secrets.outcome,
      count: secrets.findings.length,
      detail: staticDetail('secrets', secrets, 'Возможные секреты'),
    },
    {
      tab: 'configuration',
      key: 'configuration',
      label: 'Конфигурация (Dockerfile и Compose)',
      short: 'Конфигурация',
      outcome: configuration.outcome,
      count: configuration.findings.length,
      detail: staticDetail('configuration', configuration, 'Конфигурация'),
    },
  ];
  const archiveIncomplete = omittedFiles > 0;
  const checksIncomplete = checks.some(({ outcome }) => outcome !== 'checked');
  const incompleteLabels = checks.filter(({ outcome }) => outcome !== 'checked').map(({ short }) => short);

  return (
    <section className="github-source-report__panel" aria-labelledby={coverageId}>
      <h3 id={coverageId} tabIndex={-1}>
        Охват проверки
      </h3>
      {archiveIncomplete || checksIncomplete ? (
        <div className="github-source-report__limitations">
          <strong>Почему отчёт частичный</strong>
          {archiveIncomplete ? (
            <p>
              Файлов архива вне анализа: {omittedFiles} из {trackedFiles}.{' '}
              {report.omissions ? 'Причины пропуска — ниже.' : 'Причины и имена не сохранены в этом отчёте.'}
            </p>
          ) : null}
          {archiveIncomplete && report.omissions ? (
            <ul className="github-source-report__reasons" aria-label="Причины пропуска файлов">
              {archiveOmissionReasons.map(({ key, label, hint }) => {
                const count = report.omissions?.[key];

                return count ? (
                  <li key={key}>
                    <strong>
                      {label}: {count}
                    </strong>
                    <small>{hint}</small>
                  </li>
                ) : null;
              })}
            </ul>
          ) : null}
          {incompleteLabels.length > 0 ? <p>Неполный результат: {incompleteLabels.join(', ')}.</p> : null}
        </div>
      ) : null}
      {archiveIncomplete ? <GitHubArchiveCheck report={report} /> : null}
      <dl className="github-source-report__file-counts">
        <div>
          <dt>Файлов в архиве</dt>
          <dd>{trackedFiles}</dd>
        </div>
        <div>
          <dt>Доступно для анализа</dt>
          <dd>{inspectedFiles}</dd>
        </div>
        <div>
          <dt>Пропущено</dt>
          <dd>{omittedFiles}</dd>
        </div>
      </dl>
      <dl className="github-source-report__coverage">
        {checks.map(({ key, label, outcome, count, detail }) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd data-outcome={outcome}>
              {key ? staticOutcomeMessage(report[key]) : checkMessage(outcome, count)}
              {detail ? <div className="github-source-report__detail">{detail}</div> : null}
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
  const summary = advisorySummaryForDisplay(item);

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
        <span>
          В lock-файле:{' '}
          <code>
            {item.packageName}@{item.installedVersion}
          </code>
        </span>
        {fix === null ? (
          <span className="github-source-report__muted">Версия с исправлением не указана</span>
        ) : (
          <span>
            {item.fixedVersions ? 'Версии' : 'Версия'} с исправлением по данным сканера: <code>{fix}</code>
          </span>
        )}
      </div>
      {summary ? <p className="github-source-report__muted">{summary}</p> : null}
      <FindingAdviceDetails advice={{ ...advice, links: [] }} />
    </div>
  );
}

function Dependencies({
  result,
  view,
  onChange,
}: {
  result: GitHubSourceReport['dependencies'];
  view: GitHubReportVisit['dependencies'];
  onChange: (view: GitHubReportVisit['dependencies']) => void;
}) {
  const headingId = dependenciesHeadingId;
  const { search, page } = view;
  const searchField = useRef<HTMLInputElement>(null);
  const query = search.trim().toLowerCase();
  const rows = useMemo(
    () =>
      result.packages.filter((item) => matchesSearch(query, `${item.name}@${item.version}`, item.manifest)),
    [query, result.packages],
  );
  const partial = result.outcome === 'partial';

  return (
    <section className="github-source-report__panel" aria-labelledby={headingId}>
      <h3 id={headingId} tabIndex={-1}>
        Зависимости
      </h3>
      <dl className="github-source-report__facts">
        <div>
          <dt>Пакеты</dt>
          <dd data-outcome={result.outcome}>{checkMessage(result.outcome, result.packages.length)}</dd>
        </div>
      </dl>
      <p className="github-source-report__scope">Lock-файлы npm-экосистемы.</p>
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
              ref={searchField}
              placeholder="Название, версия или lock-файл"
              value={search}
              onChange={(event) => onChange({ search: event.target.value, page: 0 })}
            />
          </label>
          <ReportRows
            rows={rows}
            label="Пакеты"
            pageIndex={page}
            onPageChange={(nextPage) => onChange({ search, page: nextPage })}
            resetFilters={() => {
              onChange({ search: '', page: 0 });
              searchField.current?.focus();
            }}
            partial={partial}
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
  page,
  onPageChange,
}: {
  report: GitHubSourceReport;
  check: GitHubStaticCheck;
  reveal: FindingReveal | null;
  page: number;
  onPageChange: (page: number) => void;
}) {
  const headingId = check === 'secrets' ? secretsHeadingId : configurationHeadingId;
  const target = useRef<HTMLDivElement>(null);
  const result = report[check];
  useLayoutEffect(() => {
    if (reveal) {
      target.current?.focus();
    }
  }, [reveal]);
  const isSecretCheck = check === 'secrets';
  const outcomeMessage = staticOutcomeMessage(result);
  const { reasons, note } = staticCoverageReasons(check, result, report.inspectedFiles);
  const hasFindings = result.findings.length > 0;

  return (
    <section className="github-source-report__panel" aria-labelledby={headingId}>
      <h3 id={headingId} tabIndex={-1}>
        {isSecretCheck ? 'Возможные секреты' : 'Конфигурация'}
      </h3>
      <dl className="github-source-report__facts">
        <div>
          <dt>Результат</dt>
          <dd data-outcome={result.outcome} role={hasFindings ? undefined : 'status'}>
            {outcomeMessage}
          </dd>
        </div>
        <div>
          <dt>Файлы</dt>
          <dd>{staticCoverageLine(result, report.inspectedFiles)}</dd>
        </div>
        <div>
          <dt>Область</dt>
          <dd>
            {isSecretCheck
              ? 'Текстовые файлы и файлы секретов; форматы ключей, без проверки действительности.'
              : 'Dockerfile и Compose: USER root и privileged.'}
          </dd>
        </div>
      </dl>
      {note ? <p className="github-source-report__scope">{note}</p> : null}
      <CoverageReasonList
        label={`Причины пропуска на этапе «${isSecretCheck ? 'Возможные секреты' : 'Конфигурация'}»`}
        items={reasons}
      />
      {hasFindings ? (
        <ReportRows
          rows={result.findings}
          label={isSecretCheck ? 'Возможные секреты' : 'Находки конфигурации'}
          pageIndex={page}
          onPageChange={onPageChange}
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
      ) : null}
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
  initialVisit,
  onVisitChange,
}: {
  report: GitHubSourceReport;
  revealFinding?: FindingReveal | null;
  pdfAction?: ReactNode;
  initialVisit?: GitHubReportVisit;
  onVisitChange?: (view: GitHubReportVisit) => void;
}) {
  const inRouter = useInRouterContext();
  const headingId = useId();
  const overviewId = useId();
  const advisoriesId = useId();
  const severityId = useId();
  const advisoryHeading = useRef<HTMLHeadingElement>(null);
  const searchField = useRef<HTMLInputElement>(null);
  const revealedRow = useRef<HTMLDivElement>(null);
  const pendingFocus = useRef<string | null>(null);
  const [lastReveal, setLastReveal] = useState<FindingReveal | null>(null);
  const [view, setView] = useState<GitHubReportVisit>(
    () =>
      initialVisit ?? {
        filters: emptyFilters,
        page: 0,
        activeTab: 'summary',
        dependencies: { search: '', page: 0 },
        secrets: 0,
        configuration: 0,
      },
  );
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
  const ranked = useMemo(() => rankGitHubAdvisories(vulnerabilities.findings), [vulnerabilities.findings]);

  const hasDependenciesTab =
    report.dependencies.outcome !== 'checked' ||
    report.dependencies.lockfiles.length > 0 ||
    report.dependencies.packages.length > 0;
  const hasVulnerabilitiesTab = vulnerabilities.findings.length > 0 || vulnerabilities.outcome !== 'checked';
  const hasSecretsTab = report.secrets.findings.length > 0 || report.secrets.outcome !== 'checked';
  const hasConfigurationTab =
    report.configuration.findings.length > 0 || report.configuration.outcome !== 'checked';
  const visibleTabs: StageTab[] = ['summary'];

  if (hasDependenciesTab) {
    visibleTabs.push('dependencies');
  }

  if (hasVulnerabilitiesTab) {
    visibleTabs.push('vulnerabilities');
  }

  if (hasSecretsTab) {
    visibleTabs.push('secrets');
  }

  if (hasConfigurationTab) {
    visibleTabs.push('configuration');
  }

  const activeTab = visibleTabs.includes(view.activeTab) ? view.activeTab : 'summary';
  const activeTabRef = useRef(activeTab);
  activeTabRef.current = activeTab;

  // A new signal is a single navigation action, even when it targets the same stored index again.
  if (revealFinding !== lastReveal) {
    setLastReveal(revealFinding);
    const position = revealFinding?.check
      ? -1
      : ranked.findIndex(({ originalIndex }) => originalIndex === revealFinding?.index);
    const revealTab: StageTab =
      revealFinding?.check === 'secrets'
        ? 'secrets'
        : revealFinding?.check === 'configuration'
          ? 'configuration'
          : revealFinding
            ? 'vulnerabilities'
            : view.activeTab;
    const check = revealFinding?.check;
    setView({
      ...view,
      activeTab: revealTab,
      ...(position >= 0 ? { filters: emptyFilters, page: Math.floor(position / PAGE_SIZE) } : {}),
      ...(revealFinding && check && report[check].findings[revealFinding.index]
        ? { [check]: Math.floor(revealFinding.index / PAGE_SIZE) }
        : {}),
    });
  }

  useLayoutEffect(() => {
    const targetId = pendingFocus.current;

    if (!targetId) {
      return;
    }

    pendingFocus.current = null;
    const target = document.getElementById(targetId);

    if (!target) {
      return;
    }

    target.focus({ preventScroll: true });
    target.scrollIntoView?.({ block: 'start' });
  }, [view]);

  useLayoutEffect(() => {
    if (revealFinding && !revealFinding.check) {
      revealedRow.current?.focus();
    }
  }, [revealFinding]);

  useLayoutEffect(() => {
    onVisitChange?.(view);
  }, [view, onVisitChange]);

  const openTab = useCallback((tab: StageTab) => {
    pendingFocus.current = stageHeadingIds[tab];
    setView((previous) => ({ ...previous, activeTab: tab }));
  }, []);

  const handleFragment = useCallback((tab: StageTab, fragment: string) => {
    if (activeTabRef.current === tab) {
      const target = document.getElementById(fragment);

      if (!target) {
        return;
      }

      target.focus({ preventScroll: true });
      target.scrollIntoView?.({ block: 'start' });

      return;
    }

    pendingFocus.current = fragment;
    setView((previous) => ({ ...previous, activeTab: tab }));
  }, []);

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
  const partialAdvisories = vulnerabilities.outcome === 'partial';
  const severityCoverage = checkedAdvisories
    ? 'По проверенным lock-файлам.'
    : '«—» означает, что итог по уровню неизвестен.';

  function changeTab(next: string) {
    const tab = next as StageTab;

    if (!visibleTabs.includes(tab)) {
      return;
    }

    setView((previous) => ({ ...previous, activeTab: tab }));
  }

  function changeFilters(next: AdvisoryFilters) {
    setView((previous) => ({ ...previous, filters: next, page: 0 }));
  }

  function openAdvisories(severity: Severity | '') {
    pendingFocus.current = vulnerabilitiesHeadingId;
    setView((previous) => ({
      ...previous,
      filters: { ...emptyFilters, severity },
      page: 0,
      activeTab: 'vulnerabilities',
    }));
  }

  return (
    <section className="github-source-report" aria-labelledby={headingId}>
      {inRouter ? <ReportFragmentFocus onFragment={handleFragment} restored={!!initialVisit} /> : null}
      <h2 id={headingId}>Результаты проверки</h2>
      <Tabs.Root
        value={activeTab}
        onValueChange={changeTab}
        activationMode="manual"
        className="github-source-report__tabs"
      >
        <Tabs.List
          className="github-source-report__tab-list"
          aria-label="Разделы отчёта"
          data-count={visibleTabs.length}
        >
          {visibleTabs.map((tab) => (
            <Tabs.Trigger key={tab} value={tab} className="github-source-report__tab">
              {tabLabels[tab]}
            </Tabs.Trigger>
          ))}
        </Tabs.List>
        <StagePanel value="summary" active={activeTab === 'summary'}>
          <div className="github-source-report__overview" data-severity-panel={hasAdvisories || undefined}>
            <ReportSummary report={report} visibleTabs={visibleTabs} onOpenTab={openTab} />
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
                <p className="github-source-report__muted">{severityCoverage}</p>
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
        </StagePanel>
        {hasDependenciesTab ? (
          <StagePanel value="dependencies" active={activeTab === 'dependencies'}>
            <Dependencies
              result={report.dependencies}
              view={view.dependencies}
              onChange={(dependencies) => setView((current) => ({ ...current, dependencies }))}
            />
          </StagePanel>
        ) : null}
        {hasVulnerabilitiesTab ? (
          <StagePanel value="vulnerabilities" active={activeTab === 'vulnerabilities'}>
            <section
              id={advisoriesId}
              className="github-source-report__panel"
              aria-labelledby={vulnerabilitiesHeadingId}
            >
              <h3 id={vulnerabilitiesHeadingId} ref={advisoryHeading} tabIndex={-1}>
                Уязвимости зависимостей
              </h3>
              <dl className="github-source-report__facts">
                <div>
                  <dt>Результат</dt>
                  <dd data-outcome={vulnerabilities.outcome} role={hasAdvisories ? undefined : 'status'}>
                    {checkMessage(vulnerabilities.outcome, vulnerabilities.findings.length)}
                  </dd>
                </div>
                {vulnerabilities.dbUpdatedAt ? (
                  <div>
                    <dt>База</dt>
                    <dd>
                      обновлена <ReportTime value={vulnerabilities.dbUpdatedAt} />
                    </dd>
                  </div>
                ) : null}
                <div>
                  <dt>Область</dt>
                  <dd>Lock-файлы npm и база уязвимостей.</dd>
                </div>
              </dl>
              {hasAdvisories ? (
                <>
                  <div className="github-source-report__filters">
                    <label className="github-source-report__field">
                      Поиск по уязвимостям
                      <input
                        type="search"
                        ref={searchField}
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
                    partial={partialAdvisories}
                    resetFilters={() => {
                      changeFilters(emptyFilters);
                      searchField.current?.focus();
                    }}
                    rowKey={({ originalIndex }) => originalIndex}
                    renderRow={({ item, originalIndex }) => (
                      <AdvisoryRow
                        item={item}
                        commitUrl={report.commitUrl}
                        focusRef={originalIndex === revealFinding?.index ? revealedRow : undefined}
                      />
                    )}
                  />
                </>
              ) : null}
            </section>
          </StagePanel>
        ) : null}
        {hasSecretsTab ? (
          <StagePanel value="secrets" active={activeTab === 'secrets'}>
            <StaticFindings
              report={report}
              check="secrets"
              page={view.secrets}
              onPageChange={(secrets) => setView((current) => ({ ...current, secrets }))}
              reveal={revealFinding?.check === 'secrets' ? revealFinding : null}
            />
          </StagePanel>
        ) : null}
        {hasConfigurationTab ? (
          <StagePanel value="configuration" active={activeTab === 'configuration'}>
            <StaticFindings
              report={report}
              check="configuration"
              page={view.configuration}
              onPageChange={(configuration) => setView((current) => ({ ...current, configuration }))}
              reveal={revealFinding?.check === 'configuration' ? revealFinding : null}
            />
          </StagePanel>
        ) : null}
      </Tabs.Root>
    </section>
  );
}
