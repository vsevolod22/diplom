import { CveReportContractError } from '@/shared/api/scans/cveDbMetadata';
import { ScanAccessError } from '@/shared/api/scans/httpScanTransport';
import {
  ReportCursorResetError,
  ReportQueryError,
  ReportViewContractError,
} from '@/shared/api/scans/reportView';
import { ReportReplayError } from '../../model/reportPageSnapshot';
import { ReportIdentityError } from '../../paginationContract';

type PageFailure = { kind: 'denied' | 'replay' | 'reset' | 'retry'; message: string };

export function pageFailure(error: unknown): PageFailure {
  if (
    error instanceof ScanAccessError ||
    (error instanceof Error &&
      (error.message === 'Скан недоступен' || error.message.startsWith('Сессия изменилась:')))
  ) {
    return { kind: 'denied', message: 'Доступ к отчёту утрачен.' };
  }

  // Replay is a narrower identity error; only this case can retain the displayed rows.
  if (error instanceof ReportReplayError) {
    return { kind: 'replay', message: 'Содержимое отчёта изменилось. Начните с первой страницы.' };
  }

  if (error instanceof ReportQueryError) {
    return { kind: 'reset', message: 'Измените фильтры отчёта.' };
  }

  if (error instanceof ReportCursorResetError) {
    return { kind: 'reset', message: 'Переход устарел. Начните с первой страницы.' };
  }

  if (
    error instanceof ReportIdentityError ||
    error instanceof CveReportContractError ||
    error instanceof ReportViewContractError
  ) {
    return { kind: 'reset', message: 'Не удалось подтвердить страницу отчёта.' };
  }

  return { kind: 'retry', message: 'Не удалось загрузить страницу.' };
}
