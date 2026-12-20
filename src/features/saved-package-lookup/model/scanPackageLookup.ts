import { loadSavedSbomReport } from '@/features/saved-report';
import type { SbomRow } from '@/features/saved-report';
import { ScanAccessError, ScanNotFoundError } from '@/shared/api/scans/httpScanTransport';
import { pinnedPublicImage } from '@/shared/api/scans/publicImageProfile';
import type { ScanTransport } from '@/shared/api/scans/scanTransport';
import type { PackageQuery } from './packageQuery';

export const PACKAGE_LOOKUP_LIMIT = 12;
export type PackageSource = { scanId: string; image: string; platform: string };
export type PackageLookup =
  | { kind: 'verified'; versions: SbomRow[]; checkedAt: string }
  | { kind: 'unavailable'; reason: 'not-found' | 'not-checked' | 'unconfirmed'; checkedAt: null };

export async function lookupSavedPackage(
  transport: ScanTransport,
  source: PackageSource,
  query: PackageQuery,
  signal: AbortSignal,
): Promise<PackageLookup> {
  signal.throwIfAborted();

  if (!pinnedPublicImage.safeParse(source.image).success) {
    return unavailable('unconfirmed');
  }

  try {
    const status = await transport.get(source.scanId, signal);
    signal.throwIfAborted();

    if (
      status.scanId !== source.scanId ||
      status.imageReference !== source.image ||
      status.platform !== source.platform ||
      source.image.split('@')[1] !== status.digest
    ) {
      return unavailable('unconfirmed');
    }

    const report = await loadSavedSbomReport(transport, status, signal);
    signal.throwIfAborted();

    if (!report) {
      return unavailable('not-checked');
    }

    return {
      kind: 'verified',
      checkedAt: report.metadata.checkedAt,
      versions: report.rows.filter((row) => row.ecosystem === query.ecosystem && row.name === query.name),
    };
  } catch (error) {
    signal.throwIfAborted();

    if (error instanceof ScanAccessError) {
      throw error;
    }

    return unavailable(error instanceof ScanNotFoundError ? 'not-found' : 'unconfirmed');
  }
}

function unavailable(reason: Extract<PackageLookup, { kind: 'unavailable' }>['reason']): PackageLookup {
  return { kind: 'unavailable', reason, checkedAt: null };
}

export async function lookupSavedPackages(
  transport: ScanTransport,
  sources: readonly PackageSource[],
  query: PackageQuery,
  signal: AbortSignal,
): Promise<PackageLookup[]> {
  if (sources.length > PACKAGE_LOOKUP_LIMIT) {
    throw new RangeError('Too many saved package reports');
  }

  const controller = new AbortController();
  const abort = () => controller.abort(signal.reason);
  signal.addEventListener('abort', abort, { once: true });
  try {
    signal.throwIfAborted();
    const result: PackageLookup[] = [];
    for (let i = 0; i < sources.length; i += 3) {
      const batch = sources.slice(i, i + 3);
      result.push(
        ...(await Promise.all(
          batch.map((source) => lookupSavedPackage(transport, source, query, controller.signal)),
        )),
      );
    }

    return result;
  } catch (error) {
    controller.abort();
    throw error;
  } finally {
    signal.removeEventListener('abort', abort);
  }
}
