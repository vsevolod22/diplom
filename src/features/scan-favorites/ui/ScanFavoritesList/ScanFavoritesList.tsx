import { Box, GitCommitHorizontal, Star, X } from 'lucide-react';
import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type MouseEvent,
} from 'react';
import { Link } from 'react-router-dom';
import {
  SCAN_FAVORITES_LIMIT,
  scanFavoriteHref,
  scanFavoriteLabel,
  shortScanFavoriteId,
  type ScanFavorite,
} from '../../scanFavorites';
import { useScanFavorites } from '../../useScanFavorites';
import '../scan-favorites.css';

const kindIcons = { docker: Box, github: GitCommitHorizontal } as const;

export function ScanFavoritesList({ demo, className }: { demo: boolean; className?: string }) {
  const { favorites, remove } = useScanFavorites(demo);
  const headingId = useId();
  const [emptyVisible, setEmptyVisible] = useState(false);
  const emptyRef = useRef<HTMLDivElement>(null);
  const linkRefs = useRef<Array<HTMLAnchorElement | null>>([]);
  const pendingFocus = useRef<number | null>(null);

  if (favorites.length > 0 && emptyVisible) setEmptyVisible(false);

  useLayoutEffect(() => {
    const index = pendingFocus.current;
    pendingFocus.current = null;
    if (index === null) return;

    if (favorites.length > 0) {
      const nextIndex = Math.min(index, favorites.length - 1);
      linkRefs.current[nextIndex]?.focus();
    } else {
      emptyRef.current?.focus();
    }
  });

  function handleRemove(event: MouseEvent<HTMLButtonElement>, favorite: ScanFavorite, index: number) {
    event.preventDefault();
    event.stopPropagation();
    // Keep keyboard focus in the list when the pressed button is about to disappear.
    if (event.currentTarget.contains(event.currentTarget.ownerDocument.activeElement)) {
      pendingFocus.current = index;
    }
    if (favorites.length === 1) setEmptyVisible(true);
    remove(favorite);
  }

  if (!favorites.length && !emptyVisible) return null;

  const classes = ['scan-favorites', className].filter(Boolean).join(' ');

  if (!favorites.length) {
    return (
      <div
        ref={emptyRef}
        className={`${classes} scan-favorites--empty`}
        role="status"
        tabIndex={-1}
      >
        <Star size={15} aria-hidden="true" />
        <p>В избранном пока пусто. Добавляйте проверки звёздочкой рядом с записью.</p>
      </div>
    );
  }

  return (
    <section className={classes} aria-labelledby={headingId}>
      <h2 className="scan-favorites__title" id={headingId}>
        <Star size={15} aria-hidden="true" fill="currentColor" />
        <span>Избранное</span>
        <span className="scan-favorites__count" aria-hidden="true">
          {favorites.length}/{SCAN_FAVORITES_LIMIT}
        </span>
        <span className="scan-favorites__sr">
          Сохранено {favorites.length} из {SCAN_FAVORITES_LIMIT}
        </span>
      </h2>
      <ul className="scan-favorites__items">
        {favorites.map((favorite, index) => {
          const Icon = kindIcons[favorite.kind];
          const kindLabel = scanFavoriteLabel(favorite.kind);
          const shortId = shortScanFavoriteId(favorite.id);
          return (
            <li className="scan-favorites__item" key={favorite.id}>
              <Link
                ref={(node) => {
                  linkRefs.current[index] = node;
                }}
                className="scan-favorites__link"
                to={scanFavoriteHref(favorite, demo)}
                aria-label={`Открыть проверку ${kindLabel}, ID ${favorite.id}`}
                title={favorite.id}
              >
                <Icon size={14} aria-hidden="true" />
                <span>{kindLabel}</span>
                <code>{shortId}</code>
              </Link>
              <button
                type="button"
                className="scan-favorites__remove"
                aria-label={`Удалить из избранного: ${kindLabel}, ID ${favorite.id}`}
                title="Удалить из избранного"
                onClick={(event) => handleRemove(event, favorite, index)}
              >
                <X size={14} aria-hidden="true" />
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
