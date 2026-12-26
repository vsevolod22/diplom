import type { RefObject } from 'react';
import type { Snapshot } from '../../../model/reportPageSnapshot';

type CheckedPage = Pick<Snapshot<unknown>, 'description' | 'index' | 'start'>;

type Props = {
  statusRef: RefObject<HTMLDivElement | null>;
  label: string;
  page: CheckedPage | null;
  uncheckedStatus: string | null;
  showPrevious: boolean;
  pending: boolean;
};

function checkedStatus(page: CheckedPage, label: string) {
  const { index, start, description } = page;
  const { rowIds, total, wholeTotal } = description;
  const totalLabel = wholeTotal !== undefined ? 'Совпадений во всём отчёте' : 'Подтверждённый итог';

  return (
    <>
      {index > 0 || rowIds.length > 0 ? <strong>Страница {index + 1}</strong> : null}
      {rowIds.length ? (
        <span>
          Строки {start + 1}–{start + rowIds.length}
        </span>
      ) : null}
      <span>{total !== null ? `${totalLabel} ${label}: ${total}` : `Итог ${label} неизвестен`}</span>
      {wholeTotal !== undefined && wholeTotal !== total ? (
        <span>
          {wholeTotal === null ? `Полный итог ${label} неизвестен` : `Полный итог ${label}: ${wholeTotal}`}
        </span>
      ) : null}
    </>
  );
}

export function ReportPageStatus({ statusRef, label, page, uncheckedStatus, showPrevious, pending }: Props) {
  return (
    <div
      ref={statusRef}
      tabIndex={-1}
      className="scan-report-pages__status"
      role="status"
      aria-live="polite"
      aria-atomic="true"
    >
      {page ? checkedStatus(page, label) : uncheckedStatus !== null ? <span>{uncheckedStatus}</span> : null}
      {showPrevious ? <span>Показана предыдущая страница</span> : null}
      {pending ? <span>Загружаем страницу…</span> : null}
    </div>
  );
}
