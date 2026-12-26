import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import { lstat, open, stat } from 'node:fs/promises';
import type { ArchiveBinding } from '../oci/archive-identity.js';
import { ARCHIVE_LIMITS } from '../oci/layer-tar-validator.js';
import { publicReceiptLimits } from '../oci/public-image-policy.js';
import type { ArchiveCheck } from '../scans/scan-checks.js';
import { runArchiveProcess } from './archive-process.js';
import { LEGACY_DB_POLICY } from './cve-db-policy.mjs';
import { hasPinnedScanner } from './scanner-version.js';
import { preflightVulnDbBundle } from './vuln-db-bundle.js';
import type { VulnScanOptions } from './vuln-worker.js';

// Verify the immutable archive again before every subprocess invocation.
async function verifiedArchive(binding: ArchiveBinding): Promise<void> {
  const file = await open(binding.archivePath, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const before = await file.stat();

    if (
      !before.isFile() ||
      before.size > (publicReceiptLimits(binding.receipt) ?? ARCHIVE_LIMITS).archiveBytes ||
      before.mode & 0o222
    ) {
      throw new Error('Invalid archive');
    }

    const hash = createHash('sha256');
    for await (const chunk of file.createReadStream({ autoClose: false })) {
      hash.update(chunk);
    }
    const after = await file.stat();

    if (
      `sha256:${hash.digest('hex')}` !== binding.receipt.archiveSha256 ||
      before.size !== after.size ||
      before.ino !== after.ino ||
      before.mtimeMs !== after.mtimeMs ||
      before.ctimeMs !== after.ctimeMs
    ) {
      throw new Error('Invalid archive');
    }
  } finally {
    await file.close();
  }
}

export async function verifiedDb(options: VulnScanOptions) {
  const result = await preflightVulnDbBundle({
    ...options.trust,
    directory: options.releaseDir,
    policy: options.policy ?? LEGACY_DB_POLICY,
  });
  const mount = await lstat(`${options.cacheDir}/db`);

  if (!mount.isDirectory() || mount.isSymbolicLink()) {
    throw new Error('Invalid DB mount');
  }

  for (const name of ['metadata.json', 'trivy.db']) {
    const source = await stat(`${options.releaseDir}/db/${name}`),
      mounted = await lstat(`${options.cacheDir}/db/${name}`);

    if (
      !mounted.isFile() ||
      mounted.isSymbolicLink() ||
      source.dev !== mounted.dev ||
      source.ino !== mounted.ino
    ) {
      throw new Error('Invalid DB mount');
    }
  }

  return result.identity;
}

export async function invokeArchiveScanner(
  check: ArchiveCheck,
  binding: ArchiveBinding,
  directory: string,
  signal: AbortSignal,
): Promise<unknown> {
  await verifiedArchive(binding);

  return runArchiveProcess(check, binding.archivePath, directory, signal);
}

export function requireArchiveScanner(): void {
  if (!hasPinnedScanner()) {
    throw new Error('Archive scanner unavailable');
  }
}
