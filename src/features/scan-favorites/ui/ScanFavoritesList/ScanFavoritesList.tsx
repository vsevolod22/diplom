import { Star } from 'lucide-react';
import { useId } from 'react';
import { useClickGuard } from '@/shared/hooks/useClickGuard';
import { PreferenceSaveWarning } from '@/shared/ui/feedback/PreferenceSaveWarning';
import { SCAN_FAVORITES_LIMIT } from '../../scanFavorites';
import { useScanFavorites } from '../../useScanFavorites';
import { FavoriteItem } from './FavoriteItem/FavoriteItem';
import { useFavoriteRemoval } from './useFavoriteRemoval';
import { useFavoriteRows, type FavoriteRow } from './useFavoriteRows';
import '../scan-favorites.css';

const emptyRows: readonly FavoriteRow[] = [];

export function ScanFavoritesWarning({ demo }: { demo: boolean }) {
  const { persistenceFailed, retryPersistence } = useScanFavorites(demo);

  return persistenceFailed ? <FavoritesPersistenceNotice onRetry={retryPersistence} /> : null;
}

function FavoritesPersistenceNotice({ onRetry }: { onRetry: () => void }) {
  return <PreferenceSaveWarning message="Не удалось сохранить избранное в браузере." onRetry={onRetry} />;
}

export function ScanFavoritesList({
  demo,
  className,
  scans = emptyRows,
  metadataAllowed = true,
}: {
  demo: boolean;
  className?: string;
  scans?: readonly FavoriteRow[];
  metadataAllowed?: boolean;
}) {
  const { favorites, remove, persistenceFailed, retryPersistence } = useScanFavorites(demo);
  const guard = useClickGuard();
  const items = useFavoriteRows(favorites, scans, demo, metadataAllowed);
  const headingId = useId();
  const count = items.length;
  const { emptyVisible, emptyRef, linkRef, handleRemove } = useFavoriteRemoval(count, remove);
  const warning = persistenceFailed ? <FavoritesPersistenceNotice onRetry={retryPersistence} /> : null;

  const classes = ['scan-favorites', className].filter(Boolean).join(' ');

  if (!count) {
    const empty = emptyVisible ? (
      <div ref={emptyRef} className={`${classes} scan-favorites--empty`} role="status" tabIndex={-1}>
        <Star size={15} aria-hidden="true" />
        <p>В избранном пока пусто. Добавляйте проверки звёздочкой рядом с записью.</p>
      </div>
    ) : null;

    if (!warning) {
      return empty;
    }

    return (
      <div className="grid min-w-0 gap-2">
        {warning}
        {empty}
      </div>
    );
  }

  return (
    <section className={classes} aria-labelledby={headingId}>
      <h2 className="scan-favorites__title" id={headingId}>
        <Star size={15} aria-hidden="true" fill="currentColor" />
        <span>Избранное</span>
        <span className="scan-favorites__count" aria-hidden="true">
          {count}/{SCAN_FAVORITES_LIMIT}
        </span>
        <span className="scan-favorites__sr">
          {persistenceFailed
            ? `В этой вкладке ${count} из ${SCAN_FAVORITES_LIMIT}, изменения не сохранены в браузере`
            : `Сохранено ${count} из ${SCAN_FAVORITES_LIMIT}`}
        </span>
      </h2>
      {warning}
      <ul className="scan-favorites__items" onClickCapture={guard}>
        {items.map(({ favorite, row, current }, index) => (
          <FavoriteItem
            key={favorite.id}
            favorite={favorite}
            demo={demo}
            current={current}
            row={row}
            linkRef={linkRef(index)}
            onRemove={(event) => handleRemove(event, favorite, index)}
          />
        ))}
      </ul>
    </section>
  );
}
