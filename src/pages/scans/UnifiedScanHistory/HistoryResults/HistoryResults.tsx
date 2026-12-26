import type { MouseEvent } from 'react';
import { Alert } from '@/shared/ui/feedback/Alert';
import { ScanUpdatedStatus } from '../../detail/ScanUpdatedStatus/ScanUpdatedStatus';
import { ScanListAnnouncement, ScanListLoading } from '../../list/ScanListNotices/ScanListNotices';
import { summarizeHistory } from '../historyPresentation';
import { HistoryRow } from '../HistoryRow/HistoryRow';
import type { HistoryResultsState } from '../useHistoryPages';

export function HistoryResults({
  results,
  filtered,
  mixed,
  rememberRow,
}: {
  results: HistoryResultsState;
  filtered: boolean;
  mixed: boolean;
  rememberRow: (event: MouseEvent<HTMLAnchorElement>) => void;
}) {
  const {
    accessError,
    loadingRows,
    scans,
    showingPrevious,
    showEmpty,
    hasNextPage,
    lastUpdated,
    hasMoreRows,
    pending,
  } = results;
  const { githubCount, repeatedCommit } = summarizeHistory(scans ?? []);

  return (
    <>
      <ScanListAnnouncement
        canAnnounce={!accessError}
        pending={loadingRows}
        scanCount={showingPrevious ? undefined : scans?.length}
        showEmptyHistory={showEmpty}
        hasNextPage={hasNextPage}
      />
      {pending && !showingPrevious ? <ScanListLoading /> : null}
      {accessError ? (
        <Alert role="alert" tone="warning">
          {accessError.message}
        </Alert>
      ) : null}
      {showingPrevious ? (
        <p className="text-(--wb-muted)">Показаны данные последней успешной загрузки.</p>
      ) : null}
      {lastUpdated ? <ScanUpdatedStatus updatedAt={lastUpdated} history /> : null}
      {showEmpty ? (
        <div className="workbench-v2__empty scan-records-empty">
          <img
            className="scan-records-empty__art"
            src="/art/empty-tray.svg"
            alt=""
            width={148}
            height={109}
            decoding="async"
          />
          <h2>{filtered ? 'По фильтрам ничего не найдено' : 'Проверок пока нет'}</h2>
        </div>
      ) : null}
      {scans?.length ? (
        <>
          <p className="scan-history__counts text-(--wb-muted)">
            {hasMoreRows ? `Загружено ${scans.length}` : `Всего ${scans.length}`}
            {mixed ? ` · Образы: ${scans.length - githubCount} · Коммиты GitHub: ${githubCount}` : null}
          </p>
          <div className="workbench-v2__history scan-records" aria-busy={loadingRows}>
            <div className="workbench-v2__columns" aria-hidden="true">
              <span>Цель проверки</span>
              <span>Статус</span>
            </div>
            <ol className="workbench-v2__records" role="list">
              {scans.map((scan) => (
                <HistoryRow
                  key={scan.scanId}
                  scan={scan}
                  rememberRow={rememberRow}
                  repeatedCommit={repeatedCommit(scan)}
                />
              ))}
            </ol>
          </div>
        </>
      ) : null}
    </>
  );
}
