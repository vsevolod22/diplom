import { constants } from 'node:fs';
import { lstat, open, readdir, rm, statfs, type FileHandle } from 'node:fs/promises';
import { ArchiveAttemptBudget } from './archive-budget.js';
import { ArchiveRejected, type ArchiveResourceProfile } from './layer-tar-validator.js';

export function openArchiveOutput(path: string) {
  return open(path, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o600);
}

// The error path must release the output without masking the first close error.
export async function closeAfterInputFailure(output: FileHandle | undefined, cause: unknown): Promise<never> {
  try {
    await output?.close();
  } catch {
    // Both files failed to close.
  }

  throw cause;
}

export function assertArchiveOwner(info: { mode: number; uid: number }) {
  if (info.mode & 0o077 || info.uid !== process.getuid?.()) {
    throw new ArchiveRejected();
  }
}

export async function recoverArchiveScratch(): Promise<void> {
  const root = '/tmp/trivy/jobs';
  try {
    const info = await lstat(root);

    if (!info.isDirectory() || info.isSymbolicLink()) {
      throw new ArchiveRejected();
    }

    assertArchiveOwner(info);
    for (const entry of await readdir(root, { withFileTypes: true })) {
      if (
        !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(entry.name) ||
        !entry.isDirectory()
      ) {
        throw new ArchiveRejected();
      }

      await rm(`${root}/${entry.name}`, { recursive: true, force: true });
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
      throw new ArchiveRejected();
    }
  }
}

export function createArchiveScratch(directory: string, profile: ArchiveResourceProfile) {
  const budget = new ArchiveAttemptBudget(undefined, profile);

  // Charge the attempt first, then check free space on the actual scratch filesystem.
  async function reserve(bytes: number) {
    budget.reserve(bytes);
    const filesystem = await statfs(directory);

    if (filesystem.bavail * filesystem.bsize < bytes + 16 * 1024 ** 2) {
      throw new ArchiveRejected(undefined, {
        reason: 'RESOURCE_LIMIT',
        stage: 'archive',
        resource: 'scratch_bytes',
      });
    }
  }

  return { budget, reserve };
}

export type ArchiveScratch = ReturnType<typeof createArchiveScratch>;
