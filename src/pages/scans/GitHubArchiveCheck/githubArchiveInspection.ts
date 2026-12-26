// Browser mirror of public/github-source-coverage.mjs. Only paths, counts, reasons
// and the digest leave this operation; the expanded archive stays local.
import { inflateArchive, sha256Hex } from './inspection/compressedArchive';
import type { ArchiveInspection } from './inspection/contract';
import {
  ArchiveInspectionError,
  checkCompressedSize,
  isArchiveInspectionAbort,
  throwIfAborted,
} from './inspection/guards';
import { readArchive } from './inspection/selection';
import { inspectStage, stageOmissions } from './inspection/stages';

export {
  ARCHIVE_REASON_LABELS,
  STAGE_REASON_LABELS,
  type ArchiveInspection,
  type ArchiveOmissionReason,
  type OmittedFile,
  type SkippedFile,
  type StageInspection,
  type StageSkipReason,
} from './inspection/contract';
export { ARCHIVE_LIMITS, ArchiveInspectionError, isArchiveInspectionAbort } from './inspection/guards';

export async function inspectGitHubSourceArchive(
  compressed: Uint8Array,
  signal?: AbortSignal,
): Promise<ArchiveInspection> {
  checkCompressedSize(compressed.length);
  throwIfAborted(signal);
  try {
    const sha256 = await sha256Hex(compressed);
    throwIfAborted(signal);
    const tar = await inflateArchive(compressed, signal);
    throwIfAborted(signal);
    const { archive, files } = readArchive(tar, signal);
    const secrets = inspectStage(files, 'secrets', signal);
    const configuration = inspectStage(files, 'configuration', signal);
    secrets.archiveOmitted = stageOmissions(archive.omitted, 'secrets');
    configuration.archiveOmitted = stageOmissions(archive.omitted, 'configuration');
    throwIfAborted(signal);

    return { sha256, archive, secrets, configuration };
  } catch (error) {
    if (error instanceof ArchiveInspectionError || isArchiveInspectionAbort(error)) {
      throw error;
    }

    throw new ArchiveInspectionError('Некорректный архив tar.gz.');
  }
}
