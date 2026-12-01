import { loadSavedSbomReport } from '@/features/scans/saved-report/model/readSavedReport';
import type { CheckedSbom, SbomMetadata } from '@/features/scans/saved-report/model/types';
import type { ScanStatus, ScanTransport } from '@/shared/api/scans/scanTransport';

// Paging and filters are view coordinates, not properties of the saved inventory.
function metadataKey(report: SbomMetadata) {
  return JSON.stringify([
    report.image,
    report.platform,
    report.profile,
    report.coverage,
    report.checkedAt,
    report.scannerVersion,
    report.os.name,
    report.os.version,
    report.componentCount,
  ]);
}

export async function collectSbomExport(
  transport: ScanTransport,
  status: ScanStatus,
  displayed: CheckedSbom,
  signal: AbortSignal,
) {
  if (transport.kind !== 'live' || !transport.capabilities.list) throw new Error('Нет доступа к экспорту');
  const saved = await loadSavedSbomReport(transport, status, signal);
  signal.throwIfAborted();
  if (!saved || !status.digest || metadataKey(saved.metadata) !== metadataKey(displayed)) {
    throw new Error('Не удалось подтвердить состав образа');
  }
  const { image, platform, os, checkedAt, scannerVersion, componentCount } = saved.metadata;
  return {
    scanId: status.scanId,
    image,
    digest: status.digest,
    platform,
    os,
    checkedAt,
    scannerVersion,
    componentCount,
    components: saved.rows.map(({ ecosystem, name, version }) => ({ ecosystem, name, version })),
  };
}

export function downloadSbom(inventory: Awaited<ReturnType<typeof collectSbomExport>>) {
  const link = document.createElement('a');
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(inventory, null, 2)], { type: 'application/json' }),
  );
  try {
    link.href = url;
    link.download = `sbom-${inventory.scanId}.json`;
    document.body.append(link);
    link.click();
  } finally {
    link.remove();
    // Let the browser consume the URL before releasing it.
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }
}
