import { scanElapsedAt } from '@/features/scans/scanProgressPresentation';
import { stateLabels } from '@/features/scans/scanStateLabels';
import type { GitHubScan } from '@/shared/api/scans/githubScanTransport';

const failureMessages: Record<NonNullable<GitHubScan['failureCode']>, string> = {
  GITHUB_NOT_FOUND: 'Коммит недоступен. Проверьте SHA и убедитесь, что репозиторий публичный.',
  GITHUB_UNAVAILABLE: 'GitHub не ответил на запрос архива.',
  GITHUB_RATE_LIMITED: 'GitHub ограничил загрузку архивов. Повторите позже.',
  GITHUB_ARCHIVE_UNSUPPORTED: 'Архив слишком большой или не поддерживается.',
  SOURCE_SCAN_FAILED: 'Не удалось проанализировать коммит.',
};

export const scanSteps = [
  { stage: 'queued', label: 'Очередь', hint: 'Проверка начнётся, когда её возьмёт обработчик.' },
  { stage: 'download', label: 'Загрузка архива', hint: 'Загружаем файлы выбранного коммита с GitHub.' },
  { stage: 'inspection', label: 'Проверка файлов', hint: 'Проверяем архив и выбираем файлы для анализа.' },
  {
    stage: 'analysis',
    label: 'Анализ зависимостей',
    hint: 'Проверяем зависимости, содержимое файлов и конфигурацию.',
  },
  { stage: 'saving', label: 'Сохранение отчёта', hint: 'Ждём подтверждения сохранения отчёта.' },
] as const satisfies readonly {
  stage: 'queued' | NonNullable<GitHubScan['stage']>;
  label: string;
  hint: string;
}[];

function gitHubScanProgress(scan: GitHubScan | undefined, progressReadAt: number | null) {
  const stage = scan?.state === 'queued' ? 'queued' : scan?.stage;
  const index = scanSteps.findIndex((step) => step.stage === stage);
  const step = scanSteps[index];
  const label = scan?.stage ? step?.label : undefined;
  // createdAt measures queue wait; stageUpdatedAt measures this stage, which can reset on a new attempt.
  const elapsed =
    progressReadAt === null
      ? null
      : scanElapsedAt(stage === 'queued' ? scan?.createdAt : scan?.stageUpdatedAt, progressReadAt);

  return { stage, index, label, hint: step?.hint, elapsed };
}

type StatusSnapshot = {
  scan: GitHubScan | undefined;
  readAt: number;
  pending: boolean;
  loading: boolean;
  cancelling: boolean;
  updatesPaused: boolean;
};

export function describeScanStatus(snapshot: StatusSnapshot) {
  const { scan, readAt, pending, loading, cancelling, updatesPaused } = snapshot;
  const progress = gitHubScanProgress(scan, pending ? readAt : null);
  const report = scan?.report;
  const hasFindings =
    report &&
    (report.vulnerabilities.findings.length > 0 ||
      report.secrets.findings.length > 0 ||
      report.configuration.findings.length > 0);
  const title = pending ? 'Ход проверки' : report ? 'Отчёт по коммиту GitHub' : 'Проверка коммита GitHub';
  const failureMessage =
    scan?.state === 'failed' ? failureMessages[scan.failureCode ?? 'SOURCE_SCAN_FAILED'] : null;
  const archiveFailed =
    scan?.failureCode === 'GITHUB_UNAVAILABLE' ||
    scan?.failureCode === 'GITHUB_RATE_LIMITED' ||
    scan?.failureCode === 'GITHUB_NOT_FOUND';
  const waiting = loading
    ? 'Загружаем статус…'
    : pending && !updatesPaused
      ? (progress.hint ?? 'Проверка выполняется. Сервер пока не сообщил текущий этап.')
      : null;
  const updateNotice = cancelling ? 'Ждём подтверждения отмены от сервера.' : null;
  const reportNotice = report
    ? scan?.state === 'partial'
      ? 'Частичный отчёт готов.'
      : 'Отчёт готов.'
    : null;
  const announcement = [
    scan ? [stateLabels[scan.state], progress.label, failureMessage].filter(Boolean).join(' · ') : waiting,
    reportNotice,
    updateNotice,
  ]
    .filter(Boolean)
    .join(' ');

  return {
    title,
    hasFindings,
    progress,
    waiting,
    announcement,
    reportNotice,
    statusReadAt: readAt ? new Date(readAt).toISOString() : null,
    resultUpdatedAt: report?.checkedAt ?? null,
    updateNotice,
    failureMessage,
    archiveFailed,
  };
}
