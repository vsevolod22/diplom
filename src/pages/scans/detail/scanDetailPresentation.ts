import { ScanAccessError, ScanHttpError } from '@/shared/api/scans/httpScanTransport';
import type { ScanStatus } from '@/shared/api/scans/scanTransport';

type ReportState = {
  status: ScanStatus | undefined;
  demo: boolean;
  live: boolean;
  active: boolean;
  stale: boolean;
};

// Only the snapshot admitted by the page may contribute actions to the report.
export function reportPresentation({ status, demo, live, active, stale }: ReportState) {
  const freshStatus = stale ? undefined : status;
  const tabbedReport = freshStatus?.state === 'completed';
  const result = active ? undefined : freshStatus;
  const liveReport = !demo && live;
  const liveResult = liveReport && result ? result : null;

  return {
    tabbedReport,
    showScore: !!result,
    showSummary: tabbedReport && liveReport,
    showChat: liveResult !== null,
    translationStatus: liveResult,
  };
}

type StatusFailure = {
  reportSessionExpired: boolean;
  waitingForCancelledResults: boolean;
  staleSnapshot: boolean;
  showStatusRetry: boolean;
};

export function statusErrorMessage(failure: StatusFailure) {
  if (failure.reportSessionExpired) {
    return 'Доступ к отчёту утрачен.';
  }

  if (failure.waitingForCancelledResults) {
    return 'Не удалось обновить результаты.';
  }

  if (failure.staleSnapshot) {
    return 'Не удалось обновить статус.';
  }

  return failure.showStatusRetry ? 'Не удалось загрузить статус проверки.' : 'Не удалось загрузить отчёт.';
}

export function cancellationErrorMessage(error: unknown) {
  if (error instanceof ScanAccessError) {
    return error.status === 401 ? 'Сессия недействительна. Войдите заново.' : 'Нет доступа к отмене.';
  }

  return error instanceof ScanHttpError && [400, 409].includes(error.status)
    ? 'Отмена отклонена.'
    : 'Отмена не подтверждена.';
}
