import type { ArchiveInspection, ArchiveOmissionReason } from './contract';
import { ARCHIVE_LIMITS, throwIfAborted } from './guards';
import { comparePriority, staticInputKind, type ArchiveFile, type RankedFile } from './inputPolicy';
import { visitTarFiles } from './tar';
import { isSupportedText } from './text';

const OMITTED_DIRECTORIES = new Set([
  '.git',
  '.next',
  '.nuxt',
  '.output',
  '.svelte-kit',
  '.venv',
  '__pycache__',
  'bower_components',
  'build',
  'coverage',
  'dist',
  'node_modules',
  'out',
  'target',
  'vendor',
  'venv',
]);
const LOCKFILE_BYTES = 2 * 1024 ** 2;
const LOCK_TYPES: Record<string, string> = {
  'package-lock.json': 'npm',
  'pnpm-lock.yaml': 'pnpm',
  'yarn.lock': 'yarn',
  'bun.lock': 'bun',
};
const INPUT_PRIORITY = { configuration: 1, credential: 2, text: 3, other: 4 };

type ArchiveSummary = ArchiveInspection['archive'];
type Candidate = RankedFile & { scopeKind: ReturnType<typeof staticInputKind>; isLockfile: boolean };
type MissedReason = Exclude<ArchiveOmissionReason, 'nonRegular' | 'excludedDirectory'>;

function recordMissed(archive: ArchiveSummary, candidate: Candidate, reason: MissedReason) {
  archive.omissions[reason] += 1;
  const { missedCounts } = archive;

  if (candidate.isLockfile) {
    missedCounts.dependencies += 1;
  }

  if (candidate.scopeKind !== 'other') {
    missedCounts.secrets += 1;
  }

  if (candidate.scopeKind === 'configuration') {
    missedCounts.configuration += 1;
  }

  archive.omitted.push({ path: candidate.path, reason });
}

function textCandidate(archive: ArchiveSummary, path: string, name: string, bytes: Uint8Array) {
  const supportedLockfile = LOCK_TYPES[name] !== undefined;
  const lockfileBudget = supportedLockfile || name === 'npm-shrinkwrap.json';
  const candidate: Candidate = {
    path,
    bytes,
    scopeKind: staticInputKind(name),
    isLockfile:
      lockfileBudget || name === 'go.sum' || /(?:\.lock(?:b|file)?|[-.]lock\.(?:json|ya?ml))$/i.test(name),
    priority: supportedLockfile ? 0 : INPUT_PRIORITY[staticInputKind(name, bytes.length)],
  };

  if (bytes.length > (lockfileBudget ? LOCKFILE_BYTES : ARCHIVE_LIMITS.textFileBytes)) {
    recordMissed(archive, candidate, 'perFileLimit');

    return null;
  }

  return candidate;
}

function selectTextFiles(
  candidates: Candidate[],
  archive: ArchiveSummary,
  signal?: AbortSignal,
): ArchiveFile[] {
  const selected = new Set<Candidate>();
  let bytesRemaining = ARCHIVE_LIMITS.textTotalBytes;
  const prioritized = [...candidates].sort(comparePriority);
  for (const [index, candidate] of prioritized.entries()) {
    if (index % 128 === 0) {
      throwIfAborted(signal);
    }

    // Unsupported text takes precedence even after the shared budget is exhausted.
    if (!isSupportedText(candidate.bytes)) {
      recordMissed(archive, candidate, 'unsupportedText');
      continue;
    }

    if (candidate.bytes.length > bytesRemaining) {
      recordMissed(archive, candidate, 'totalTextLimit');
      continue;
    }

    selected.add(candidate);
    bytesRemaining -= candidate.bytes.length;
  }

  // The next two stages see selected files in original tar order.
  return candidates
    .filter((candidate) => selected.has(candidate))
    .map(({ path, bytes }) => ({ path, bytes }));
}

export function readArchive(tar: Uint8Array, signal?: AbortSignal) {
  const archive: ArchiveSummary = {
    trackedFiles: 0,
    inspectedFiles: 0,
    omittedFiles: 0,
    omissions: {
      nonRegular: 0,
      excludedDirectory: 0,
      unsupportedText: 0,
      perFileLimit: 0,
      totalTextLimit: 0,
    },
    omitted: [],
    missedCounts: { dependencies: 0, secrets: 0, configuration: 0 },
  };
  const candidates: Candidate[] = [];

  function collectFile(path: string, parts: readonly string[], bytes: Uint8Array, regular: boolean) {
    archive.trackedFiles += 1;

    if (!regular) {
      archive.omissions.nonRegular += 1;
      archive.omitted.push({ path, reason: 'nonRegular' });

      return;
    }

    if (parts.slice(1, -1).some((part) => OMITTED_DIRECTORIES.has(part.toLowerCase()))) {
      archive.omissions.excludedDirectory += 1;
      archive.omitted.push({ path, reason: 'excludedDirectory' });

      return;
    }

    const candidate = textCandidate(archive, path, parts.at(-1)!, bytes);

    if (candidate) {
      candidates.push(candidate);
    }
  }

  visitTarFiles(tar, collectFile, signal);
  const files = selectTextFiles(candidates, archive, signal);
  archive.inspectedFiles = files.length;
  archive.omittedFiles = archive.trackedFiles - files.length;

  return { archive, files };
}
