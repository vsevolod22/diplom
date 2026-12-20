import { isUtf8 } from 'node:buffer';
import { crc32, inflateRawSync } from 'node:zlib';
import { githubDependencyLockType, isGitHubDependencyLockName } from './github-dependency-locks.js';
import { githubStaticInputKind } from './github-static-checks.js';

export const GITHUB_LOCKFILE_BYTES = 2 * 1024 ** 2;

const LIMITS = {
  compressedBytes: 32 * 1024 ** 2,
  expandedBytes: 96 * 1024 ** 2,
  entries: 10_000,
  pathBytes: 512,
  pathDepth: 64,
  paxBytes: 4 * 1024,
  paxFieldBytes: 1_024,
  gzipNameBytes: 512,
  textFileBytes: 256 * 1024,
  textTotalBytes: 16 * 1024 ** 2,
};

const TAR_BLOCK = 512;
const ZERO_BLOCK = Buffer.alloc(TAR_BLOCK);
const USTAR_MAGIC = Buffer.from('ustar\0' + '00', 'ascii');
const ENTRY_TYPES = new Set(['0', '1', '2', '3', '4', '5', '6']);
const GLOBAL_PAX_KEYS = new Set(['comment', 'mtime']);
const LOCAL_PAX_KEYS = new Set(['path', 'linkpath', 'mtime']);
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

const utf8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
// eslint-disable-next-line no-control-regex -- Control characters are not valid archive metadata.
const metadataControls = /[\x00-\x1f\x7f-\x9f]/;
// eslint-disable-next-line no-control-regex -- Allow ordinary source whitespace, reject binary controls.
const binaryControls = /[\x00-\x08\x0b-\x0c\x0e-\x1f\x7f-\x9f]/;

type SourceFile = { path: string; bytes: Buffer };
type StaticInputKind = ReturnType<typeof githubStaticInputKind>;
type SourceCandidate = SourceFile & {
  kind: StaticInputKind;
  /** Name-only classification used to record which check lost an input. */
  scopeKind: StaticInputKind;
  isLockfile: boolean;
  priority: number;
};
type ArchiveOmissions = {
  nonRegular: number;
  excludedDirectory: number;
  unsupportedText: number;
  perFileLimit: number;
  totalTextLimit: number;
};
type MissedChecks = { dependencies: boolean; secrets: boolean; configuration: boolean };
type MissedCounts = { dependencies: number; secrets: number; configuration: number };
type SourceArchive = {
  files: ReadonlyArray<SourceFile>;
  trackedFiles: number;
  omittedFiles: number;
  omissions: Readonly<ArchiveOmissions>;
  missedChecks: Readonly<MissedChecks>;
  missedCounts: Readonly<MissedCounts>;
};

export class GitHubSourceArchiveError extends Error {
  readonly code = 'GITHUB_SOURCE_ARCHIVE_REJECTED';

  constructor() {
    super('GitHub source archive rejected');
    this.name = 'GitHubSourceArchiveError';
  }
}

function reject(): never {
  throw new GitHubSourceArchiveError();
}

function inflateArchive(compressed: Buffer): Buffer {
  if (!Buffer.isBuffer(compressed) || compressed.length < 20 || compressed.length > LIMITS.compressedBytes) {
    return reject();
  }

  const flags = compressed[3];

  if (compressed[0] !== 31 || compressed[1] !== 139 || compressed[2] !== 8 || (flags !== 0 && flags !== 8)) {
    return reject();
  }

  const trailer = compressed.length - 8;
  const expectedBytes = compressed.readUInt32LE(trailer + 4);

  if (expectedBytes < 3 * TAR_BLOCK || expectedBytes > LIMITS.expandedBytes || expectedBytes % TAR_BLOCK) {
    return reject();
  }

  let start = 10;

  if (flags === 8) {
    // Gzip's original filename is bounded framing metadata and is never decoded.
    const nameEnd = compressed
      .subarray(start, Math.min(trailer, start + LIMITS.gzipNameBytes + 1))
      .indexOf(0);

    if (nameEnd < 0) {
      return reject();
    }

    start += nameEnd + 1;
  }

  if (start >= trailer) {
    return reject();
  }

  // As with the OCI decoder, require one gzip member and verify its whole trailer.
  // Node's types omit the return shape for the documented `info: true` overload.
  const { buffer, engine } = inflateRawSync(compressed.subarray(start, trailer), {
    info: true,
    maxOutputLength: expectedBytes,
  }) as unknown as { buffer: Buffer; engine: { bytesWritten: number } };

  if (
    engine.bytesWritten !== trailer - start ||
    buffer.length !== expectedBytes ||
    crc32(buffer) !== compressed.readUInt32LE(trailer)
  ) {
    return reject();
  }

  return buffer;
}

function hasNonZero(bytes: Buffer): boolean {
  for (let index = 0; index < bytes.length; index++) {
    if (bytes[index] !== 0) {
      return true;
    }
  }

  return false;
}

function readOctal(bytes: Buffer): number {
  const match = /^ *([0-7]+)[\0 ]*$/.exec(bytes.toString('latin1'));

  if (!match) {
    return reject();
  }

  return Number.parseInt(match[1], 8);
}

function readTarMember(tar: Buffer, offset: number, header: Buffer) {
  if (!header.subarray(257, 265).equals(USTAR_MAGIC)) {
    return reject();
  }

  let checksum = 0;
  for (let index = 0; index < TAR_BLOCK; index++) {
    checksum += index >= 148 && index < 156 ? 32 : header[index];
  }

  if (checksum !== readOctal(header.subarray(148, 156))) {
    return reject();
  }

  const size = readOctal(header.subarray(124, 136));
  const start = offset + TAR_BLOCK;
  const end = start + size;
  const next = start + Math.ceil(size / TAR_BLOCK) * TAR_BLOCK;

  if (next > tar.length || hasNonZero(tar.subarray(end, next))) {
    return reject();
  }

  return { type: String.fromCharCode(header[156] || 48), bytes: tar.subarray(start, end), next };
}

function readPax(bytes: Buffer, allowed: ReadonlySet<string>): ReadonlyMap<string, string> {
  if (!bytes.length || bytes.length > LIMITS.paxBytes) {
    return reject();
  }

  const records = new Map<string, string>();
  for (let offset = 0; offset < bytes.length; ) {
    const space = bytes.indexOf(32, offset);

    if (space <= offset || space - offset > 4) {
      return reject();
    }

    const length = bytes.toString('latin1', offset, space);

    if (!/^[1-9][0-9]*$/.test(length)) {
      return reject();
    }

    const end = offset + Number(length);

    if (end <= space + 3 || end > bytes.length || bytes[end - 1] !== 10) {
      return reject();
    }

    const record = utf8.decode(bytes.subarray(space + 1, end - 1));
    const equals = record.indexOf('=');

    if (equals < 1) {
      return reject();
    }

    const key = record.slice(0, equals);
    const value = record.slice(equals + 1);

    if (!allowed.has(key) || records.has(key) || !value || Buffer.byteLength(value) > LIMITS.paxFieldBytes) {
      return reject();
    }

    if (metadataControls.test(value)) {
      return reject();
    }

    records.set(key, value);
    offset = end;
  }

  return records;
}

function readTarNameField(field: Buffer): string {
  const nul = field.indexOf(0);

  if (nul < 0) {
    return utf8.decode(field);
  }

  if (hasNonZero(field.subarray(nul))) {
    return reject();
  }

  return utf8.decode(field.subarray(0, nul));
}

function readTarName(header: Buffer): string {
  const name = readTarNameField(header.subarray(0, 100));
  const prefix = readTarNameField(header.subarray(345, 500));

  if (!name) {
    return reject();
  }

  return prefix ? `${prefix}/${name}` : name;
}

function splitPath(path: string): string[] {
  if (
    Buffer.byteLength(path) > LIMITS.pathBytes ||
    metadataControls.test(path) ||
    /[\\:\u202a-\u202e\u2066-\u2069]/u.test(path)
  ) {
    return reject();
  }

  const parts = path.split('/');

  if (parts.length > LIMITS.pathDepth || parts.some((part) => !part || part === '.' || part === '..')) {
    return reject();
  }

  return parts;
}

function validateParentDirectories(paths: ReadonlyMap<string, boolean>): void {
  for (const path of paths.keys()) {
    for (let slash = path.lastIndexOf('/'); slash >= 0; slash = path.lastIndexOf('/', slash - 1)) {
      const directory = paths.get(path.slice(0, slash));

      if (directory === false) {
        reject();
      }

      if (directory === true) {
        break;
      }
    }
  }
}

const staticInputPriority = { configuration: 1, credential: 2, text: 3, other: 4 } satisfies Record<
  StaticInputKind,
  number
>;

function recordMissedChecks(missed: MissedChecks, counts: MissedCounts, candidate: SourceCandidate): void {
  if (candidate.isLockfile) {
    missed.dependencies = true;
    counts.dependencies++;
  }

  if (candidate.scopeKind !== 'other') {
    missed.secrets = true;
    counts.secrets++;
  }

  if (candidate.scopeKind === 'configuration') {
    missed.configuration = true;
    counts.configuration++;
  }
}

function selectTextFiles(
  candidates: readonly SourceCandidate[],
  omissions: ArchiveOmissions,
  missedChecks: MissedChecks,
  missedCounts: MissedCounts,
): SourceFile[] {
  const selected = new Set<SourceCandidate>();
  let bytesRemaining = LIMITS.textTotalBytes;

  const prioritized = [...candidates].sort(
    (left, right) => left.priority - right.priority || left.bytes.length - right.bytes.length,
  );
  for (const candidate of prioritized) {
    // Validate before testing the shared budget so unsupported bytes do not
    // count as eligible text missed by that budget.
    if (!isUtf8(candidate.bytes) || binaryControls.test(candidate.bytes.toString('utf8'))) {
      omissions.unsupportedText++;
      recordMissedChecks(missedChecks, missedCounts, candidate);
      continue;
    }

    if (candidate.bytes.length > bytesRemaining) {
      omissions.totalTextLimit++;
      recordMissedChecks(missedChecks, missedCounts, candidate);
      continue;
    }

    selected.add(candidate);
    bytesRemaining -= candidate.bytes.length;
  }

  // Preserve archive order and copy only the selected bytes out of the expanded tar.
  return candidates
    .filter((candidate) => selected.has(candidate))
    .map(({ path, bytes }) => ({ path, bytes: Buffer.from(bytes) }));
}

function readTar(tar: Buffer, expectedCommitSha: string | undefined): SourceArchive {
  const candidates: SourceCandidate[] = [];
  const paths = new Map<string, boolean>();
  const omissions: ArchiveOmissions = {
    nonRegular: 0,
    excludedDirectory: 0,
    unsupportedText: 0,
    perFileLimit: 0,
    totalTextLimit: 0,
  };
  const missedChecks: MissedChecks = { dependencies: false, secrets: false, configuration: false };
  const missedCounts: MissedCounts = { dependencies: 0, secrets: 0, configuration: 0 };
  let entries = 0;
  let trackedFiles = 0;
  let root: string | undefined;
  let globalPax: ReadonlyMap<string, string> | undefined;
  let pax: ReadonlyMap<string, string> | undefined;

  for (let offset = 0; offset < tar.length; ) {
    const header = tar.subarray(offset, offset + TAR_BLOCK);

    if (header.equals(ZERO_BLOCK)) {
      if (
        !root ||
        pax ||
        tar.length - offset < 2 * TAR_BLOCK ||
        hasNonZero(tar.subarray(offset + TAR_BLOCK))
      ) {
        return reject();
      }

      validateParentDirectories(paths);
      const files = selectTextFiles(candidates, omissions, missedChecks, missedCounts);

      return {
        files,
        trackedFiles,
        omittedFiles: trackedFiles - files.length,
        omissions,
        missedChecks,
        missedCounts,
      };
    }

    if (++entries > LIMITS.entries) {
      return reject();
    }

    const { type, bytes, next } = readTarMember(tar, offset, header);
    offset = next;

    if (type === 'g') {
      if (globalPax || root || pax) {
        return reject();
      }

      globalPax = readPax(bytes, GLOBAL_PAX_KEYS);
      continue;
    }

    if (type === 'x') {
      if (pax) {
        return reject();
      }

      pax = readPax(bytes, LOCAL_PAX_KEYS);
      continue;
    }

    const directory = type === '5';
    const regular = type === '0';

    if (!ENTRY_TYPES.has(type) || (!regular && bytes.length)) {
      return reject();
    }

    if (pax?.has('linkpath') && type !== '1' && type !== '2') {
      return reject();
    }

    const effectiveName = pax?.get('path') ?? readTarName(header);
    pax = undefined;
    const name = directory && effectiveName.endsWith('/') ? effectiveName.slice(0, -1) : effectiveName;
    const parts = splitPath(name);

    if (!root) {
      if (!directory || parts.length !== 1) {
        return reject();
      }

      if (expectedCommitSha !== undefined && globalPax?.get('comment') !== expectedCommitSha) {
        return reject();
      }

      root = parts[0];
      continue;
    }

    if (parts[0] !== root || parts.length === 1) {
      return reject();
    }

    const path = name.slice(root.length + 1);

    if (paths.has(path)) {
      return reject();
    }

    paths.set(path, directory);

    if (directory) {
      continue;
    }

    trackedFiles++;

    if (!regular) {
      omissions.nonRegular++;
      continue;
    }

    if (parts.slice(1, -1).some((part) => OMITTED_DIRECTORIES.has(part.toLowerCase()))) {
      omissions.excludedDirectory++;
      continue;
    }

    const basename = parts[parts.length - 1];
    const supportedLockfile = githubDependencyLockType(basename) !== undefined;
    const lockfileBudget = supportedLockfile || basename === 'npm-shrinkwrap.json';
    const kind = githubStaticInputKind(basename);
    const candidate: SourceCandidate = {
      path,
      bytes,
      kind,
      scopeKind: kind,
      isLockfile: isGitHubDependencyLockName(basename),
      priority: supportedLockfile ? 0 : staticInputPriority[githubStaticInputKind(basename, bytes.length)],
    };

    if (bytes.length > (lockfileBudget ? GITHUB_LOCKFILE_BYTES : LIMITS.textFileBytes)) {
      omissions.perFileLimit++;
      recordMissedChecks(missedChecks, missedCounts, candidate);
      continue;
    }

    candidates.push(candidate);
  }

  return reject();
}

/**
 * An expected lowercase 40-hex SHA must match the archive's single global PAX commit comment.
 * trackedFiles counts non-directory entries, excluding tar metadata. omittedFiles is
 * trackedFiles minus files.length. The internal omission counts record the first reason
 * per skipped member; oversized entries are not tested for UTF-8.
 */
export function readGitHubSourceArchive(compressed: Buffer, expectedCommitSha?: string): SourceArchive {
  if (
    expectedCommitSha !== undefined &&
    (typeof expectedCommitSha !== 'string' || !/^[0-9a-f]{40}$/.test(expectedCommitSha))
  ) {
    return reject();
  }

  try {
    return readTar(inflateArchive(compressed), expectedCommitSha);
  } catch (error) {
    if (error instanceof GitHubSourceArchiveError) {
      throw error;
    }

    return reject();
  }
}
