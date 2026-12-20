import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  MAX_ARCHIVE_BYTES,
  MAX_DOCKERFILE_BYTES,
  MAX_SIGNATURE_BYTES,
  type ArchiveCheck,
  type ToolInput,
  type ToolOutput,
} from './contract.js';
import {
  configuredPath,
  execute,
  localFile,
  ToolError,
  trusted,
  unavailable,
  upload,
  type ToolId,
} from './tools-process.js';
import {
  clamavReport,
  conftestReport,
  cosignReport,
  dockleReport,
  grypeReport,
  hadolintReport,
  syftReport,
  trivyReport,
} from './tools-reports.js';

const archive = (input: ToolInput) => upload(input, input.archivePath, MAX_ARCHIVE_BYTES);

async function trivy(input: ToolInput) {
  const cache = configuredPath('ARCHIVE_TRIVY_CACHE_DIR', '/var/lib/archive/trivy');
  const hasDatabase =
    (await localFile(join(cache, 'db/trivy.db'))) && (await localFile(join(cache, 'db/metadata.json')));
  const args = [
    'image',
    '--input',
    await archive(input),
    '--format',
    'json',
    '--scanners',
    hasDatabase ? 'vuln,secret' : 'secret',
    '--list-all-pkgs',
    '--cache-backend',
    'memory',
    '--offline-scan',
    '--skip-db-update',
    '--skip-java-db-update',
    '--skip-check-update',
    '--disable-telemetry',
    '--no-progress',
  ];

  if (hasDatabase) {
    args.push('--cache-dir', await trusted(input, cache));
  }

  const report = trivyReport(await execute(input, 'trivy', args), hasDatabase);
  const hasJavaArchives = input.image.entries.some(
    (entry) => entry.type === 'file' && /\.(?:jar|war|ear)$/i.test(entry.path),
  );

  if (
    hasDatabase &&
    hasJavaArchives &&
    (!(await localFile(join(cache, 'java-db/trivy-java.db'))) ||
      !(await localFile(join(cache, 'java-db/metadata.json'))))
  ) {
    report.state = 'partial';
    report.summary = 'Нет локальной базы Java. Часть библиотек могла остаться без проверки.';
  }

  return report;
}

async function anchore(input: ToolInput, id: 'grype' | 'syft') {
  const env: Record<string, string> = {
    SYFT_CHECK_FOR_APP_UPDATE: 'false',
    SYFT_JAVA_USE_NETWORK: 'false',
    SYFT_GOLANG_SEARCH_REMOTE_LICENSES: 'false',
    SYFT_JAVASCRIPT_SEARCH_REMOTE_LICENSES: 'false',
  };

  if (id === 'grype') {
    const cache = configuredPath('ARCHIVE_GRYPE_DB_DIR', '/var/lib/archive/grype');

    if (
      !(await localFile(join(cache, '6/vulnerability.db'))) &&
      !(await localFile(join(cache, '5/vulnerability.db')))
    ) {
      unavailable('Локальная база уязвимостей Grype недоступна.');
    }

    env.GRYPE_DB_CACHE_DIR = await trusted(input, cache);
    env.GRYPE_DB_AUTO_UPDATE = 'false';
    env.GRYPE_CHECK_FOR_APP_UPDATE = 'false';
    env.GRYPE_EXTERNAL_SOURCES_ENABLE = 'false';
  }

  const path = await archive(input);
  const args = ['-o', id === 'syft' ? 'syft-json' : 'json', '--quiet'];
  // The reader accepts both TAR layouts. Never let source autodetection fall through to a registry.
  const docker = await execute(input, id, [`docker-archive:${path}`, ...args], { env });

  if (docker.code === 0) {
    return docker;
  }

  return execute(input, id, [`oci-archive:${path}`, ...args], { env });
}

async function hadolint(input: ToolInput) {
  if (!input.dockerfilePath) {
    unavailable('Dockerfile не приложен.');
  }

  const path = await upload(input, input.dockerfilePath, MAX_DOCKERFILE_BYTES);

  return hadolintReport(
    await execute(input, 'hadolint', ['--format', 'json', '--disable-ignore-pragma', path]),
  );
}

async function dockle(input: ToolInput) {
  const args = ['--input', await archive(input), '--format', 'json', '--exit-code', '0'];

  return dockleReport(await execute(input, 'dockle', args));
}

async function clamav(input: ToolInput) {
  const directory = configuredPath('ARCHIVE_CLAMAV_DB_DIR', '/var/lib/archive/clamav');
  for (const name of ['main', 'daily']) {
    if (
      !(await localFile(join(directory, `${name}.cvd`))) &&
      !(await localFile(join(directory, `${name}.cld`)))
    ) {
      unavailable('Локальные антивирусные базы недоступны.');
    }
  }
  const args = [
    `--database=${await trusted(input, directory)}`,
    '--stdout',
    '--infected',
    '--scan-archive=yes',
    '--alert-exceeds-max=yes',
    '--alert-encrypted=yes',
    '--max-filesize=256M',
    '--max-scansize=1024M',
    '--max-files=100000',
    '--max-recursion=16',
    await archive(input),
  ];

  return clamavReport(await execute(input, 'clamav', args));
}

async function cosign(input: ToolInput) {
  if (!input.signaturePath) {
    unavailable('Подпись архива не приложена.');
  }

  const key = configuredPath('ARCHIVE_COSIGN_PUBLIC_KEY', '/etc/archive/cosign.pub');

  if (!(await localFile(key, 16 * 1024))) {
    unavailable('Доверенный открытый ключ не настроен.');
  }

  const args = [
    'verify-blob',
    '--offline',
    '--insecure-ignore-tlog=true',
    '--key',
    await trusted(input, key),
    '--signature',
    await upload(input, input.signaturePath, MAX_SIGNATURE_BYTES),
    await archive(input),
  ];

  return cosignReport(await execute(input, 'cosign', args));
}

async function conftest(input: ToolInput) {
  const directory = configuredPath(
    'ARCHIVE_CONFTEST_POLICY_DIR',
    fileURLToPath(new URL('./conftest-policy', import.meta.url)),
  );
  const policy = await trusted(input, join(directory, 'archive.rego'));
  const image = input.image;
  const stdin = JSON.stringify({
    root: /^(?:root|0+)?$/i.test(image.user.split(':', 1)[0].trim()),
    healthcheck: image.healthcheck === true,
    private_key: image.entries.some((entry) => entry.privateKey === true),
  });
  const args = ['test', '--parser', 'json', '--policy', policy, '--output', 'json', '-'];

  return conftestReport(await execute(input, 'conftest', args, { stdin }));
}

const adapters: Record<ToolId, (input: ToolInput) => Promise<ArchiveCheck | ToolOutput>> = {
  trivy,
  grype: async (input) => grypeReport(await anchore(input, 'grype')),
  syft: async (input) => syftReport(await anchore(input, 'syft')),
  hadolint,
  dockle,
  clamav,
  cosign,
  conftest,
};

export async function runTools(input: ToolInput): Promise<ToolOutput> {
  const output: ToolOutput = { checks: [], packages: [] };
  const signal = AbortSignal.any([input.signal, AbortSignal.timeout(180_000)]);
  // One scanner at a time: their database and layer memory footprints must not accumulate.
  for (const [id, adapter] of Object.entries(adapters)) {
    try {
      if (signal.aborted) {
        throw new ToolError('Проверка остановлена.');
      }

      const report = await adapter({ ...input, signal });

      if ('checks' in report) {
        output.checks.push(...report.checks);
        output.packages = report.packages;
      } else {
        output.checks.push(report);
      }
    } catch (error) {
      const problem = error instanceof ToolError ? error : new ToolError('Не удалось выполнить проверку.');
      output.checks.push({ id: id as ToolId, state: problem.state, summary: problem.message, findings: [] });
    }
  }

  return output;
}
