// Explicit opt-in diagnostic executable. Never writes scanner JSON, findings or DB rows.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import { mkdir, open, symlink, lstat, stat } from 'node:fs/promises';
import { preparePublicImageArchive } from '../oci/public-image-archive.js';
import { validateArchiveJson, validateArchiveSbom } from '../oci/archive-identity.js';
import { runArchiveProcess } from './archive-process.js';
import { hasPinnedScanner } from './scanner-version.js';
import { parseImageSbom } from './cyclonedx-components.js';
import { parseVulnFindings } from './vuln-findings.js';
import { publicOs } from './public-image-evidence.js';
import { inspectDebianComponents, inspectDebianResults } from './debian-diagnostic-counts.js';
import { buildVulnConfig } from './worker-runtime.js';
import { localDbTrustAnchorFromEnv } from './vuln-db-trust.js';
import { preflightVulnDbBundle } from './vuln-db-bundle.js';
import { CURRENT_DB_POLICY, evaluateDbPolicy } from './cve-db-policy.mjs';
import { validateArchiveReport } from './archive-result-contract.js';
import type { ArchiveScanReport } from './archive-scan-worker.js';
import { auditArchiveScratch } from './archive-scratch.js';
import { PUBLIC_IMAGE_LIMITS } from '../oci/public-image-policy.js';

const failures: Record<string, string> = {
  'Invalid public SBOM identity': 'SBOM_IDENTITY',
  'Mismatched public SBOM identity': 'SBOM_PACKAGE_IDENTITY',
  'Invalid SBOM qualifiers': 'SBOM_QUALIFIERS',
  'Unbound public SBOM OS package': 'SBOM_OS_QUALIFIERS',
  'Unsupported SBOM qualifiers': 'SBOM_LANGUAGE_QUALIFIERS',
  'Invalid SBOM OS': 'SBOM_OS',
  'Invalid SBOM package': 'SBOM_PACKAGE',
  'No verified SBOM packages': 'SBOM_EMPTY',
  'Invalid package inventory': 'VULN_INVENTORY',
  'Vulnerability missing package inventory': 'VULN_INVENTORY_MATCH',
  'Invalid vulnerability': 'VULN_CORE',
  'Invalid public severity source': 'VULN_SOURCE',
  'Invalid vulnerability result': 'VULN_RESULT',
  'No verified OS coverage': 'VULN_OS_COVERAGE',
  'Unsupported public result type': 'VULN_RESULT_TYPE',
};
const rejected = (error: unknown) =>
  error instanceof Error && Object.hasOwn(failures, error.message)
    ? failures[error.message]
    : 'OTHER_REJECTION';

async function main() {
  const signal = AbortSignal.timeout(540_000);

  if (!hasPinnedScanner()) {
    throw Error('scanner');
  }

  const options = buildVulnConfig(undefined, localDbTrustAnchorFromEnv(), true);

  if (!options) {
    throw Error('setup');
  }

  const mount = await lstat(`${options.cacheDir}/db`);

  if (!mount.isDirectory() || mount.isSymbolicLink()) {
    throw Error('mount');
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
      throw Error('mount');
    }
  }
  const db = await preflightVulnDbBundle({
    ...options.trust,
    directory: options.releaseDir,
    policy: CURRENT_DB_POLICY,
  });
  const archive = await preparePublicImageArchive(signal, {
    registry: 'registry-1.docker.io',
    repository: 'library/debian',
    digest: 'sha256:a4672c0cb26fbdde88e38fa2dfb6c681942306680e41e4378b28770b6e79ee91',
    platform: 'linux/amd64',
  });
  try {
    await mkdir(`${archive.directory}/cache`, { mode: 0o700 });
    await symlink(`${options.cacheDir}/db`, `${archive.directory}/cache/db`);
    const binding = { receipt: archive.receipt, archivePath: archive.archivePath };
    const image = `${archive.receipt.registry}/${archive.receipt.repository}@${archive.receipt.digest}`;
    const summary: Record<string, unknown> = {
      acquisition: { entries: archive.metrics.entries, layers: archive.receipt.diffIds.length },
      scannerVerified: true,
    };
    for (const check of ['sbom', 'vuln'] as const) {
      const file = await open(archive.archivePath, constants.O_RDONLY | constants.O_NOFOLLOW);
      try {
        const before = await file.stat();
        const hash = createHash('sha256');
        for await (const chunk of file.createReadStream({ autoClose: false })) {
          hash.update(chunk);
        }
        const after = await file.stat();

        if (
          !before.isFile() ||
          before.mode & 0o222 ||
          before.size > PUBLIC_IMAGE_LIMITS.archiveBytes ||
          `sha256:${hash.digest('hex')}` !== archive.receipt.archiveSha256 ||
          before.size !== after.size ||
          before.ino !== after.ino ||
          before.mtimeMs !== after.mtimeMs ||
          before.ctimeMs !== after.ctimeMs
        ) {
          throw Error('archive');
        }
      } finally {
        await file.close();
      }
      const stats = { bytes: 0, exitCode: -999 };
      let value: unknown;
      try {
        value = await runArchiveProcess(check, archive.archivePath, archive.directory, signal, {
          launch(command, args, opts) {
            const child = spawn(command, args, opts);
            child.stdout!.on('data', (chunk: Buffer) => {
              stats.bytes += chunk.length;
            });
            child.on('close', (code) => {
              stats.exitCode = code ?? -999;
            });

            return child;
          },
        });
      } catch {
        summary[check] = { label: 'INVOKE_FAILED', ...stats };
        continue;
      }

      if (check === 'sbom') {
        validateArchiveSbom(value, binding);
        const counts = inspectDebianComponents((value as Record<string, unknown>).components);
        let normalized: Record<string, unknown>;
        try {
          const result = parseImageSbom(value, image, 'linux/amd64', binding);
          const bytes = await auditArchiveScratch(
            archive.directory,
            `${options.cacheDir}/db`,
            undefined,
            PUBLIC_IMAGE_LIMITS,
          );
          validateArchiveReport(
            {
              receipt: archive.receipt,
              scannerVersion: '0.69.3',
              checkedAt: Date.now(),
              metrics: { ...archive.metrics, scratchPeak: bytes },
              sbom: { outcome: 'checked', sbom: result },
            },
            ['sbom'],
            CURRENT_DB_POLICY,
          );
          normalized = {
            label: 'CHECKED',
            components: result.components.length,
            deb: result.components.filter((component) => component.ecosystem === 'deb').length,
            envelopeVerified: true,
          };
        } catch (error) {
          normalized = { label: rejected(error) };
        }
        summary.sbom = { ...stats, identityVerified: true, ...counts, normalized };
      } else {
        const raw = validateArchiveJson(value, binding);
        const metadata = raw.Metadata as Record<string, unknown>;
        const os = publicOs(metadata.OS);
        const counts = inspectDebianResults(raw.Results, os?.name);
        let normalized: Record<string, unknown>;
        try {
          const findings = parseVulnFindings(value, image, 'linux/amd64', binding);

          if (!os || os.eol) {
            throw Error('coverage');
          }

          const checkedAt = Date.now();
          const bytes = await auditArchiveScratch(
            archive.directory,
            `${options.cacheDir}/db`,
            undefined,
            PUBLIC_IMAGE_LIMITS,
          );
          const report: ArchiveScanReport = {
            receipt: archive.receipt,
            scannerVersion: '0.69.3',
            checkedAt,
            metrics: { ...archive.metrics, scratchPeak: bytes },
            vuln: {
              outcome: 'checked',
              findings,
              db: db.identity,
              dbPolicy: evaluateDbPolicy(db.identity, CURRENT_DB_POLICY, checkedAt),
              os: { outcome: 'checked' },
              node: { outcome: 'unsupported', reason: 'NODE_INVENTORY_UNKNOWN' },
            },
          };
          validateArchiveReport(report, ['vuln'], CURRENT_DB_POLICY);
          normalized = {
            label: 'CHECKED',
            findings: findings.length,
            deb: findings.filter((finding) => finding.ecosystem === 'deb').length,
            cve: findings.filter((finding) => finding.cveId.startsWith('CVE-')).length,
            debianTemp: findings.filter((finding) => finding.cveId.startsWith('TEMP-')).length,
            envelopeVerified: true,
          };
        } catch (error) {
          normalized = { label: rejected(error) };
        }
        summary.vuln = { ...stats, identityVerified: true, osSupported: !!os, ...counts, normalized };
      }

      await auditArchiveScratch(archive.directory, `${options.cacheDir}/db`, undefined, PUBLIC_IMAGE_LIMITS);
    }
    const after = await preflightVulnDbBundle({
      ...options.trust,
      directory: options.releaseDir,
      policy: CURRENT_DB_POLICY,
    });

    if (JSON.stringify(db.identity) !== JSON.stringify(after.identity)) {
      throw Error('db');
    }

    summary.dbVerifiedUnchanged = true;
    console.log(JSON.stringify(summary));
  } finally {
    await archive.cleanup();
  }
}

main().catch(() => {
  console.log(JSON.stringify({ label: 'DIAGNOSTIC_FAILED' }));
  process.exitCode = 1;
});
