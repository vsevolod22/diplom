import type { GitHubStaticCheck } from '@/shared/api/scans/githubReportExport';
import type { GitHubSourceReport } from '@/shared/api/scans/githubScanTransport';

type CheckOutcome = GitHubSourceReport['dependencies']['outcome'];
type StaticResult = GitHubSourceReport[GitHubStaticCheck];
export type CoverageReason = { key: string; label: string; count: number; hint?: string };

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

export function archiveReasons(omissions: NonNullable<GitHubSourceReport['omissions']>): CoverageReason[] {
  return archiveOmissionReasons.flatMap((reason) => {
    const count = omissions[reason.key];

    return count ? [{ ...reason, count }] : [];
  });
}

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
  const count = result.findings.length;

  if (result.outcome !== 'partial') {
    return checkMessage(result.outcome, count);
  }

  if (result.inspectedFiles === 0) {
    return 'Частично · проверенных файлов нет';
  }

  if (result.findingsComplete === true) {
    return count > 0
      ? `Частично · в проверенных файлах найдено: ${count}`
      : 'Частично · в проверенных файлах совпадений нет';
  }

  if (result.findingsComplete === false) {
    return count > 0
      ? `Частично · сохранено находок: ${count} (список обрезан)`
      : 'Частично · результат проверенной части не сохранён';
  }

  return count > 0 ? `Частично · в отчёте: ${count}` : 'Частично · итог проверенной части не сохранён';
}

function staticCoverageLine(result: StaticResult, available: number) {
  const inspected = `Проверено: ${result.inspectedFiles} из ${available} доступных`;

  if (result.coverage) {
    const { inScope, outOfScope } = result.coverage;

    return `${inspected} · в область: ${inScope}, вне области: ${outOfScope}`;
  }

  const skipped = Math.max(0, available - result.inspectedFiles);

  return skipped > 0 ? `${inspected} · не проверено: ${skipped}` : inspected;
}

function staticCoverageNote(check: GitHubStaticCheck, result: StaticResult, available: number) {
  const { coverage, inspectedFiles, outcome } = result;

  if (!coverage) {
    if (check === 'configuration' && outcome === 'unsupported') {
      return 'Причина не сохранена: возможны отсутствие файлов, пропуск или неподдерживаемый формат.';
    }

    return available > inspectedFiles || outcome === 'partial'
      ? 'Причина и область этапа не сохранены в этом отчёте.'
      : null;
  }

  const hasConfigFile = coverage.inScope > 0 || coverage.archiveOmitted > 0;

  return check === 'configuration' && !hasConfigFile && inspectedFiles === 0
    ? 'В доступных файлах снимка нет Dockerfile или Compose.'
    : null;
}

function staticCoverageReasons(check: GitHubStaticCheck, coverage: StaticResult['coverage']) {
  const reasons: CoverageReason[] = [];

  if (!coverage) {
    return reasons;
  }

  const secrets = check === 'secrets';

  if (secrets) {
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
      hint: secrets ? 'Больше 128 КБ.' : 'Больше 64 КБ.',
    },
    {
      key: 'totalBytesLimit',
      label: 'Превышен общий объём этапа',
      count: coverage.totalBytesLimit,
      hint: secrets ? 'Общий лимит 2 МБ.' : 'Общий лимит 512 КБ.',
    },
    {
      key: 'fileLimit',
      label: 'Превышен лимит числа файлов этапа',
      count: coverage.fileLimit,
      hint: secrets ? 'Не более 512 файлов.' : 'Не более 1024 файлов.',
    },
    {
      key: 'unsupportedFormat',
      label: 'Неподдерживаемый формат или кодировка',
      count: coverage.unsupportedFormat,
    },
    { key: 'invalidName', label: 'Недопустимый путь файла', count: coverage.invalidName },
    {
      key: 'archiveOmitted',
      label: 'Пропущено при отборе архива',
      count: coverage.archiveOmitted,
      hint: 'Файл не вошёл в доступные для анализа файлы снимка.',
    },
  );

  return reasons.filter(({ count }) => count > 0);
}

function staticCoverage(check: GitHubStaticCheck, report: GitHubSourceReport) {
  const result = report[check];

  return {
    visible: result.findings.length > 0 || result.outcome !== 'checked',
    message: staticOutcomeMessage(result),
    files: staticCoverageLine(result, report.inspectedFiles),
    reasons: staticCoverageReasons(check, result.coverage),
    note: staticCoverageNote(check, result, report.inspectedFiles),
  };
}

// The overview and each mounted panel describe the same saved result, independent of display filters.
export function describeReportCoverage(report: GitHubSourceReport) {
  const { dependencies, vulnerabilities } = report;

  return {
    dependencies: {
      visible:
        dependencies.outcome !== 'checked' ||
        dependencies.lockfiles.length > 0 ||
        dependencies.packages.length > 0,
      message: checkMessage(dependencies.outcome, dependencies.packages.length),
    },
    vulnerabilities: {
      visible: vulnerabilities.findings.length > 0 || vulnerabilities.outcome !== 'checked',
      message: checkMessage(vulnerabilities.outcome, vulnerabilities.findings.length),
    },
    secrets: staticCoverage('secrets', report),
    configuration: staticCoverage('configuration', report),
  };
}

export type ReportCoverage = ReturnType<typeof describeReportCoverage>;
