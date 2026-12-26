import { useId, useLayoutEffect, useRef, type Key, type ReactNode } from 'react';
import { Button } from '@/shared/ui/actions/Button';
import { PAGE_SIZE } from '../reportVisit';

type Props<T> = {
  rows: readonly T[];
  label: string;
  pageIndex: number;
  onPageChange: (page: number) => void;
  rowKey?: (item: T) => Key;
  renderRow: (item: T, index: number) => ReactNode;
  partial?: boolean;
  resetFilters?: () => void;
};

export function ReportRows<T>({
  rows,
  label,
  pageIndex,
  onPageChange,
  rowKey,
  renderRow,
  partial = false,
  resetFilters,
}: Props<T>) {
  const rowsRef = useRef<HTMLUListElement>(null);
  const countRef = useRef<HTMLParagraphElement>(null);
  const countId = useId();
  const pendingFocus = useRef<HTMLButtonElement | null>(null);

  useLayoutEffect(() => {
    const trigger = pendingFocus.current;
    pendingFocus.current = null;

    if (!trigger) {
      return;
    }

    const { activeElement, body } = trigger.ownerDocument;

    if (activeElement === body || activeElement === trigger) {
      rowsRef.current?.focus({ preventScroll: true });
    }

    countRef.current?.scrollIntoView?.({ block: 'start' });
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
  const showCount = pageCount > 1 || partial;

  function goToPage(nextPage: number, trigger: HTMLButtonElement) {
    pendingFocus.current = trigger;
    onPageChange(nextPage);
  }

  return (
    <div className="github-source-report__list">
      <p
        id={countId}
        ref={countRef}
        className={showCount ? 'github-source-report__muted' : 'sr-only'}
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
        aria-describedby={showCount ? countId : undefined}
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
