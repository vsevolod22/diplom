import '@testing-library/jest-dom/vitest';
import { Blob as NodeBlob } from 'node:buffer';
import { createHash } from 'node:crypto';
import { DecompressionStream as NodeDecompressionStream } from 'node:stream/web';
import { gzipSync } from 'node:zlib';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import { GitHubArchiveCheck } from '@/pages/scans/GitHubArchiveCheck/GitHubArchiveCheck';
import {
  ArchiveInspectionError,
  inspectGitHubSourceArchive,
  isArchiveInspectionAbort,
} from '@/pages/scans/GitHubArchiveCheck/githubArchiveInspection';
import type { GitHubSourceReport } from '@/shared/api/scans/githubScanTransport';

const BLOCK = 512;
const sha = 'a'.repeat(40);
const commitUrl = `https://github.com/owner/repository/commit/${sha}`;

function member(
  name: string,
  content: string | Uint8Array = '',
  { type = '0', link = '' }: { type?: string; link?: string } = {},
) {
  const bytes = typeof content === 'string' ? Buffer.from(content) : Buffer.from(content);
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
  const checksum = header.reduce((sum, byte) => sum + byte, 0);
  header.write(`${checksum.toString(8).padStart(6, '0')}\0 `, 148);
  const padding = (BLOCK - (bytes.length % BLOCK)) % BLOCK;

  return Buffer.concat([header, bytes, Buffer.alloc(padding)]);
}

function tarGz(...entries: Buffer[]) {
  return gzipSync(Buffer.concat([...entries, Buffer.alloc(2 * BLOCK)]));
}

const archiveBytes = tarGz(
  member('project/', '', { type: '5' }),
  member('project/app.ts', 'const value = 1;\n'),
  member('project/Dockerfile', 'FROM alpine\nUSER root\n'),
  member('project/Dockerfile.big', `FROM alpine\n${'#'.repeat(64 * 1024)}\n`),
  member('project/compose.yml', 'services:\n  web: [\n'),
  member('project/blob.bin', new Uint8Array([0, 1, 2])),
  member('project/notes.txt', new Uint8Array([0xff, 0xfe])),
  member('project/large.js', new Uint8Array(256 * 1024 + 1).fill(0x61)),
  member('project/node_modules/pkg/compose.yml', 'services:\n  web:\n    privileged: true\n'),
  member('project/link', '', { type: '2', link: 'app.ts' }),
);
const archiveSha = createHash('sha256').update(archiveBytes).digest('hex');

const report: GitHubSourceReport = {
  version: 1,
  commitUrl,
  archiveSha256: archiveSha,
  checkedAt: '2026-12-10T10:00:00.000Z',
  trackedFiles: 9,
  inspectedFiles: 4,
  omittedFiles: 5,
  omissions: {
    nonRegular: 1,
    excludedDirectory: 1,
    unsupportedText: 2,
    perFileLimit: 1,
    totalTextLimit: 0,
  },
  dependencies: { outcome: 'unsupported', lockfiles: [], packages: [] },
  vulnerabilities: { outcome: 'unsupported', dbUpdatedAt: null, findings: [] },
  secrets: { outcome: 'partial', inspectedFiles: 4, findings: [] },
  configuration: { outcome: 'partial', inspectedFiles: 1, findings: [] },
};

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);

  return copy.buffer;
}

function archiveFile(name = 'snapshot.tar.gz', bytes: Uint8Array = archiveBytes) {
  return new File([new Uint8Array(bytes)], name, { type: 'application/gzip' });
}

beforeAll(() => {
  if (typeof globalThis.DecompressionStream === 'undefined') {
    Object.defineProperty(globalThis, 'DecompressionStream', {
      value: NodeDecompressionStream,
      configurable: true,
    });
  }

  Object.defineProperty(globalThis, 'Blob', { value: NodeBlob, configurable: true });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('inspects the archive in memory with the local script rules, limits and SHA-256', async () => {
  const controller = new AbortController();
  const result = await inspectGitHubSourceArchive(archiveBytes, controller.signal);
  expect(result.sha256).toBe(archiveSha);
  expect(result.archive).toMatchObject({
    trackedFiles: 9,
    inspectedFiles: 4,
    omittedFiles: 5,
    omissions: {
      nonRegular: 1,
      excludedDirectory: 1,
      unsupportedText: 2,
      perFileLimit: 1,
      totalTextLimit: 0,
    },
  });
  expect(result.archive.omitted).toEqual(
    expect.arrayContaining([
      { path: 'link', reason: 'nonRegular' },
      { path: 'node_modules/pkg/compose.yml', reason: 'excludedDirectory' },
      { path: 'blob.bin', reason: 'unsupportedText' },
      { path: 'notes.txt', reason: 'unsupportedText' },
      { path: 'large.js', reason: 'perFileLimit' },
    ]),
  );
  expect(result.secrets.inspectedFiles).toBe(4);
  expect(result.secrets.coverage).toEqual({
    inScope: 4,
    outOfScope: 0,
    invalidName: 0,
    tooLarge: 0,
    fileLimit: 0,
    totalBytesLimit: 0,
    unsupportedFormat: 0,
  });
  expect(result.secrets.archiveOmitted).toEqual(
    expect.arrayContaining([
      { path: 'notes.txt', reason: 'unsupportedText' },
      { path: 'large.js', reason: 'perFileLimit' },
    ]),
  );
  expect(result.configuration.inspectedFiles).toBe(1);
  expect(result.configuration.coverage).toMatchObject({
    inScope: 3,
    outOfScope: 1,
    tooLarge: 1,
    unsupportedFormat: 1,
  });
  expect(result.configuration.skipped).toEqual(
    expect.arrayContaining([
      { path: 'Dockerfile.big', reason: 'tooLarge' },
      { path: 'compose.yml', reason: 'unsupportedFormat' },
    ]),
  );
  expect(result.configuration.archiveOmitted).toEqual([]);

  // Only paths, counts and reasons are returned; archive content never enters the result.
  const serialized = JSON.stringify(result);
  expect(serialized).not.toContain('const value = 1');
  expect(serialized).not.toContain('FROM alpine');
  expect(serialized).not.toContain('privileged');

  await expect(inspectGitHubSourceArchive(new Uint8Array(20))).rejects.toBeInstanceOf(ArchiveInspectionError);
  const aborted = new AbortController();
  aborted.abort();
  await expect(
    inspectGitHubSourceArchive(archiveBytes, aborted.signal).catch((error: unknown) => {
      expect(isArchiveInspectionAbort(error)).toBe(true);
      throw error;
    }),
  ).rejects.toThrow();
  await expect(inspectGitHubSourceArchive(new Uint8Array(32 * 1024 ** 2 + 1))).rejects.toThrow('32 МБ');
});

it('opens a compact dialog, accepts .tar.gz locally and shows matching SHA-256 with omission paths', async () => {
  const fetchSpy = vi.fn();
  vi.stubGlobal('fetch', fetchSpy);
  render(<GitHubArchiveCheck report={report} />);
  fireEvent.click(screen.getByRole('button', { name: 'Сверить архив' }));
  const dialog = await screen.findByRole('dialog', { name: 'Проверка архива коммита' });
  expect(dialog).toHaveTextContent('файл не отправляется на сервер');
  expect(dialog).toHaveTextContent('только пути, числа и причины пропусков');
  expect(dialog).toHaveTextContent(archiveSha);

  const fallback = within(dialog).getByRole('link', { name: 'скачать скрипт github-source-coverage.mjs' });
  expect(fallback).toHaveAttribute('href', '/github-source-coverage.mjs');
  expect(fallback).toHaveAttribute('download', 'github-source-coverage.mjs');
  expect(dialog).toHaveTextContent('node github-source-coverage.mjs snapshot.tar.gz');

  const input = within(dialog).getByLabelText('Архив .tar.gz');
  fireEvent.change(input, { target: { files: [archiveFile()] } });
  const shaStatus = await within(dialog).findByText('SHA-256 совпадает с отчётом');
  expect(shaStatus.closest('[role="status"]')).toHaveTextContent(archiveSha);
  expect(within(dialog).getByText('Файлов в архиве').parentElement!).toHaveTextContent('9');
  expect(within(dialog).getByText('Доступно для анализа').parentElement!).toHaveTextContent('4');
  expect(within(dialog).getByText('Пропущено').parentElement!).toHaveTextContent('5');

  const omitted = within(dialog).getByRole('region', { name: 'Пропущено при отборе архива' });
  expect(omitted).toHaveTextContent('Ссылки и другие нестандартные записи: 1');
  expect(omitted).toHaveTextContent('Файлы в исключённых каталогах: 1');
  expect(omitted).toHaveTextContent('Двоичные или неподдерживаемый текст: 2');
  expect(omitted).toHaveTextContent('Превышен размер файла: 1');
  const unsupported = within(omitted).getByRole('list', {
    name: 'Пропущено: Двоичные или неподдерживаемый текст',
  });
  expect(within(unsupported).getByText('blob.bin')).toBeVisible();
  expect(within(unsupported).getByText('notes.txt')).toBeVisible();
  expect(within(omitted).getByText('node_modules/pkg/compose.yml')).toBeVisible();
  expect(within(omitted).getByText('large.js')).toBeVisible();
  expect(omitted).not.toHaveTextContent('FROM alpine');
  expect(omitted).not.toHaveTextContent('privileged');

  await within(dialog).findByText('Возможные секреты');
  fireEvent.click(within(dialog).getByText('Возможные секреты'));
  const secrets = within(dialog).getByText('Возможные секреты').closest('details')!;
  expect(secrets).toHaveTextContent('проверено 4 из 4; не проверено из доступных: 0');
  expect(within(secrets).getByText('large.js')).toBeVisible();
  expect(within(secrets).getByText('notes.txt')).toBeVisible();

  fireEvent.click(within(dialog).getByText('Конфигурация (Dockerfile и Compose)'));
  const configuration = within(dialog).getByText('Конфигурация (Dockerfile и Compose)').closest('details')!;
  expect(configuration).toHaveTextContent('проверено 1 из 4; не проверено из доступных: 3');
  expect(configuration).toHaveTextContent('Файл больше лимита этапа: 1');
  expect(configuration).toHaveTextContent('Неподдерживаемый формат или кодировка: 1');
  expect(configuration).toHaveTextContent('Dockerfile.big');
  expect(configuration).toHaveTextContent('compose.yml');
  expect(fetchSpy).not.toHaveBeenCalled();
});

it('clearly flags a different archive and rejects invalid formats and files', async () => {
  render(<GitHubArchiveCheck report={{ ...report, archiveSha256: '0'.repeat(64), omittedFiles: 5 }} />);
  fireEvent.click(screen.getByRole('button', { name: 'Сверить архив' }));
  const dialog = await screen.findByRole('dialog', { name: 'Проверка архива коммита' });
  const input = within(dialog).getByLabelText('Архив .tar.gz');

  fireEvent.change(input, { target: { files: [archiveFile('snapshot.zip')] } });
  expect(await within(dialog).findByRole('alert')).toHaveTextContent('Выберите архив .tar.gz.');

  fireEvent.change(input, { target: { files: [archiveFile('snapshot.tar.gz', new Uint8Array(20))] } });
  expect(await within(dialog).findByRole('alert')).toHaveTextContent('Не удалось распаковать gzip');

  fireEvent.change(input, { target: { files: [archiveFile()] } });
  expect(await within(dialog).findByText('SHA-256 не совпадает с отчётом')).toBeVisible();
  expect(dialog).toHaveTextContent('другой архив');
  expect(within(dialog).queryByText('Файлов в архиве')).not.toBeInTheDocument();
  expect(dialog).toHaveTextContent(archiveSha);
  expect(dialog).toHaveTextContent('0'.repeat(64));
});

it('cancels stale parsing when the selected file, the report or the user cancels', async () => {
  const { rerender } = render(<GitHubArchiveCheck report={report} />);
  fireEvent.click(screen.getByRole('button', { name: 'Сверить архив' }));
  const dialog = await screen.findByRole('dialog', { name: 'Проверка архива коммита' });
  const input = within(dialog).getByLabelText('Архив .tar.gz');

  let releaseFirst: ((value: ArrayBuffer) => void) | undefined;
  const first = {
    name: 'first.tar.gz',
    size: archiveBytes.byteLength,
    arrayBuffer: () =>
      new Promise<ArrayBuffer>((resolve) => {
        releaseFirst = resolve;
      }),
  } as unknown as File;
  fireEvent.change(input, { target: { files: [first] } });
  expect(await within(dialog).findByText(/Разбираем first\.tar\.gz/)).toBeVisible();

  fireEvent.change(input, { target: { files: [archiveFile('second.tar.gz')] } });
  await within(dialog).findByText('SHA-256 совпадает с отчётом');
  releaseFirst?.(toArrayBuffer(archiveBytes));
  await waitFor(() => expect(within(dialog).queryByText(/first\.tar\.gz/)).toBeNull());
  expect(within(dialog).getByText('second.tar.gz')).toBeVisible();

  let releaseThird: ((value: ArrayBuffer) => void) | undefined;
  const third = {
    name: 'third.tar.gz',
    size: archiveBytes.byteLength,
    arrayBuffer: () =>
      new Promise<ArrayBuffer>((resolve) => {
        releaseThird = resolve;
      }),
  } as unknown as File;
  fireEvent.change(input, { target: { files: [third] } });
  expect(await within(dialog).findByText(/Разбираем third\.tar\.gz/)).toBeVisible();
  rerender(<GitHubArchiveCheck report={{ ...report, archiveSha256: '1'.repeat(64) }} />);
  await waitFor(() => expect(within(dialog).queryByText(/third\.tar\.gz/)).toBeNull());
  expect(within(dialog).queryByText('SHA-256 совпадает с отчётом')).toBeNull();
  releaseThird?.(toArrayBuffer(archiveBytes));
  await waitFor(() => expect(within(dialog).queryByText('SHA-256 совпадает с отчётом')).toBeNull());

  let releaseFourth: ((value: ArrayBuffer) => void) | undefined;
  const fourth = {
    name: 'fourth.tar.gz',
    size: archiveBytes.byteLength,
    arrayBuffer: () =>
      new Promise<ArrayBuffer>((resolve) => {
        releaseFourth = resolve;
      }),
  } as unknown as File;
  fireEvent.change(input, { target: { files: [fourth] } });
  expect(await within(dialog).findByText(/Разбираем fourth\.tar\.gz/)).toBeVisible();
  fireEvent.click(within(dialog).getByRole('button', { name: 'Отменить' }));
  expect(await within(dialog).findByText('Разбор отменён.')).toBeVisible();
  releaseFourth?.(toArrayBuffer(archiveBytes));
  await waitFor(() => expect(within(dialog).queryByText('SHA-256 совпадает с отчётом')).toBeNull());
});
