import type { PackageQuery } from '@/features/saved-package-lookup/query';

export function PackageLabel({ query }: { query: PackageQuery }) {
  return (
    <p>
      Искомый пакет: <strong>{query.ecosystem}</strong> / <code>{query.name}</code> /{' '}
      <code>{query.version}</code>
    </p>
  );
}
