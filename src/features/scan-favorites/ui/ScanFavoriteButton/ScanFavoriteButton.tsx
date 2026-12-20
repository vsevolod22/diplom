import { Star } from 'lucide-react';
import { useLayoutEffect, useRef, type MouseEvent } from 'react';
import {
  SCAN_FAVORITES_LIMIT,
  isScanFavoriteAllowed,
  scanFavoriteLabel,
  type ScanFavoriteKind,
} from '../../scanFavorites';
import { useScanFavorites } from '../../useScanFavorites';
import '../scan-favorites.css';

export function ScanFavoriteButton({
  scanId,
  kind,
  demo,
  label,
  className,
}: {
  scanId: string;
  kind: ScanFavoriteKind;
  demo: boolean;
  label: string;
  className?: string;
}) {
  const { favorites, isFavorite, toggle, atLimit, persistenceFailed } = useScanFavorites(demo);
  const button = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    const node = button.current;

    if (node && node === document.activeElement && node.matches(':focus-visible')) {
      node.scrollIntoView?.({ block: 'nearest', behavior: 'instant' });
    }
  }, [favorites]);

  if (!isScanFavoriteAllowed({ id: scanId, kind }, demo)) {
    return null;
  }

  const active = isFavorite(scanId);
  const disabled = !active && atLimit;
  const kindLabel = scanFavoriteLabel(kind);
  const action = active ? 'Убрать из избранного' : 'Добавить в избранное';
  const classes = ['scan-favorite-button', className].filter(Boolean).join(' ');

  function handleClick(event: MouseEvent<HTMLButtonElement>) {
    // The star lives beside the row link, but a future row-level click must not navigate.
    event.preventDefault();
    event.stopPropagation();

    if (disabled) {
      return;
    }

    toggle({ id: scanId, kind });
  }

  return (
    <button
      ref={button}
      type="button"
      className={classes}
      aria-pressed={active}
      aria-disabled={disabled || undefined}
      aria-label={`${action}: ${kindLabel}, ${label}, ID ${scanId}`}
      title={
        disabled
          ? `Достигнут лимит избранного (${SCAN_FAVORITES_LIMIT})`
          : active
            ? persistenceFailed
              ? 'Убрать из избранного (не сохранено в браузере)'
              : 'Убрать из избранного'
            : 'Добавить в избранное'
      }
      onClick={handleClick}
    >
      <Star
        size={18}
        aria-hidden="true"
        fill={active ? 'currentColor' : 'none'}
        strokeWidth={active ? 1.8 : 2}
      />
      <span className="scan-favorites__sr">
        {active
          ? persistenceFailed
            ? `Добавлено в избранное в этой вкладке, но не сохранено в браузере. После обновления останутся прежние данные. Всего ${favorites.length} из ${SCAN_FAVORITES_LIMIT}.`
            : `Сохранено в избранном. Всего ${favorites.length} из ${SCAN_FAVORITES_LIMIT}.`
          : disabled
            ? `Избранное заполнено: ${SCAN_FAVORITES_LIMIT} из ${SCAN_FAVORITES_LIMIT}.`
            : ''}
      </span>
    </button>
  );
}
