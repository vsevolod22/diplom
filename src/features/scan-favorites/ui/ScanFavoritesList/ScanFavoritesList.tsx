import { Box, GitCommitHorizontal, Star, X } from 'lucide-react';
import { useId, useLayoutEffect, useRef, useState, type MouseEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  formatScanTime,
  scanCommitTarget,
  scanImageTagReference,
  scanImageTarget,
} from '@/features/scans/scanDisplay';
import { stateLabels } from '@/features/scans/scanStateLabels';
import { useSubmittedImageTag } from '@/features/scans/submittedImageTag';
import { useScanSession } from '@/shared/api/auth/useScanSession';
import { useClickGuard } from '@/shared/hooks/useClickGuard';
import { PreferenceSaveWarning } from '@/shared/ui/feedback/PreferenceSaveWarning';
import type { ScanStatus } from '@/shared/api/scans/scanTransport';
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

type FavoriteRow = {
  scanId: string;
  source: 'image' | 'github';
  target: string;
  imageTag?: string;
  state: ScanStatus['state'];
  createdAt?: string | null;
};
const emptyRows: readonly FavoriteRow[] = [];
const favoriteKey = (source: FavoriteRow['source'], id: string) => `${source}:${id}`;
// Keep only displayed favorite metadata in memory, scoped to the current login.
// The saved preference still contains only { id, kind }.
let remembered = { generation: -1, rows: new Map<string, FavoriteRow>() };

function FavoriteDetails({
  row,
  title,
  fallback,
  current,
}: {
  row?: FavoriteRow;
  title?: string;
  fallback: string;
  current: boolean;
}) {
  const image = row?.source === 'image' ? scanImageTarget(row.target) : undefined;

  if (!row) {
    return (
      <>
        <code>ID {fallback}</code>
        <span>Данные проверки ещё не загружены</span>
      </>
    );
  }

  const unconfirmed = !current && (row.state === 'running' || row.state === 'queued');

  return (
    <div className="scan-favorites__details">
      <strong title={row.target}>{title ?? 'Цель неизвестна'}</strong>
      <span>
        {unconfirmed ? 'Статус не подтверждён' : stateLabels[row.state]} ·{' '}
        {row.createdAt ? (
          <time dateTime={row.createdAt}>{formatScanTime(row.createdAt)}</time>
        ) : (
          'Дата неизвестна'
        )}
      </span>
      {image?.digest ? <code title={image.digest}>{image.digest.slice(0, 19)}…</code> : null}
    </div>
  );
}

function FavoriteItem({
  favorite,
  row,
  current,
  demo,
  linkRef,
  onRemove,
}: {
  favorite: ScanFavorite;
  row?: FavoriteRow;
  current: boolean;
  demo: boolean;
  linkRef: (node: HTMLAnchorElement | null) => void;
  onRemove: (event: MouseEvent<HTMLButtonElement>) => void;
}) {
  const Icon = kindIcons[favorite.kind];
  const kindLabel = scanFavoriteLabel(favorite.kind);
  const image = row?.source === 'image' ? scanImageTarget(row.target) : undefined;
  const submitted = useSubmittedImageTag(row?.scanId, image ? row?.target : undefined, demo);
  const tagged = row && image ? (scanImageTagReference(row.target, row.imageTag) ?? submitted) : undefined;
  const commit = row?.source === 'github' ? scanCommitTarget(row.target) : null;
  const title = commit ? `${commit.repository} · SHA ${commit.sha.slice(0, 12)}` : (tagged ?? image?.image);
  const target = commit
    ? `${commit.repository} · SHA ${commit.sha}`
    : tagged && image?.digest
      ? `${tagged}@${image.digest}`
      : row?.target;

  return (
    <li className="scan-favorites__item">
      <Link
        ref={linkRef}
        className="scan-favorites__link"
        to={scanFavoriteHref(favorite, demo)}
        aria-label={row ? undefined : `Открыть проверку ${kindLabel}, ID ${favorite.id}`}
        title={favorite.id}
      >
        <Icon size={14} aria-hidden="true" />
        <span className="scan-favorites__sr">Открыть проверку </span>
        <div className="scan-favorites__details">
          <span>{kindLabel}</span>
          <FavoriteDetails
            row={row}
            title={title}
            current={current}
            fallback={shortScanFavoriteId(favorite.id)}
          />
        </div>
      </Link>
      <button
        type="button"
        className="scan-favorites__remove"
        aria-label={`Удалить из избранного: ${kindLabel}${target ? `, ${target}` : ''}, ID ${favorite.id}`}
        title="Удалить из избранного"
        onClick={onRemove}
      >
        <X size={14} aria-hidden="true" />
      </button>
    </li>
  );
}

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
  const { generation, subject } = useScanSession();
  const currentRows = new Map(scans.map((row) => [favoriteKey(row.source, row.scanId), row]));
  const canRemember = !demo && !!subject && metadataAllowed;
  const cachedRows = canRemember && remembered.generation === generation ? remembered.rows : null;
  const rows = new Map<string, FavoriteRow>();
  for (const { id, kind } of favorites) {
    const key = favoriteKey(kind === 'github' ? 'github' : 'image', id);
    const row = metadataAllowed ? (currentRows.get(key) ?? cachedRows?.get(key)) : undefined;

    if (row) {
      rows.set(key, row);
    }
  }
  const headingId = useId();
  const [emptyVisible, setEmptyVisible] = useState(false);
  const emptyRef = useRef<HTMLDivElement>(null);
  const linkRefs = useRef<Array<HTMLAnchorElement | null>>([]);
  const pendingFocus = useRef<number | null>(null);

  if (favorites.length > 0 && emptyVisible) {
    setEmptyVisible(false);
  }

  useLayoutEffect(() => {
    if (canRemember || (!demo && !metadataAllowed)) {
      remembered = { generation, rows };
    }

    const index = pendingFocus.current;
    pendingFocus.current = null;

    if (index === null) {
      return;
    }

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

    if (favorites.length === 1) {
      setEmptyVisible(true);
    }

    remove(favorite);
  }

  if (!favorites.length && !emptyVisible && !persistenceFailed) {
    return null;
  }

  const classes = ['scan-favorites', className].filter(Boolean).join(' ');

  if (!favorites.length) {
    const empty = emptyVisible ? (
      <div ref={emptyRef} className={`${classes} scan-favorites--empty`} role="status" tabIndex={-1}>
        <Star size={15} aria-hidden="true" />
        <p>В избранном пока пусто. Добавляйте проверки звёздочкой рядом с записью.</p>
      </div>
    ) : null;

    if (!persistenceFailed) {
      return empty;
    }

    return (
      <div className="grid min-w-0 gap-2">
        <FavoritesPersistenceNotice onRetry={retryPersistence} />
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
          {favorites.length}/{SCAN_FAVORITES_LIMIT}
        </span>
        <span className="scan-favorites__sr">
          {persistenceFailed
            ? `В этой вкладке ${favorites.length} из ${SCAN_FAVORITES_LIMIT}, изменения не сохранены в браузере`
            : `Сохранено ${favorites.length} из ${SCAN_FAVORITES_LIMIT}`}
        </span>
      </h2>
      {persistenceFailed ? <FavoritesPersistenceNotice onRetry={retryPersistence} /> : null}
      <ul className="scan-favorites__items" onClickCapture={guard}>
        {favorites.map((favorite, index) => (
          <FavoriteItem
            key={favorite.id}
            favorite={favorite}
            demo={demo}
            current={currentRows.has(
              favoriteKey(favorite.kind === 'github' ? 'github' : 'image', favorite.id),
            )}
            row={rows.get(favoriteKey(favorite.kind === 'github' ? 'github' : 'image', favorite.id))}
            linkRef={(node) => {
              linkRefs.current[index] = node;
            }}
            onRemove={(event) => handleRemove(event, favorite, index)}
          />
        ))}
      </ul>
    </section>
  );
}
