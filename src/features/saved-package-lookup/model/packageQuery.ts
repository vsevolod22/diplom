import type { SbomRow } from '@/features/saved-report';
import { reportEcosystem } from '@/shared/api/scans/publicImageProfile';

export type PackageQuery = SbomRow;

export function parsePackageQuery(ecosystem: string, name: string, version: string): PackageQuery | null {
  const kind = reportEcosystem.safeParse(ecosystem);
  const validField = (value: string, max: number) =>
    value.length > 0 &&
    value.length <= max &&
    !/\s/u.test(value) &&
    Array.from(value).every((char) => char >= ' ' && char !== '\u007f');
  const trimmedName = name.trim();
  const trimmedVersion = version.trim();

  return kind.success && validField(trimmedName, 128) && validField(trimmedVersion, 80)
    ? { ecosystem: kind.data, name: trimmedName, version: trimmedVersion }
    : null;
}
