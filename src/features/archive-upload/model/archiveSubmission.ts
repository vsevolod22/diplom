import type { Attachment, Selection } from './archiveInput';
import type { ArchiveInput } from './uploadArchive';

export const optionalAttachments = ['dockerfile', 'signature'] as const;
export type ArchiveSelections = Record<Attachment, Selection>;

type Submission = { invalid: Attachment } | { input: ArchiveInput };

export function prepareArchiveSubmission(imageReference: string, files: ArchiveSelections): Submission {
  const archive = files.archive.file;

  if (!archive) {
    return { invalid: 'archive' };
  }

  const invalid = optionalAttachments.find((kind) => files[kind].error);

  if (invalid) {
    return { invalid };
  }

  return {
    input: { imageReference, archive, dockerfile: files.dockerfile.file, signature: files.signature.file },
  };
}
