import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { readGitHubSourceArchive } from './github-source-archive.js';
import { inspectGitHubSourceFilesDetailed } from './github-static-checks.js';

const BLOCK = 512;
const scriptPath = fileURLToPath(new URL('../../../../public/github-source-coverage.mjs', import.meta.url));

function member(
  name: string,
  content: string | Buffer = '',
  { type = '0', prefix = '', link = '' } = {},
): Buffer {
  const bytes = Buffer.from(content);
  const header = Buffer.alloc(BLOCK);
  header.write(name, 0, 100);
  header.write('0000644\0', 100);
  header.write('0000000\0', 108);
  header.write('0000000\0', 116);
  header.write(`${bytes.length.toString(8).padStart(11, '0')}\0`, 124);
  header.write('00000000000\0', 136);
  header.fill(32, 148, 156);
  header.write(type, 156, 1);
  header.write(link, 157, 100);
  header.write('ustar\0', 257);
  header.write('00', 263);
  header.write(prefix, 345, 155);
  const checksum = header.reduce((sum, byte) => sum + byte, 0);
  header.write(`${checksum.toString(8).padStart(6, '0')}\0 `, 148);
  const padding = (BLOCK - (bytes.length % BLOCK)) % BLOCK;

  return Buffer.concat([header, bytes, Buffer.alloc(padding)]);
}

function tar(...entries: Buffer[]): Buffer {
  return Buffer.concat([...entries, Buffer.alloc(2 * BLOCK)]);
}

test('local coverage script matches server archive selection and stage coverage', (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'github-coverage-script-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const archivePath = join(directory, 'snapshot.tar.gz');
  const archive = gzipSync(
    tar(
      member('project/', '', { type: '5' }),
      member('project/app.ts', 'const value = 1;\n'),
      member('project/.dockerignore', 'node_modules\n'),
      member('project/styles.css', 'body { color: red; }\n'),
      member('project/Dockerfile', 'FROM alpine\nRUN <<EOF\nUSER root\nEOF\n'),
      member('project/blob.bin', Buffer.from([0, 1, 2])),
      member('project/notes.txt', Buffer.from([0xff, 0xfe])),
      member('project/large.js', Buffer.alloc(256 * 1024 + 1, 0x61)),
      member('project/node_modules/pkg/Dockerfile', 'FROM alpine\nUSER root\n'),
      member('project/yarn.lock', '# yarn lockfile v1\n'),
      member('project/link', '', { type: '2', link: 'app.ts' }),
    ),
  );
  writeFileSync(archivePath, archive);

  const snapshot = readGitHubSourceArchive(archive);
  const detailed = inspectGitHubSourceFilesDetailed(snapshot.files);
  const result = spawnSync(process.execPath, [scriptPath, archivePath, '--json'], {
    encoding: 'utf8',
    maxBuffer: 1024 * 1024,
  });
  assert.equal(result.status, 0, result.stderr);
  const script = JSON.parse(result.stdout) as {
    archive: {
      trackedFiles: number;
      inspectedFiles: number;
      omittedFiles: number;
      omissions: Record<string, number>;
      missedCounts: Record<string, number>;
      omitted: { path: string; reason: string }[];
    };
    secrets: {
      inspectedFiles: number;
      coverage: Record<string, number>;
      archiveOmitted: { path: string; reason: string }[];
      skipped: { path: string; reason: string }[];
    };
    configuration: {
      inspectedFiles: number;
      coverage: Record<string, number>;
      archiveOmitted: { path: string; reason: string }[];
      skipped: { path: string; reason: string }[];
    };
  };

  assert.equal(script.archive.trackedFiles, snapshot.trackedFiles);
  assert.equal(script.archive.inspectedFiles, snapshot.files.length);
  assert.equal(script.archive.omittedFiles, snapshot.omittedFiles);
  assert.deepEqual(script.archive.omissions, snapshot.omissions);
  assert.deepEqual(script.archive.missedCounts, snapshot.missedCounts);
  assert.deepEqual(
    script.archive.omitted.map(({ path, reason }) => `${reason}:${path}`).sort(),
    [
      'nonRegular:link',
      'excludedDirectory:node_modules/pkg/Dockerfile',
      'unsupportedText:blob.bin',
      'unsupportedText:notes.txt',
      'perFileLimit:large.js',
    ].sort(),
  );
  assert.deepEqual(script.secrets.archiveOmitted.map(({ path }) => path).sort(), ['large.js', 'notes.txt']);

  const withoutArchiveOmitted = (coverage: Record<string, number>) => {
    const copy = { ...coverage };
    delete copy.archiveOmitted;

    return copy;
  };
  assert.equal(script.secrets.inspectedFiles, detailed.secrets.result.inspectedFiles);
  assert.deepEqual(
    withoutArchiveOmitted(script.secrets.coverage),
    withoutArchiveOmitted(detailed.secrets.coverage!),
  );
  assert.equal(script.secrets.archiveOmitted.length, snapshot.missedCounts.secrets);
  assert.deepEqual(script.secrets.skipped, []);
  assert.equal(detailed.secrets.result.outcome, 'partial');
  assert.equal(detailed.secrets.findingsComplete, true);

  assert.equal(script.configuration.inspectedFiles, detailed.configuration.result.inspectedFiles);
  assert.deepEqual(
    withoutArchiveOmitted(script.configuration.coverage),
    withoutArchiveOmitted(detailed.configuration.coverage!),
  );
  assert.equal(script.configuration.archiveOmitted.length, snapshot.missedCounts.configuration);
  assert.deepEqual(script.configuration.skipped, [{ path: 'Dockerfile', reason: 'unsupportedFormat' }]);
  assert.equal(detailed.configuration.result.outcome, 'unsupported');
});
