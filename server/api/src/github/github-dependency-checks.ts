import { spawn, type ChildProcess, type SpawnOptions } from 'node:child_process';
import { lstat, mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { isAbsolute, join, resolve } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { CURRENT_DB_POLICY } from '../worker/cve-db-policy.mjs';
import { assertDbFreshness, preflightVulnDbBundle } from '../worker/vuln-db-bundle.js';
import type { VulnScanOptions } from '../worker/vuln-worker.js';
import { githubDependencyLockType, isGitHubDependencyLockName } from './github-dependency-locks.js';
import {
  advisoryScan,
  createDependencyReport,
  packageScan,
  type DependencyScan,
  type Lock,
  type StagedLock,
} from './github-dependency-report.js';
import {
  githubReportPath,
  type GitHubDependencyResult,
  type GitHubVulnerabilityResult,
} from './github-report.js';
import { GITHUB_LOCKFILE_BYTES } from './github-source-archive.js';

const maxLocks = 32;
const maxTotalLockBytes = 8 * 1024 ** 2;
const maxOutputBytes = 8_000_000;
const scanTimeoutMs = 15_000;
const utf8 = new TextDecoder('utf-8', { fatal: true });

type SourceFile = { path: string; bytes: Buffer };
type VulnOptions = Omit<VulnScanOptions, 'timeoutMs' | 'signal'>;
type Options = { signal: AbortSignal; vuln?: VulnOptions; publicWorkerScratch?: boolean };
type Checks = { dependencies: GitHubDependencyResult; vulnerabilities: GitHubVulnerabilityResult };
type Launch = (command: string, args: string[], options: SpawnOptions) => ChildProcess;
// Supplied only by in-process tests. Production never takes launch or timeout from the request.
type Runtime = { launch?: Launch; scanTimeoutMs?: number };
type Scanner = { root: string; signal: AbortSignal; launch: Launch; timeoutMs: number };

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

function scanArguments(mode: 'sbom' | 'vuln', cache: string) {
  // Trivy 0.69.3 lists packages with no scanners enabled, without requiring the advisory DB.
  return [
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
}

async function scanLocks<T>(
  scanner: Scanner,
  locks: readonly StagedLock[],
  scan: DependencyScan<T>,
  cache: string,
  incomplete: boolean,
) {
  const args = scanArguments(scan.mode, cache);
  const report = createDependencyReport(scan, incomplete);
  for (const lock of locks) {
    if (scanner.signal.aborted) {
      report.record('failed');
      break;
    }

    const output = await runTrivy(
      scanner,
      lock.directory,
      [...args, lock.directory],
      maxOutputBytes,
      scanner.timeoutMs,
    );

    if (output === 'truncated') {
      report.record('partial');
    } else if (!output) {
      report.record('failed');
    } else {
      try {
        report.parse(JSON.parse(utf8.decode(output)), lock);
      } catch {
        // A malformed scanner report has no coverage.
        report.record('failed');
      }
    }
  }

  return report.finish();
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
    const { outcome, rows } = await scanLocks(scanner, locks, advisoryScan, cache, incomplete);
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
    const sbom = await scanLocks(scanner, staged, packageScan, join(root, 'sbom-cache'), incomplete);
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
