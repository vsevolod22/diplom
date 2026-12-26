import { Box, GitCommitHorizontal, X } from 'lucide-react';
import type { MouseEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  formatScanTime,
  scanCommitTarget,
  scanImageTagReference,
  scanImageTarget,
} from '@/features/scans/scanDisplay';
import { stateLabels } from '@/features/scans/scanStateLabels';
import { useSubmittedImageTag } from '@/features/scans/submittedImageTag';
import {
  scanFavoriteHref,
  scanFavoriteLabel,
  shortScanFavoriteId,
  type ScanFavorite,
} from '../../../scanFavorites';
import type { FavoriteRow } from '../useFavoriteRows';

const kindIcons = { docker: Box, github: GitCommitHorizontal } as const;

function useFavoriteTarget(row: FavoriteRow | undefined, demo: boolean) {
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

  return { title, target, digest: image?.digest };
}

export function FavoriteItem({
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
  const { title, target, digest } = useFavoriteTarget(row, demo);
  const unconfirmed = !current && (row?.state === 'running' || row?.state === 'queued');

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
          {row ? (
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
              {digest ? <code title={digest}>{digest.slice(0, 19)}…</code> : null}
            </div>
          ) : (
            <>
              <code>ID {shortScanFavoriteId(favorite.id)}</code>
              <span>Данные проверки ещё не загружены</span>
            </>
          )}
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
