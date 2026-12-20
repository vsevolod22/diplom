// Browser mirror of public/github-source-coverage.mjs. Reads an archive in memory,
// applies the same limits and selection rules, and returns only paths, counts and reasons.

export const ARCHIVE_LIMITS = {
  compressedBytes: 32 * 1024 ** 2,
  expandedBytes: 96 * 1024 ** 2,
  entries: 10_000,
  pathBytes: 512,
  pathDepth: 64,
  paxBytes: 4 * 1024,
  paxFieldBytes: 1_024,
  textFileBytes: 256 * 1024,
  textTotalBytes: 16 * 1024 ** 2,
} as const;

export class ArchiveInspectionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ArchiveInspectionError';
  }
}

export type ArchiveOmissionReason =
  | 'nonRegular'
  | 'excludedDirectory'
  | 'unsupportedText'
  | 'perFileLimit'
  | 'totalTextLimit';

export type StageSkipReason =
  | 'invalidName'
  | 'tooLarge'
  | 'totalBytesLimit'
  | 'fileLimit'
  | 'unsupportedFormat';

export type OmittedFile = { path: string; reason: ArchiveOmissionReason };
export type SkippedFile = { path: string; reason: StageSkipReason };

export type StageInspection = {
  inspectedFiles: number;
  coverage: {
    inScope: number;
    outOfScope: number;
    invalidName: number;
    tooLarge: number;
    fileLimit: number;
    totalBytesLimit: number;
    unsupportedFormat: number;
  };
  inspected: string[];
  skipped: SkippedFile[];
  outOfScopePaths: string[];
  archiveOmitted: OmittedFile[];
};

export type ArchiveInspection = {
  sha256: string;
  archive: {
    trackedFiles: number;
    inspectedFiles: number;
    omittedFiles: number;
    omissions: Record<ArchiveOmissionReason, number>;
    omitted: OmittedFile[];
    missedCounts: { dependencies: number; secrets: number; configuration: number };
  };
  secrets: StageInspection;
  configuration: StageInspection;
};

export const ARCHIVE_REASON_LABELS: Record<ArchiveOmissionReason, string> = {
  nonRegular: 'Ссылки и другие нестандартные записи',
  excludedDirectory: 'Файлы в исключённых каталогах',
  unsupportedText: 'Двоичные или неподдерживаемый текст',
  perFileLimit: 'Превышен размер файла',
  totalTextLimit: 'Превышен общий объём текста',
};

export const STAGE_REASON_LABELS: Record<StageSkipReason, string> = {
  invalidName: 'Недопустимый путь',
  tooLarge: 'Файл больше лимита этапа',
  totalBytesLimit: 'Превышен общий объём этапа',
  fileLimit: 'Превышен лимит числа файлов этапа',
  unsupportedFormat: 'Неподдерживаемый формат или кодировка',
};

const TAR_BLOCK = 512;
const ZERO_BLOCK = new Uint8Array(TAR_BLOCK);
const USTAR_MAGIC = new TextEncoder().encode('ustar\0' + '00');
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
const textEncoder = new TextEncoder();
// eslint-disable-next-line no-control-regex -- Reject control characters in archive metadata and text.
const metadataControls = /[\x00-\x1f\x7f-\x9f]/;
// eslint-disable-next-line no-control-regex -- Reject binary/control bytes in text candidates.
const binaryControls = /[\x00-\x08\x0b-\x0c\x0e-\x1f\x7f-\x9f]/;
const LOCKFILE_BYTES = 2 * 1024 ** 2;

const CONFIGURATION_POLICY = {
  files: 1_024,
  fileBytes: 64 * 1024,
  totalBytes: 512 * 1024,
};
const SECRET_POLICY = {
  files: 512,
  fileBytes: 128 * 1024,
  totalBytes: 2 * 1024 * 1024,
};
const DOCKERFILE_NAME = /^(?:Dockerfile(?:\.[\w.-]+)?|[\w.-]+\.Dockerfile)$/i;
const COMPOSE_NAME = /^(?:docker-)?compose(?:\.[\w.-]+)?\.ya?ml$/i;
const CREDENTIAL_NAME =
  /^(?:\.env(?:\.[\w.-]+)?|\.npmrc|\.netrc|credentials|id_(?:rsa|dsa|ecdsa|ed25519))$|\.(?:env|key|pem)$/i;
const SECRET_TEXT_NAME = /^(?:readme|makefile)$/i;
const SECRET_TEXT_EXTENSION =
  /\.(?:bash|cfg|conf|cs|go|hcl|html?|ini|java|js|json|jsonc|jsx|md|mjs|php|py|rb|rs|sh|sql|tf|toml|ts|tsx|txt|xml|ya?ml|zsh)$/i;

function reject(message: string): never {
  throw new ArchiveInspectionError(message);
}

export function isArchiveInspectionAbort(error: unknown): boolean {
  return (
    (typeof DOMException !== 'undefined' && error instanceof DOMException && error.name === 'AbortError') ||
    (error instanceof Error && error.name === 'AbortError')
  );
}

function throwIfAborted(signal?: AbortSignal) {
  if (signal?.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }
}

function byteLength(value: string) {
  return textEncoder.encode(value).byteLength;
}

function latin1(bytes: Uint8Array) {
  let result = '';
  for (let index = 0; index < bytes.length; index++) {
    result += String.fromCharCode(bytes[index]);
  }

  return result;
}

function hasNonZero(bytes: Uint8Array) {
  for (const byte of bytes) {
    if (byte !== 0) {
      return true;
    }
  }

  return false;
}

function equalBytes(left: Uint8Array, right: Uint8Array) {
  if (left.length !== right.length) {
    return false;
  }

  for (let index = 0; index < left.length; index++) {
    if (left[index] !== right[index]) {
      return false;
    }
  }

  return true;
}

function readOctal(bytes: Uint8Array) {
  const match = /^ *([0-7]+)[\0 ]*$/.exec(latin1(bytes));

  if (!match) {
    reject('Некорректный заголовок tar');
  }

  return Number.parseInt(match[1], 8);
}

function readTarMember(tar: Uint8Array, offset: number, header: Uint8Array) {
  if (!equalBytes(header.subarray(257, 265), USTAR_MAGIC)) {
    reject('Ожидался tar в формате USTAR');
  }

  let checksum = 0;
  for (let index = 0; index < TAR_BLOCK; index++) {
    checksum += index >= 148 && index < 156 ? 32 : header[index];
  }

  if (checksum !== readOctal(header.subarray(148, 156))) {
    reject('Контрольная сумма tar не совпала');
  }

  const size = readOctal(header.subarray(124, 136));
  const start = offset + TAR_BLOCK;
  const end = start + size;
  const next = start + Math.ceil(size / TAR_BLOCK) * TAR_BLOCK;

  if (!Number.isSafeInteger(next) || next > tar.length || hasNonZero(tar.subarray(end, next))) {
    reject('Некорректный размер записи tar');
  }

  return {
    type: String.fromCharCode(header[156] || 48),
    bytes: tar.subarray(start, end),
    next,
  };
}

function readPax(bytes: Uint8Array, allowed: Set<string>) {
  if (!bytes.length || bytes.length > ARCHIVE_LIMITS.paxBytes) {
    reject('Некорректные метаданные PAX');
  }

  const records = new Map<string, string>();
  for (let offset = 0; offset < bytes.length; ) {
    const space = bytes.indexOf(32, offset);

    if (space <= offset || space - offset > 4) {
      reject('Некорректные метаданные PAX');
    }

    const length = latin1(bytes.subarray(offset, space));

    if (!/^[1-9][0-9]*$/.test(length)) {
      reject('Некорректные метаданные PAX');
    }

    const end = offset + Number(length);

    if (end <= space + 3 || end > bytes.length || bytes[end - 1] !== 10) {
      reject('Некорректные метаданные PAX');
    }

    const record = utf8.decode(bytes.subarray(space + 1, end - 1));
    const equals = record.indexOf('=');

    if (equals < 1) {
      reject('Некорректные метаданные PAX');
    }

    const key = record.slice(0, equals);
    const value = record.slice(equals + 1);

    if (!allowed.has(key) || records.has(key) || !value || byteLength(value) > ARCHIVE_LIMITS.paxFieldBytes) {
      reject('Некорректные метаданные PAX');
    }

    if (metadataControls.test(value)) {
      reject('Некорректные метаданные PAX');
    }

    records.set(key, value);
    offset = end;
  }

  return records;
}

function readTarNameField(field: Uint8Array) {
  const nul = field.indexOf(0);

  if (nul < 0) {
    return utf8.decode(field);
  }

  if (hasNonZero(field.subarray(nul))) {
    reject('Некорректное имя в tar');
  }

  return utf8.decode(field.subarray(0, nul));
}

function readTarName(header: Uint8Array) {
  const name = readTarNameField(header.subarray(0, 100));
  const prefix = readTarNameField(header.subarray(345, 500));

  if (!name) {
    reject('Пустое имя в tar');
  }

  return prefix ? `${prefix}/${name}` : name;
}

function splitPath(path: string) {
  if (
    byteLength(path) > ARCHIVE_LIMITS.pathBytes ||
    metadataControls.test(path) ||
    /[\\:\u202a-\u202e\u2066-\u2069]/u.test(path)
  ) {
    reject('Недопустимый путь в tar');
  }

  const parts = path.split('/');

  if (
    parts.length > ARCHIVE_LIMITS.pathDepth ||
    parts.some((part) => !part || part === '.' || part === '..')
  ) {
    reject('Недопустимый путь в tar');
  }

  return parts;
}

function dependencyLockType(name: string) {
  return (
    {
      'package-lock.json': 'npm',
      'pnpm-lock.yaml': 'pnpm',
      'yarn.lock': 'yarn',
      'bun.lock': 'bun',
    } as Record<string, string>
  )[name];
}

function isDependencyLockName(name: string) {
  return (
    dependencyLockType(name) !== undefined ||
    name === 'go.sum' ||
    name === 'npm-shrinkwrap.json' ||
    /(?:\.lock(?:b|file)?|[-.]lock\.(?:json|ya?ml))$/i.test(name)
  );
}

function isConfigName(name: string) {
  return (
    (DOCKERFILE_NAME.test(name) && !name.toLowerCase().endsWith('.dockerignore')) || COMPOSE_NAME.test(name)
  );
}

type StaticInputKind = 'configuration' | 'credential' | 'text' | 'other';

function staticInputKind(name: string, fileBytes = 0): StaticInputKind {
  if (fileBytes > SECRET_POLICY.fileBytes) {
    return 'other';
  }

  if (isConfigName(name)) {
    return fileBytes <= CONFIGURATION_POLICY.fileBytes ? 'configuration' : 'text';
  }

  if (CREDENTIAL_NAME.test(name)) {
    return 'credential';
  }

  if (SECRET_TEXT_NAME.test(name) || SECRET_TEXT_EXTENSION.test(name)) {
    return 'text';
  }

  return 'other';
}

function staticInputPriority(kind: StaticInputKind) {
  return { configuration: 1, credential: 2, text: 3, other: 4 }[kind];
}

async function inflateArchive(compressed: Uint8Array, signal?: AbortSignal) {
  if (compressed.length < 20 || compressed.length > ARCHIVE_LIMITS.compressedBytes) {
    reject('Архив вне лимита: допустимы файлы до 32 МБ.');
  }

  if (typeof DecompressionStream === 'undefined') {
    reject('Браузер не умеет распаковывать gzip. Используйте локальный скрипт.');
  }

  throwIfAborted(signal);
  const copy = new Uint8Array(compressed.byteLength);
  copy.set(compressed);
  const stream = (() => {
    try {
      const decompressor = new DecompressionStream('gzip');

      return new Blob([copy.buffer]).stream().pipeThrough(decompressor);
    } catch {
      return reject('Не удалось распаковать gzip');
    }
  })();
  const reader = stream.getReader();
  const onAbort = () => {
    void reader.cancel().catch(() => undefined);
  };
  signal?.addEventListener('abort', onAbort, { once: true });
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      throwIfAborted(signal);
      let result: ReadableStreamReadResult<Uint8Array>;
      try {
        result = await reader.read();
      } catch {
        throwIfAborted(signal);
        reject('Не удалось распаковать gzip');
      }
      throwIfAborted(signal);

      if (result.done) {
        break;
      }

      total += result.value.byteLength;

      if (total > ARCHIVE_LIMITS.expandedBytes) {
        void reader.cancel().catch(() => undefined);
        reject('Распакованный архив больше 96 МБ.');
      }

      chunks.push(result.value);
    }
  } finally {
    signal?.removeEventListener('abort', onAbort);
    try {
      reader.releaseLock();
    } catch {
      // The stream may already be closed after a limit or abort.
    }
  }
  const tar = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    tar.set(chunk, offset);
    offset += chunk.byteLength;
  }

  return tar;
}

type ArchiveFile = { path: string; bytes: Uint8Array; scopeKind: StaticInputKind; isConfig: boolean };
type Candidate = ArchiveFile & { isLockfile: boolean; priority: number };

function readArchive(tar: Uint8Array, signal?: AbortSignal) {
  if (tar.length < 3 * TAR_BLOCK || tar.length % TAR_BLOCK) {
    reject('Некорректный tar');
  }

  const candidates: Candidate[] = [];
  const omitted: OmittedFile[] = [];
  const omissions: Record<ArchiveOmissionReason, number> = {
    nonRegular: 0,
    excludedDirectory: 0,
    unsupportedText: 0,
    perFileLimit: 0,
    totalTextLimit: 0,
  };
  const missedCounts = { dependencies: 0, secrets: 0, configuration: 0 };
  const paths = new Map<string, boolean>();
  let trackedFiles = 0;
  let root: string | undefined;
  let globalPax: Map<string, string> | undefined;
  let pax: Map<string, string> | undefined;
  let entries = 0;

  function recordMissed(candidate: Candidate) {
    if (candidate.isLockfile) {
      missedCounts.dependencies += 1;
    }

    if (candidate.scopeKind !== 'other') {
      missedCounts.secrets += 1;
    }

    if (candidate.scopeKind === 'configuration') {
      missedCounts.configuration += 1;
    }
  }

  for (let offset = 0; offset < tar.length; ) {
    throwIfAborted(signal);
    const header = tar.subarray(offset, offset + TAR_BLOCK);

    if (equalBytes(header, ZERO_BLOCK)) {
      if (
        !root ||
        pax ||
        tar.length - offset < 2 * TAR_BLOCK ||
        hasNonZero(tar.subarray(offset + TAR_BLOCK))
      ) {
        reject('Некорректное завершение tar');
      }

      for (const path of paths.keys()) {
        for (let slash = path.lastIndexOf('/'); slash >= 0; slash = path.lastIndexOf('/', slash - 1)) {
          const directory = paths.get(path.slice(0, slash));

          if (directory === false) {
            reject('Файл и каталог с одним путём');
          }

          if (directory === true) {
            break;
          }
        }
      }
      const selected = new Set<Candidate>();
      let bytesRemaining = ARCHIVE_LIMITS.textTotalBytes;
      const prioritized = [...candidates].sort(
        (left, right) => left.priority - right.priority || left.bytes.length - right.bytes.length,
      );
      for (const [index, candidate] of prioritized.entries()) {
        if (index % 128 === 0) {
          throwIfAborted(signal);
        }

        if (!isUtf8(candidate.bytes) || binaryControls.test(utf8.decode(candidate.bytes))) {
          omissions.unsupportedText += 1;
          recordMissed(candidate);
          omitted.push({ path: candidate.path, reason: 'unsupportedText' });
          continue;
        }

        if (candidate.bytes.length > bytesRemaining) {
          omissions.totalTextLimit += 1;
          recordMissed(candidate);
          omitted.push({ path: candidate.path, reason: 'totalTextLimit' });
          continue;
        }

        selected.add(candidate);
        bytesRemaining -= candidate.bytes.length;
      }
      const files: ArchiveFile[] = candidates
        .filter((candidate) => selected.has(candidate))
        .map(({ path, bytes, scopeKind, isConfig }) => ({
          path,
          bytes,
          scopeKind,
          isConfig: isConfig || scopeKind === 'configuration',
        }));

      return {
        files,
        trackedFiles,
        omittedFiles: trackedFiles - files.length,
        omissions,
        omitted,
        missedCounts,
      };
    }

    if (++entries > ARCHIVE_LIMITS.entries) {
      reject('Слишком много записей tar: допустимо до 10 000.');
    }

    const { type, bytes, next } = readTarMember(tar, offset, header);
    offset = next;

    if (type === 'g') {
      if (globalPax || root || pax) {
        reject('Некорректный глобальный PAX');
      }

      globalPax = readPax(bytes, GLOBAL_PAX_KEYS);
      continue;
    }

    if (type === 'x') {
      if (pax) {
        reject('Некорректный локальный PAX');
      }

      pax = readPax(bytes, LOCAL_PAX_KEYS);
      continue;
    }

    const directory = type === '5';
    const regular = type === '0';

    if (!ENTRY_TYPES.has(type) || (!regular && bytes.length)) {
      reject('Неподдерживаемая запись tar');
    }

    if (pax?.has('linkpath') && type !== '1' && type !== '2') {
      reject('Некорректный linkpath PAX');
    }

    const effectiveName = pax?.get('path') ?? readTarName(header);
    pax = undefined;
    const name = directory && effectiveName.endsWith('/') ? effectiveName.slice(0, -1) : effectiveName;
    const parts = splitPath(name);

    if (!root) {
      if (!directory || parts.length !== 1) {
        reject('Ожидался корневой каталог архива');
      }

      root = parts[0];
      continue;
    }

    if (parts[0] !== root || parts.length === 1) {
      reject('Путь вне корневого каталога архива');
    }

    const path = name.slice(root.length + 1);

    if (paths.has(path)) {
      reject('Повторяющаяся запись tar');
    }

    paths.set(path, directory);

    if (directory) {
      continue;
    }

    trackedFiles += 1;

    if (!regular) {
      omissions.nonRegular += 1;
      omitted.push({ path, reason: 'nonRegular' });
      continue;
    }

    if (parts.slice(1, -1).some((part) => OMITTED_DIRECTORIES.has(part.toLowerCase()))) {
      omissions.excludedDirectory += 1;
      omitted.push({ path, reason: 'excludedDirectory' });
      continue;
    }

    const basename = parts.at(-1)!;
    const supportedLockfile = dependencyLockType(basename) !== undefined;
    const lockfileBudget = supportedLockfile || basename === 'npm-shrinkwrap.json';
    const scopeKind = staticInputKind(basename);
    const candidate: Candidate = {
      path,
      bytes,
      scopeKind,
      isConfig: isConfigName(basename),
      isLockfile: isDependencyLockName(basename),
      priority: supportedLockfile ? 0 : staticInputPriority(staticInputKind(basename, bytes.length)),
    };

    if (bytes.length > (lockfileBudget ? LOCKFILE_BYTES : ARCHIVE_LIMITS.textFileBytes)) {
      omissions.perFileLimit += 1;
      recordMissed(candidate);
      omitted.push({ path, reason: 'perFileLimit' });
      continue;
    }

    candidates.push(candidate);
  }

  return reject('Не найден конец tar');
}

function isUtf8(bytes: Uint8Array) {
  try {
    utf8.decode(bytes);

    return true;
  } catch {
    return false;
  }
}

function relativeFileName(path: string) {
  if (path.length === 0 || path.length > 512 || /[\\\p{Cc}]/u.test(path)) {
    return undefined;
  }

  const segments = path.split('/');

  if (segments.some((segment) => segment === '' || segment === '.' || segment === '..')) {
    return undefined;
  }

  return segments.at(-1);
}

function readTextLines(bytes: Uint8Array) {
  for (const byte of bytes) {
    if ((byte < 32 && byte !== 9 && byte !== 10 && byte !== 13) || byte === 127) {
      return null;
    }
  }
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);

    if (/[\u0080-\u009f]/.test(text)) {
      return null;
    }

    return text.split(/\r?\n/);
  } catch {
    return null;
  }
}

const DOCKER_DIRECTIVE = /^#[ \t]*(escape|syntax)[ \t]*=[ \t]*(.*)$/i;
const STANDARD_DOCKER_SYNTAX = /^docker\/dockerfile:1(?:\.\d+(?:\.\d+)?)?[ \t]*$/;
const DOCKER_CONTINUATION = /(^|[^\\])\\[ \t]*$/;
const DOCKER_INSTRUCTION = /^([a-z]+)[ \t]+(\S.*)$/i;

function inspectDockerfile(lines: string[]) {
  const parts: string[] = [];
  let hasStage = false;
  for (const raw of lines) {
    if (/[\r\u2028\u2029]/.test(raw)) {
      return false;
    }

    const line = raw.replace(/^[ \t]+/, '');

    if (line === '') {
      continue;
    }

    if (line.startsWith('#')) {
      const directive = DOCKER_DIRECTIVE.exec(line);

      if (directive?.[1].toLowerCase() === 'escape' && !/^\\[ \t]*$/.test(directive[2])) {
        return false;
      }

      if (directive?.[1].toLowerCase() === 'syntax' && !STANDARD_DOCKER_SYNTAX.test(directive[2])) {
        return false;
      }

      continue;
    }

    const part = parts.length === 0 ? line : raw;
    const continuation = DOCKER_CONTINUATION.exec(part);

    if (continuation) {
      parts.push(part.slice(0, continuation.index + continuation[1].length));
      continue;
    }

    parts.push(part);
    const logicalLine = parts.join('');
    parts.length = 0;

    if (logicalLine.includes('<<')) {
      return false;
    }

    const instruction = DOCKER_INSTRUCTION.exec(logicalLine);

    if (instruction === null) {
      return false;
    }

    const verb = instruction[1].toUpperCase();

    if (verb === 'FROM') {
      hasStage = true;
    }

    if (!hasStage && verb !== 'ARG') {
      return false;
    }
  }

  return hasStage && parts.length === 0;
}

const COMPOSE_MAPPING = /^([\w.-]+):(?: +(.*))?$/;
const COMPOSE_SEQUENCE = /^-(?: +(.*))?$/;
const COMPOSE_BLOCK_SCALAR = /^[|>][-+]?$/;
const COMPOSE_QUOTED_SCALAR = /^(?:"[^"\\]*"|'[^']*')$/;

function composeValue(raw: string) {
  const comment = raw.startsWith('#') ? 0 : raw.indexOf(' #');
  let end = comment === -1 ? raw.length : comment;
  while (end > 0 && raw[end - 1] === ' ') {
    end -= 1;
  }

  return raw.slice(0, end);
}

function supportedComposeValue(value: string) {
  if (value === '' || value === '[]' || value === '{}') {
    return true;
  }

  if (COMPOSE_BLOCK_SCALAR.test(value) || COMPOSE_QUOTED_SCALAR.test(value)) {
    return true;
  }

  return /^(?:[A-Za-z0-9_./$+]|-(?=[^ ]))/.test(value) && !/:(?: |$)/.test(value);
}

function inspectCompose(lines: string[]) {
  const levels: { indent: number; keys: Set<string> | null; parentKey?: string }[] = [
    { indent: 0, keys: new Set() },
  ];
  let parent: { key: string | undefined } | null = null;
  let blockIndent: number | null = null;
  let serviceCount = 0;
  for (const raw of lines) {
    const line = raw.replace(/^ +/, '');

    if (line === '' || line.startsWith('#')) {
      continue;
    }

    const indent = raw.length - line.length;

    if (blockIndent !== null && indent > blockIndent) {
      continue;
    }

    blockIndent = null;

    if (/[\t\r\u2028\u2029]/.test(line)) {
      return false;
    }

    const mapping = COMPOSE_MAPPING.exec(line);
    const sequence = mapping === null ? COMPOSE_SEQUENCE.exec(line) : null;

    if (mapping === null && sequence === null) {
      return false;
    }

    const key = mapping?.[1];
    const value = composeValue(mapping?.[2] ?? sequence?.[1] ?? '');

    if (!supportedComposeValue(value)) {
      return false;
    }

    let level = levels.at(-1)!;

    if (indent > level.indent) {
      if (parent === null) {
        return false;
      }

      level = { indent, parentKey: parent.key, keys: key === undefined ? null : new Set() };
      levels.push(level);
    } else {
      while (indent < level.indent) {
        levels.pop();
        level = levels.at(-1)!;
      }

      if (indent !== level.indent) {
        return false;
      }
    }

    if (key === undefined) {
      if (level.keys !== null) {
        return false;
      }
    } else {
      if (level.keys === null || level.keys.has(key)) {
        return false;
      }

      level.keys.add(key);
    }

    parent = value === '' ? { key } : null;

    if (COMPOSE_BLOCK_SCALAR.test(value)) {
      blockIndent = indent;
    }

    if (levels.length === 1 && key === 'services' && value !== '') {
      return false;
    }

    if (levels[1]?.parentKey !== 'services') {
      continue;
    }

    if (levels.length === 2) {
      if (key === undefined || value !== '') {
        return false;
      }

      serviceCount += 1;
    }
  }

  return serviceCount > 0;
}

function configurationInspector(name: string) {
  if (DOCKERFILE_NAME.test(name) && !name.toLowerCase().endsWith('.dockerignore')) {
    return inspectDockerfile;
  }

  if (COMPOSE_NAME.test(name)) {
    return inspectCompose;
  }

  return undefined;
}

function inspectStage(
  files: ArchiveFile[],
  check: 'secrets' | 'configuration',
  signal?: AbortSignal,
): StageInspection {
  const policy = check === 'secrets' ? SECRET_POLICY : CONFIGURATION_POLICY;
  const selectInspector =
    check === 'secrets'
      ? (name: string) => (staticInputKind(name) !== 'other' ? () => true : undefined)
      : (name: string) => configurationInspector(name);
  const candidates: {
    path: string;
    bytes: Uint8Array;
    inspect: (lines: string[]) => boolean;
    priority: number;
  }[] = [];
  const coverage = {
    inScope: 0,
    outOfScope: 0,
    invalidName: 0,
    tooLarge: 0,
    fileLimit: 0,
    totalBytesLimit: 0,
    unsupportedFormat: 0,
  };
  const skipped: SkippedFile[] = [];
  const outOfScopePaths: string[] = [];
  let candidateBytes = 0;
  for (const [index, file] of files.entries()) {
    if (index % 128 === 0) {
      throwIfAborted(signal);
    }

    const name = relativeFileName(file.path);

    if (name === undefined) {
      coverage.invalidName += 1;
      skipped.push({ path: file.path, reason: 'invalidName' });
      continue;
    }

    const inspect = selectInspector(name);

    if (inspect === undefined) {
      coverage.outOfScope += 1;
      outOfScopePaths.push(file.path);
      continue;
    }

    coverage.inScope += 1;

    if (file.bytes.length > policy.fileBytes) {
      coverage.tooLarge += 1;
      skipped.push({ path: file.path, reason: 'tooLarge' });
      continue;
    }

    let priority = 1;

    if (file.bytes.length === 0) {
      priority = 2;
    } else if (check === 'secrets' && CREDENTIAL_NAME.test(name)) {
      priority = 0;
    }

    candidates.push({ path: file.path, bytes: file.bytes, inspect, priority });
    candidateBytes += file.bytes.length;
  }

  if (candidates.length > policy.files || candidateBytes > policy.totalBytes) {
    candidates.sort(
      (left, right) => left.priority - right.priority || left.bytes.length - right.bytes.length,
    );
  }

  let attempts = 0;
  let bytesRemaining = policy.totalBytes;
  let inspectedFiles = 0;
  const inspected: string[] = [];
  for (const [index, { path, bytes, inspect }] of candidates.entries()) {
    if (index % 64 === 0) {
      throwIfAborted(signal);
    }

    if (attempts === policy.files) {
      coverage.fileLimit += candidates.length - index;
      for (const rest of candidates.slice(index)) {
        skipped.push({ path: rest.path, reason: 'fileLimit' });
      }
      break;
    }

    if (bytes.length > bytesRemaining) {
      coverage.totalBytesLimit += 1;
      skipped.push({ path, reason: 'totalBytesLimit' });
      continue;
    }

    attempts += 1;
    bytesRemaining -= bytes.length;
    const lines = readTextLines(bytes);

    if (lines === null || !inspect(lines)) {
      coverage.unsupportedFormat += 1;
      skipped.push({ path, reason: 'unsupportedFormat' });
      continue;
    }

    inspectedFiles += 1;
    inspected.push(path);
  }

  return { coverage, inspectedFiles, inspected, skipped, outOfScopePaths, archiveOmitted: [] };
}

async function sha256Hex(bytes: Uint8Array) {
  if (!globalThis.crypto?.subtle) {
    reject('Браузер не поддерживает SHA-256. Используйте локальный скрипт.');
  }

  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', copy);

  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function inspectArchiveBytes(tar: Uint8Array, signal?: AbortSignal) {
  const archive = readArchive(tar, signal);
  const secrets = inspectStage(archive.files, 'secrets', signal);
  const configuration = inspectStage(archive.files, 'configuration', signal);
  const archiveOmittedSecrets = archive.omitted.filter((item) => {
    const basename = item.path.split('/').at(-1)!;

    return (
      item.reason !== 'nonRegular' &&
      item.reason !== 'excludedDirectory' &&
      staticInputKind(basename) !== 'other'
    );
  });
  const archiveOmittedConfiguration = archive.omitted.filter((item) => {
    const basename = item.path.split('/').at(-1)!;

    return item.reason !== 'nonRegular' && item.reason !== 'excludedDirectory' && isConfigName(basename);
  });

  return { archive, secrets, configuration, archiveOmittedSecrets, archiveOmittedConfiguration };
}

export async function inspectGitHubSourceArchive(
  compressed: Uint8Array,
  signal?: AbortSignal,
): Promise<ArchiveInspection> {
  if (compressed.length < 20 || compressed.length > ARCHIVE_LIMITS.compressedBytes) {
    reject('Архив вне лимита: допустимы файлы до 32 МБ.');
  }

  throwIfAborted(signal);
  try {
    const sha256 = await sha256Hex(compressed);
    throwIfAborted(signal);
    const tar = await inflateArchive(compressed, signal);
    throwIfAborted(signal);
    const result = inspectArchiveBytes(tar, signal);
    throwIfAborted(signal);

    return {
      sha256,
      archive: {
        trackedFiles: result.archive.trackedFiles,
        inspectedFiles: result.archive.files.length,
        omittedFiles: result.archive.omittedFiles,
        omissions: result.archive.omissions,
        omitted: result.archive.omitted,
        missedCounts: result.archive.missedCounts,
      },
      secrets: { ...result.secrets, archiveOmitted: result.archiveOmittedSecrets },
      configuration: { ...result.configuration, archiveOmitted: result.archiveOmittedConfiguration },
    };
  } catch (error) {
    if (error instanceof ArchiveInspectionError || isArchiveInspectionAbort(error)) {
      throw error;
    }

    throw new ArchiveInspectionError('Некорректный архив tar.gz.');
  }
}
