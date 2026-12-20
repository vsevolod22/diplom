import { loadSavedSbomReport } from '@/features/saved-report';
import type { CheckedSbom, SbomMetadata } from '@/features/saved-report';
import { sbomRowKey } from '@/features/saved-report/sbom-row';
import type { ScanStatus, ScanTransport } from '@/shared/api/scans/scanTransport';
import { downloadJsonFile } from '@/shared/utils/downloadJsonFile';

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
  if (transport.kind !== 'live' || !transport.capabilities.list) {
    throw new Error('Нет доступа к экспорту');
  }

  const saved = await loadSavedSbomReport(transport, status, signal);
  signal.throwIfAborted();

  if (!saved || !status.digest || metadataKey(saved.metadata) !== metadataKey(displayed)) {
    throw new Error('Не удалось подтвердить состав образа');
  }

  // The displayed page may be filtered or sorted differently. Its package
  // coordinates must still belong to the full inventory being downloaded.
  const savedPackages = new Set(saved.rows.map(sbomRowKey));

  if (displayed.components.some((row) => !savedPackages.has(sbomRowKey(row)))) {
    throw new Error('Сохранённый состав не совпадает с открытой страницей');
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
  downloadJsonFile(`sbom-${inventory.scanId}.json`, JSON.stringify(inventory, null, 2));
}
