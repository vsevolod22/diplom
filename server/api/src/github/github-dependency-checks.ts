import { spawn, type ChildProcess, type SpawnOptions } from 'node:child_process';
import { lstat, mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { isAbsolute, join, resolve } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { CURRENT_DB_POLICY } from '../worker/cve-db-policy.mjs';
import { plainObject } from '../worker/vuln-advisory.js';
import { assertDbFreshness, preflightVulnDbBundle } from '../worker/vuln-db-bundle.js';
import type { VulnScanOptions } from '../worker/vuln-worker.js';
import {
  githubDependencyLockType,
  isGitHubDependencyLockName,
  type GitHubDependencyLockType,
} from './github-dependency-locks.js';
import {
  GITHUB_ADVISORY_LIMIT,
  GITHUB_FIXED_VERSIONS_LIMIT,
  GITHUB_PACKAGE_LIMIT,
  githubPackageName,
  githubPackageVersion,
  githubReportPath,
  sanitizeGitHubAdvisorySummary,
  type GitHubAdvisory,
  type GitHubDependencyResult,
  type GitHubPackage,
  type GitHubVulnerabilityResult,
} from './github-report.js';
import { GITHUB_LOCKFILE_BYTES } from './github-source-archive.js';

const maxLocks = 32;
const maxTotalLockBytes = 8 * 1024 ** 2;
const maxOutputBytes = 8_000_000;
const scanTimeoutMs = 15_000;
const advisoryId = /^(?:CVE-\d{4}-\d{4,12}|GHSA-[a-z0-9]{4}(?:-[a-z0-9]{4}){2})$/i;
const severities = ['UNKNOWN', 'LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] as const;
const utf8 = new TextDecoder('utf-8', { fatal: true });

type SourceFile = { path: string; bytes: Buffer };
type Lock = { manifest: string; name: string; scannerType: GitHubDependencyLockType };
type StagedLock = Lock & { directory: string };
type VulnOptions = Omit<VulnScanOptions, 'timeoutMs' | 'signal'>;
type Options = { signal: AbortSignal; vuln?: VulnOptions; publicWorkerScratch?: boolean };
type Checks = { dependencies: GitHubDependencyResult; vulnerabilities: GitHubVulnerabilityResult };
type Coverage = 'checked' | 'partial' | 'failed';
type Launch = (command: string, args: string[], options: SpawnOptions) => ChildProcess;
// Supplied only by in-process tests. Production never takes launch or timeout from the request.
type Runtime = { launch?: Launch; scanTimeoutMs?: number };
type Scanner = { root: string; signal: AbortSignal; launch: Launch; timeoutMs: number };
type LockResult = { packages: unknown; vulnerabilities: unknown; incomplete: boolean };

function hasOnlyYarnRegistryDescriptors(bytes: Buffer): boolean {
  // With only yarn.lock, Trivy skips non-registry resolvers and scans aliases under the alias name.
  // Admit ordinary npm descriptors and Yarn Berry's root workspace marker.
  for (const rawLine of bytes.toString('utf8').split('\n')) {
    const line = rawLine.trim();

    if (line.startsWith('#') || !line.includes('@')) {
      continue;
    }

    const stanza = /^(.+):(?:[ \t]+#.*)?$/.exec(line)?.[1];

    if (!stanza) {
      continue;
    }

    for (const entry of stanza.split(', ')) {
      const descriptor = entry.trim().replace(/^"|"$/g, '');
      const specifier = /^(?:@[a-z\d._-]+\/)?[a-z\d._-]+@(.+)$/i.exec(descriptor)?.[1];

      if (specifier === 'workspace:.') {
        continue;
      }

      if (!specifier || !/^[a-z\d._*^~<>=|+ -]+$/i.test(specifier.replace(/^npm:/, ''))) {
        return false;
      }
    }
  }

  return true;
}

function selectLocks(files: ReadonlyArray<SourceFile>) {
  const locks: Array<Lock & { bytes: Buffer }> = [];
  const seen = new Set<string>();
  let bytes = 0;
  let skipped = false;
  for (const file of files) {
    const name = file.path.slice(file.path.lastIndexOf('/') + 1);
    const scannerType = githubDependencyLockType(name);

    if (!scannerType) {
      // Other lockfile families affect coverage, but are never staged.
      skipped ||= isGitHubDependencyLockName(name);
      continue;
    }

    if (
      !githubReportPath(file.path) ||
      seen.has(file.path) ||
      locks.length === maxLocks ||
      !Buffer.isBuffer(file.bytes) ||
      !file.bytes.length ||
      file.bytes.length > GITHUB_LOCKFILE_BYTES ||
      bytes + file.bytes.length > maxTotalLockBytes ||
      (scannerType === 'yarn' && !hasOnlyYarnRegistryDescriptors(file.bytes))
    ) {
      skipped = true;
      continue;
    }

    seen.add(file.path);
    bytes += file.bytes.length;
    locks.push({ manifest: file.path, name, scannerType, bytes: file.bytes });
  }

  return { locks, skipped };
}

function runTrivy(
  scanner: Scanner,
  cwd: string,
  args: string[],
  cap: number,
  timeout: number,
): Promise<Buffer | 'truncated' | null> {
  if (scanner.signal.aborted) {
    return Promise.resolve(null);
  }

  return new Promise((done) => {
    let child: ChildProcess;
    try {
      child = scanner.launch('/usr/local/bin/trivy', args, {
        cwd,
        shell: false,
        stdio: ['ignore', 'pipe', 'ignore'],
        env: { PATH: '/usr/local/bin:/usr/bin:/bin', HOME: scanner.root, TMPDIR: scanner.root },
        signal: scanner.signal,
        timeout,
        killSignal: 'SIGKILL',
      });
    } catch {
      done(null);

      return;
    }
    const chunks: Buffer[] = [];
    let bytes = 0;
    let truncated = false;
    let failed = false;
    const markFailed = () => {
      failed = true;
    };
    child.once('error', markFailed);
    child.stdout?.once('error', markFailed);
    child.stdout?.on('data', (chunk: Buffer) => {
      if (truncated) {
        return;
      }

      bytes += chunk.length;

      if (bytes <= cap) {
        chunks.push(chunk);

        return;
      }

      truncated = true;
      chunks.length = 0;
      child.kill('SIGKILL');
    });
    // Wait for the process and its streams to close before deleting its input.
    child.once('close', (code) => {
      if (scanner.signal.aborted) {
        done(null);
      } else if (truncated) {
        done('truncated');
      } else {
        done(code === 0 && !failed && child.stdout ? Buffer.concat(chunks, bytes) : null);
      }
    });
  });
}

function lockTarget(value: unknown, lock: StagedLock): boolean {
  return value === lock.name || value === `./${lock.name}` || value === join(lock.directory, lock.name);
}

function inventoryPackage(value: unknown, manifest: string): GitHubPackage | null {
  if (
    !plainObject(value) ||
    !githubPackageName(value.Name) ||
    !githubPackageVersion(value.Version) ||
    !plainObject(value.Identifier) ||
    typeof value.Identifier.PURL !== 'string' ||
    value.Identifier.PURL.length > 512
  ) {
    return null;
  }

  const match = /^pkg:npm\/([^?#]+)@([^/?#]+)$/.exec(value.Identifier.PURL);

  if (!match) {
    return null;
  }

  try {
    if (decodeURIComponent(match[1]) !== value.Name || decodeURIComponent(match[2]) !== value.Version) {
      return null;
    }
  } catch {
    return null;
  }

  return { manifest, name: value.Name, version: value.Version };
}

function lockResult(value: unknown, lock: StagedLock): LockResult | 'partial' | 'failed' {
  if (
    !plainObject(value) ||
    value.SchemaVersion !== 2 ||
    value.ArtifactType !== 'filesystem' ||
    value.ArtifactName !== lock.directory
  ) {
    return 'failed';
  }

  if (value.Results === undefined) {
    return 'partial';
  }

  if (!Array.isArray(value.Results)) {
    return 'failed';
  }

  const matches = value.Results.filter(
    (result) =>
      plainObject(result) &&
      result.Class === 'lang-pkgs' &&
      result.Type === lock.scannerType &&
      lockTarget(result.Target, lock),
  );

  if (matches.length !== 1) {
    return value.Results.length === 0 ? 'partial' : 'failed';
  }

  const { Packages, Vulnerabilities } = matches[0];

  return { packages: Packages, vulnerabilities: Vulnerabilities, incomplete: value.Results.length !== 1 };
}

function inventory(value: unknown, lock: StagedLock, add: (pkg: GitHubPackage) => void): Coverage {
  const result = lockResult(value, lock);

  if (typeof result === 'string') {
    return result;
  }

  if (!Array.isArray(result.packages)) {
    return 'partial';
  }

  let skipped = result.incomplete;
  for (const item of result.packages) {
    const pkg = inventoryPackage(item, lock.manifest);

    if (pkg) {
      add(pkg);
    } else {
      skipped = true;
    }
  }

  return skipped ? 'partial' : 'checked';
}

function reportedFix(value: unknown): Pick<GitHubAdvisory, 'fixedVersion' | 'fixedVersions'> | null {
  if (value == null || value === '') {
    return { fixedVersion: null };
  }

  if (githubPackageVersion(value)) {
    return { fixedVersion: value };
  }

  if (typeof value !== 'string' || value.length > GITHUB_FIXED_VERSIONS_LIMIT * 130) {
    return null;
  }

  // Trivy reports separate fixed versions for different release lines as a comma-separated list.
  const entries = value.split(',').map((entry) => entry.trim());

  if (entries.length > GITHUB_FIXED_VERSIONS_LIMIT || !entries.every(githubPackageVersion)) {
    return null;
  }

  const versions = [...new Set(entries)].sort();

  return versions.length === 1
    ? { fixedVersion: versions[0] }
    : { fixedVersion: null, fixedVersions: versions };
}

function advisorySummary(value: Record<string, unknown>): string | undefined {
  // Trivy titles are the most compact impact phrase; fall back to a bounded
  // Description excerpt. Both are sanitized before persistence or provider use.
  return sanitizeGitHubAdvisorySummary(value.Title) ?? sanitizeGitHubAdvisorySummary(value.Description);
}

function parseAdvisory(
  item: unknown,
  lock: StagedLock,
  packages: ReadonlySet<string>,
): { finding: GitHubAdvisory; incomplete: boolean } | null {
  if (
    !plainObject(item) ||
    typeof item.VulnerabilityID !== 'string' ||
    !advisoryId.test(item.VulnerabilityID) ||
    !githubPackageName(item.PkgName) ||
    !githubPackageVersion(item.InstalledVersion) ||
    !packages.has(`${item.PkgName}@${item.InstalledVersion}`)
  ) {
    return null;
  }

  // Keep a finding bound to a known package even if its severity or fix is unusable.
  const reportedSeverity = typeof item.Severity === 'string' ? item.Severity.toUpperCase() : undefined;
  const severity = severities.find((level) => level === reportedSeverity);
  const fix = reportedFix(item.FixedVersion);
  const id = item.VulnerabilityID.toUpperCase();
  const summary = advisorySummary(item);

  return {
    incomplete: !severity || !fix,
    finding: {
      manifest: lock.manifest,
      id: id.startsWith('GHSA-') ? `GHSA-${id.slice(5).toLowerCase()}` : id,
      packageName: item.PkgName,
      installedVersion: item.InstalledVersion,
      ...(fix ?? { fixedVersion: null }),
      severity: severity ?? 'UNKNOWN',
      ...(summary === undefined ? {} : { summary }),
    },
  };
}

function vulnerabilityFindings(
  value: unknown,
  lock: StagedLock,
  add: (finding: GitHubAdvisory) => void,
): Coverage {
  const result = lockResult(value, lock);

  if (typeof result === 'string') {
    return result;
  }

  if (result.vulnerabilities !== undefined && !Array.isArray(result.vulnerabilities)) {
    return 'failed';
  }

  if (!Array.isArray(result.packages)) {
    return 'partial';
  }

  const packages = new Set<string>();
  let incomplete = result.incomplete;
  for (const pkg of result.packages) {
    if (plainObject(pkg) && githubPackageName(pkg.Name) && githubPackageVersion(pkg.Version)) {
      packages.add(`${pkg.Name}@${pkg.Version}`);
    } else {
      incomplete = true;
    }
  }
  for (const item of result.vulnerabilities ?? []) {
    const parsed = parseAdvisory(item, lock, packages);

    if (!parsed) {
      incomplete = true;
      continue;
    }

    incomplete ||= parsed.incomplete;
    add(parsed.finding);
  }

  return incomplete ? 'partial' : 'checked';
}

async function scanLocks<T>(
  scanner: Scanner,
  locks: readonly StagedLock[],
  mode: 'sbom' | 'vuln',
  cache: string,
  limit: number,
  incomplete: boolean,
  parse: (value: unknown, lock: StagedLock, add: (row: T) => void) => Coverage,
): Promise<{ outcome: Coverage; rows: T[] }> {
  // Trivy 0.69.3 lists packages with no scanners enabled, without requiring the advisory DB.
  const args = [
    'fs',
    '--scanners',
    mode === 'vuln' ? 'vuln' : '',
    '--format',
    'json',
    '--list-all-pkgs',
    '--include-dev-deps',
    '--skip-db-update',
    '--skip-java-db-update',
    '--offline-scan',
    '--disable-telemetry',
    '--skip-version-check',
    '--cache-dir',
    cache,
    '--ignorefile',
    '/dev/null',
    '--quiet',
    '--timeout',
    `${scanTimeoutMs}ms`,
  ];
  const rows: T[] = [];
  const seen = new Set<string>();
  const add = (row: T) => {
    const key = JSON.stringify(row);

    if (seen.has(key)) {
      return;
    }

    if (rows.length === limit) {
      incomplete = true;

      return;
    }

    seen.add(key);
    rows.push(row);
  };
  let covered = false;
  for (const lock of locks) {
    if (scanner.signal.aborted) {
      incomplete = true;
      break;
    }

    const output = await runTrivy(
      scanner,
      lock.directory,
      [...args, lock.directory],
      maxOutputBytes,
      scanner.timeoutMs,
    );
    let coverage: Coverage = 'failed';

    if (output === 'truncated') {
      coverage = 'partial';
    } else if (output) {
      try {
        coverage = parse(JSON.parse(utf8.decode(output)) as unknown, lock, add);
      } catch {
        // A malformed scanner report has no coverage.
      }
    }

    covered ||= coverage !== 'failed';
    incomplete ||= coverage !== 'checked';
  }

  return { outcome: !covered ? 'failed' : incomplete ? 'partial' : 'checked', rows };
}

async function dbMount(options: VulnOptions) {
  if (
    !isAbsolute(options.cacheDir) ||
    resolve(options.cacheDir) !== options.cacheDir ||
    !isAbsolute(options.releaseDir) ||
    resolve(options.releaseDir) !== options.releaseDir ||
    options.cacheDir === options.releaseDir ||
    !(await lstat(options.cacheDir)).isDirectory()
  ) {
    throw new Error('Invalid vulnerability DB mount');
  }

  const mountPath = join(options.cacheDir, 'db');
  const mount = await lstat(mountPath, { bigint: true });

  if (!mount.isDirectory()) {
    throw new Error('Invalid vulnerability DB mount');
  }

  const files = [];
  for (const name of ['metadata.json', 'trivy.db']) {
    const source = await lstat(join(options.releaseDir, 'db', name), { bigint: true });
    const cached = await lstat(join(mountPath, name), { bigint: true });

    if (!source.isFile() || !cached.isFile() || source.dev !== cached.dev || source.ino !== cached.ino) {
      throw new Error('Invalid vulnerability DB mount');
    }

    files.push({
      dev: cached.dev,
      ino: cached.ino,
      size: cached.size,
      ctime: cached.ctimeNs,
      mtime: cached.mtimeNs,
    });
  }

  return { mountPath, dev: mount.dev, ino: mount.ino, files };
}

async function authenticateDb(options: VulnOptions, signal: AbortSignal) {
  const before = await dbMount(options);
  signal.throwIfAborted();
  const { identity } = await preflightVulnDbBundle({
    ...options.trust,
    directory: options.releaseDir,
    policy: CURRENT_DB_POLICY,
  });
  signal.throwIfAborted();
  const mount = await dbMount(options);

  if (!isDeepStrictEqual(before, mount)) {
    throw new Error('Vulnerability DB mount changed');
  }

  assertDbFreshness(identity, Date.now(), CURRENT_DB_POLICY);

  return { identity, mount };
}

async function verifyDb(options: VulnOptions, signal: AbortSignal) {
  if (signal.aborted) {
    return null;
  }

  let abort = () => {};
  const aborted = new Promise<null>((done) => {
    abort = () => done(null);
    signal.addEventListener('abort', abort, { once: true });
  });
  try {
    // Preflight hashes signed, bounded local files read-only; it can finish closing its
    // descriptors independently if interruption wins while it is reading.
    return await Promise.race([authenticateDb(options, signal), aborted]);
  } catch {
    return null;
  } finally {
    signal.removeEventListener('abort', abort);
  }
}

async function inspectVulnerabilities(
  scanner: Scanner,
  locks: readonly StagedLock[],
  incomplete: boolean,
  options?: VulnOptions,
): Promise<GitHubVulnerabilityResult> {
  const failure: GitHubVulnerabilityResult = { outcome: 'failed', dbUpdatedAt: null, findings: [] };

  if (!options || locks.length === 0) {
    return failure;
  }

  const before = await verifyDb(options, scanner.signal);

  if (!before) {
    return failure;
  }

  try {
    const cache = join(scanner.root, 'vuln-cache');
    await mkdir(cache, { mode: 0o700 });
    // The deployment mounts these same worker DB files read-only. Any scanner
    // scratch/cache writes stay in the private directory rather than the worker cache.
    await symlink(before.mount.mountPath, join(cache, 'db'));
    const { outcome, rows } = await scanLocks(
      scanner,
      locks,
      'vuln',
      cache,
      GITHUB_ADVISORY_LIMIT,
      incomplete,
      vulnerabilityFindings,
    );
    const after = await verifyDb(options, scanner.signal);

    if (outcome === 'failed' || !after || !isDeepStrictEqual(before, after)) {
      return failure;
    }

    return { outcome, dbUpdatedAt: after.identity.updatedAt, findings: rows };
  } catch {
    return failure;
  }
}

export async function inspectGitHubDependencies(
  files: ReadonlyArray<SourceFile>,
  options: Options,
  runtime: Runtime = {},
): Promise<Checks> {
  const { locks, skipped } = selectLocks(files);
  const lockfiles = locks.map((lock) => lock.manifest);
  const outcome = locks.length ? 'failed' : 'unsupported';
  const unavailable: Checks = {
    dependencies: { outcome, lockfiles, packages: [] },
    vulnerabilities: { outcome, dbUpdatedAt: null, findings: [] },
  };

  if (!locks.length || options.signal.aborted) {
    return unavailable;
  }

  // The worker's /tmp is only 16 MiB. Concurrent jobs may each stage up to
  // 8 MiB of locks. Use the existing quota-bound scanner tmpfs, never its DB.
  const parent = options.publicWorkerScratch ? '/tmp/trivy' : tmpdir();
  const root = await mkdtemp(join(parent, 'github-deps-')).catch(() => null);

  if (!root) {
    return unavailable;
  }

  try {
    const scanner: Scanner = {
      root,
      signal: AbortSignal.any([options.signal, AbortSignal.timeout(120_000)]),
      launch: runtime.launch ?? spawn,
      timeoutMs: Math.min(scanTimeoutMs, runtime.scanTimeoutMs ?? scanTimeoutMs),
    };
    const version = await runTrivy(scanner, root, ['--version'], 4096, 5000);

    if (!Buffer.isBuffer(version) || !/^Version: 0\.69\.3\r?$/m.test(utf8.decode(version))) {
      return unavailable;
    }

    const staged: StagedLock[] = [];
    for (const { bytes, ...lock } of locks) {
      if (scanner.signal.aborted) {
        break;
      }

      try {
        const directory = await mkdtemp(join(root, 'lock-'));
        await writeFile(join(directory, lock.name), bytes, {
          mode: 0o400,
          flag: 'wx',
          signal: scanner.signal,
        });
        staged.push({ ...lock, directory });
      } catch {
        // Failed staging cannot grant coverage for this lockfile.
      }
    }
    const incomplete = skipped || staged.length !== locks.length;
    const sbom = await scanLocks(
      scanner,
      staged,
      'sbom',
      join(root, 'sbom-cache'),
      GITHUB_PACKAGE_LIMIT,
      incomplete,
      inventory,
    );
    const vulnerabilities = await inspectVulnerabilities(scanner, staged, incomplete, options.vuln);

    if (options.signal.aborted) {
      return unavailable;
    }

    return { dependencies: { outcome: sbom.outcome, lockfiles, packages: sbom.rows }, vulnerabilities };
  } catch {
    return unavailable;
  } finally {
    await rm(root, { recursive: true, force: true, maxRetries: 2 }).catch(() => {
      throw new Error('GitHub dependency scratch cleanup failed');
    });
  }
}
