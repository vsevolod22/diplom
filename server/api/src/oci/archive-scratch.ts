import { randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { lstat, mkdir, open, readdir, rm, statfs } from 'node:fs/promises';
import { ArchiveAttemptBudget } from './archive-budget.js';
import { ArchiveRejected, type ArchiveResourceProfile } from './layer-tar-validator.js';

export function openArchiveOutput(path: string) {
  return open(path, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o600);
}

function checkOwner(info: { mode: number; uid: number }) {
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

    checkOwner(info);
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

export async function createArchiveScratch(root: string, profile: ArchiveResourceProfile) {
  await mkdir(root, { recursive: true, mode: 0o700 });
  const rootHandle = await open(root, constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW);
  try {
    checkOwner(await rootHandle.stat());
  } finally {
    await rootHandle.close();
  }

  const directory = `${root}/${randomUUID()}`;
  await mkdir(directory, { mode: 0o700 });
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

  return { directory, budget, reserve };
}

export type ArchiveScratch = Awaited<ReturnType<typeof createArchiveScratch>>;
