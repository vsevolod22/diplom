#!/usr/bin/env node
// Local, offline reproduction of the GitHub source archive selection and the
// secrets/configuration coverage rules from server/api/src/github.
// It reads only archive metadata and file bytes in memory, and prints paths,
// counts and reasons. It never prints file contents.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { isUtf8 } from 'node:buffer';
import { gunzipSync } from 'node:zlib';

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
const metadataControls = /[\x00-\x1f\x7f-\x9f]/;
const binaryControls = /[\x00-\x08\x0b-\x0c\x0e-\x1f\x7f-\x9f]/;
const LOCKFILE_BYTES = 2 * 1024 ** 2;

const CONFIGURATION_POLICY = {
  files: 1_024,
  fileBytes: 64 * 1024,
  totalBytes: 512 * 1024,
  unknownTypesAffectCoverage: false,
};
const SECRET_POLICY = {
  files: 512,
  fileBytes: 128 * 1024,
  totalBytes: 2 * 1024 * 1024,
  unknownTypesAffectCoverage: true,
};
const DOCKERFILE_NAME = /^(?:Dockerfile(?:\.[\w.-]+)?|[\w.-]+\.Dockerfile)$/i;
const COMPOSE_NAME = /^(?:docker-)?compose(?:\.[\w.-]+)?\.ya?ml$/i;
const CREDENTIAL_NAME =
  /^(?:\.env(?:\.[\w.-]+)?|\.npmrc|\.netrc|credentials|id_(?:rsa|dsa|ecdsa|ed25519))$|\.(?:env|key|pem)$/i;
const SECRET_TEXT_NAME = /^(?:readme|makefile)$/i;
const SECRET_TEXT_EXTENSION =
  /\.(?:bash|cfg|conf|cs|go|hcl|html?|ini|java|js|json|jsonc|jsx|md|mjs|php|py|rb|rs|sh|sql|tf|toml|ts|tsx|txt|xml|ya?ml|zsh)$/i;

function reject(message) {
  throw new Error(message);
}

function hasNonZero(bytes) {
  for (const byte of bytes) {
    if (byte !== 0) {
      return true;
    }
  }

  return false;
}

function readOctal(bytes) {
  const match = /^ *([0-7]+)[\0 ]*$/.exec(bytes.toString('latin1'));

  if (!match) {
    reject('Некорректный заголовок tar');
  }

  return Number.parseInt(match[1], 8);
}

function readTarMember(tar, offset, header) {
  if (!header.subarray(257, 265).equals(USTAR_MAGIC)) {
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

  if (next > tar.length || hasNonZero(tar.subarray(end, next))) {
    reject('Некорректный размер записи tar');
  }

  return { type: String.fromCharCode(header[156] || 48), bytes: tar.subarray(start, end), next };
}

function readPax(bytes, allowed) {
  if (!bytes.length || bytes.length > LIMITS.paxBytes) {
    reject('Некорректные метаданные PAX');
  }

  const records = new Map();
  for (let offset = 0; offset < bytes.length; ) {
    const space = bytes.indexOf(32, offset);

    if (space <= offset || space - offset > 4) {
      reject('Некорректные метаданные PAX');
    }

    const length = bytes.toString('latin1', offset, space);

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

    if (!allowed.has(key) || records.has(key) || !value || Buffer.byteLength(value) > LIMITS.paxFieldBytes) {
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

function readTarNameField(field) {
  const nul = field.indexOf(0);

  if (nul < 0) {
    return utf8.decode(field);
  }

  if (hasNonZero(field.subarray(nul))) {
    reject('Некорректное имя в tar');
  }

  return utf8.decode(field.subarray(0, nul));
}

function readTarName(header) {
  const name = readTarNameField(header.subarray(0, 100));
  const prefix = readTarNameField(header.subarray(345, 500));

  if (!name) {
    reject('Пустое имя в tar');
  }

  return prefix ? `${prefix}/${name}` : name;
}

function splitPath(path) {
  if (
    Buffer.byteLength(path) > LIMITS.pathBytes ||
    metadataControls.test(path) ||
    /[\\:\u202a-\u202e\u2066-\u2069]/u.test(path)
  ) {
    reject('Недопустимый путь в tar');
  }

  const parts = path.split('/');

  if (parts.length > LIMITS.pathDepth || parts.some((part) => !part || part === '.' || part === '..')) {
    reject('Недопустимый путь в tar');
  }

  return parts;
}

function dependencyLockType(name) {
  return { 'package-lock.json': 'npm', 'pnpm-lock.yaml': 'pnpm', 'yarn.lock': 'yarn', 'bun.lock': 'bun' }[
    name
  ];
}

function isDependencyLockName(name) {
  return (
    dependencyLockType(name) !== undefined ||
    name === 'go.sum' ||
    name === 'npm-shrinkwrap.json' ||
    /(?:\.lock(?:b|file)?|[-.]lock\.(?:json|ya?ml))$/i.test(name)
  );
}

function isConfigName(name) {
  return (
    (DOCKERFILE_NAME.test(name) && !name.toLowerCase().endsWith('.dockerignore')) || COMPOSE_NAME.test(name)
  );
}

function staticInputKind(name, fileBytes = 0) {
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

function staticInputPriority(kind) {
  return { configuration: 1, credential: 2, text: 3, other: 4 }[kind];
}

function inflateArchive(compressed) {
  if (compressed.length < 20 || compressed.length > LIMITS.compressedBytes) {
    reject('Архив вне лимита');
  }

  try {
    return gunzipSync(compressed, { maxOutputLength: LIMITS.expandedBytes });
  } catch {
    return reject('Не удалось распаковать gzip');
  }
}

function readArchive(compressed) {
  const tar = inflateArchive(compressed);

  if (tar.length < 3 * TAR_BLOCK || tar.length % TAR_BLOCK) {
    reject('Некорректный tar');
  }

  const candidates = [];
  const omitted = [];
  const omissions = {
    nonRegular: 0,
    excludedDirectory: 0,
    unsupportedText: 0,
    perFileLimit: 0,
    totalTextLimit: 0,
  };
  const missedCounts = { dependencies: 0, secrets: 0, configuration: 0 };
  const paths = new Map();
  const dropped = [];
  let trackedFiles = 0;
  let root;
  let globalPax;
  let pax;
  let entries = 0;

  function recordMissed(candidate) {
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
    const header = tar.subarray(offset, offset + TAR_BLOCK);

    if (header.equals(ZERO_BLOCK)) {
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
      const selected = new Set();
      let bytesRemaining = LIMITS.textTotalBytes;
      const prioritized = [...candidates].sort(
        (left, right) => left.priority - right.priority || left.bytes.length - right.bytes.length,
      );
      for (const candidate of prioritized) {
        if (!isUtf8(candidate.bytes) || binaryControls.test(candidate.bytes.toString('utf8'))) {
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
      const files = candidates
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

    if (++entries > LIMITS.entries) {
      reject('Слишком много записей tar');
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

    const basename = parts.at(-1);
    const supportedLockfile = dependencyLockType(basename) !== undefined;
    const lockfileBudget = supportedLockfile || basename === 'npm-shrinkwrap.json';
    const scopeKind = staticInputKind(basename);
    const candidate = {
      path,
      bytes,
      scopeKind,
      isConfig: isConfigName(basename),
      isLockfile: isDependencyLockName(basename),
      priority: supportedLockfile ? 0 : staticInputPriority(staticInputKind(basename, bytes.length)),
    };

    if (bytes.length > (lockfileBudget ? LOCKFILE_BYTES : LIMITS.textFileBytes)) {
      omissions.perFileLimit += 1;
      recordMissed(candidate);
      omitted.push({ path, reason: 'perFileLimit' });
      continue;
    }

    candidates.push(candidate);
  }

  return reject('Не найден конец tar');
}

function relativeFileName(path) {
  if (path.length === 0 || path.length > 512 || /[\\\p{Cc}]/u.test(path)) {
    return undefined;
  }

  const segments = path.split('/');

  if (segments.some((segment) => segment === '' || segment === '.' || segment === '..')) {
    return undefined;
  }

  return segments.at(-1);
}

function readTextLines(bytes) {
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
const DOCKER_ROOT = /^(?:root|0)(?::[\w.-]+)?[ \t]*$/;

function inspectDockerfile(lines) {
  const parts = [];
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

function composeValue(raw) {
  const comment = raw.startsWith('#') ? 0 : raw.indexOf(' #');
  let end = comment === -1 ? raw.length : comment;
  while (end > 0 && raw[end - 1] === ' ') {
    end -= 1;
  }

  return raw.slice(0, end);
}

function supportedComposeValue(value) {
  if (value === '' || value === '[]' || value === '{}') {
    return true;
  }

  if (COMPOSE_BLOCK_SCALAR.test(value) || COMPOSE_QUOTED_SCALAR.test(value)) {
    return true;
  }

  return /^(?:[A-Za-z0-9_./$+]|-(?=[^ ]))/.test(value) && !/:(?: |$)/.test(value);
}

function inspectCompose(lines) {
  const levels = [{ indent: 0, keys: new Set() }];
  let parent = null;
  let blockIndent = null;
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

    let level = levels.at(-1);

    if (indent > level.indent) {
      if (parent === null) {
        return false;
      }

      level = { indent, parentKey: parent.key, keys: key === undefined ? null : new Set() };
      levels.push(level);
    } else {
      while (indent < level.indent) {
        levels.pop();
        level = levels.at(-1);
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

function configurationInspector(name) {
  if (DOCKERFILE_NAME.test(name) && !name.toLowerCase().endsWith('.dockerignore')) {
    return inspectDockerfile;
  }

  if (COMPOSE_NAME.test(name)) {
    return inspectCompose;
  }

  return undefined;
}

function inspectStage(files, check) {
  const policy = check === 'secrets' ? SECRET_POLICY : CONFIGURATION_POLICY;
  const selectInspector =
    check === 'secrets'
      ? (name) => (staticInputKind(name) !== 'other' ? () => true : undefined)
      : configurationInspector;
  const candidates = [];
  const coverage = {
    inScope: 0,
    outOfScope: 0,
    invalidName: 0,
    tooLarge: 0,
    fileLimit: 0,
    totalBytesLimit: 0,
    unsupportedFormat: 0,
  };
  const skipped = [];
  const outOfScopePaths = [];
  let candidateBytes = 0;
  for (const file of files) {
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
  const inspected = [];
  for (const [index, { path, bytes, inspect }] of candidates.entries()) {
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

  return { coverage, inspectedFiles, inspected, skipped, outOfScopePaths };
}

const archiveReasonLabels = {
  nonRegular: 'ссылки и другие нестандартные записи',
  excludedDirectory: 'файлы в исключённых каталогах',
  unsupportedText: 'двоичные или неподдерживаемый текст',
  perFileLimit: 'превышен размер файла',
  totalTextLimit: 'превышен общий объём текста',
};
const stageReasonLabels = {
  invalidName: 'недопустимый путь',
  tooLarge: 'файл больше лимита этапа',
  totalBytesLimit: 'превышен общий лимит объёма этапа',
  fileLimit: 'превышен лимит числа файлов этапа',
  unsupportedFormat: 'неподдерживаемый формат или кодировка',
  archiveOmitted: 'пропущено при отборе архива',
};

function printStage(name, stage, archiveOmitted, archiveOmittedPaths, files) {
  console.log(`\n${name}:`);
  const available = files.length;
  console.log(`  доступно для анализа: ${available}`);
  console.log(`  в области проверки: ${stage.coverage.inScope}; вне области: ${stage.coverage.outOfScope}`);
  console.log(
    `  проверено: ${stage.inspectedFiles}; не проверено из доступных: ${available - stage.inspectedFiles}`,
  );
  const reasonCounts = {
    outOfScope: stage.coverage.outOfScope,
    ...stage.coverage,
    archiveOmitted,
  };
  delete reasonCounts.inScope;
  for (const [reason, count] of Object.entries(reasonCounts)) {
    if (!count || reason === 'outOfScope') {
      continue;
    }

    console.log(`  ${stageReasonLabels[reason]}: ${count}`);
    for (const item of stage.skipped.filter((item) => item.reason === reason)) {
      console.log(`    - ${item.path}`);
    }

    if (reason === 'archiveOmitted') {
      for (const path of archiveOmittedPaths) {
        console.log(`    - ${path}`);
      }
    }
  }

  if (stage.coverage.outOfScope) {
    console.log(`  вне области проверки (тип или имя файла): ${stage.coverage.outOfScope}`);

    if (name === 'Возможные секреты') {
      for (const path of stage.outOfScopePaths) {
        console.log(`    - ${path}`);
      }
    }
  }

  if (stage.inspected.length) {
    console.log(`  проверенные файлы (${stage.inspected.length}):`);
    for (const path of stage.inspected) {
      console.log(`    - ${path}`);
    }
  }
}

function main() {
  const args = process.argv.slice(2);
  const flags = new Set(args.filter((arg) => arg.startsWith('--')));
  const file = args.find((arg) => !arg.startsWith('--'));

  if (!file || flags.has('--help') || flags.has('-h')) {
    console.error('Использование: node scripts/github-source-coverage.mjs <archive.tar.gz>');
    console.error(
      'Скрипт читает архив локально, не раскрывает содержимое файлов и печатает только пути и причины пропуска.',
    );
    process.exit(file ? 0 : 2);
  }

  const compressed = readFileSync(file);
  const archive = readArchive(compressed);
  const secrets = inspectStage(archive.files, 'secrets');
  const configuration = inspectStage(archive.files, 'configuration');
  const archiveOmittedSecrets = archive.omitted.filter((item) => {
    const basename = item.path.split('/').at(-1);

    return (
      item.reason !== 'nonRegular' &&
      item.reason !== 'excludedDirectory' &&
      staticInputKind(basename) !== 'other'
    );
  });
  const archiveOmittedConfiguration = archive.omitted.filter((item) => {
    const basename = item.path.split('/').at(-1);

    return item.reason !== 'nonRegular' && item.reason !== 'excludedDirectory' && isConfigName(basename);
  });

  if (flags.has('--json')) {
    console.log(
      JSON.stringify(
        {
          file,
          sha256: createHash('sha256').update(compressed).digest('hex'),
          archive: {
            trackedFiles: archive.trackedFiles,
            inspectedFiles: archive.files.length,
            omittedFiles: archive.omittedFiles,
            omissions: archive.omissions,
            omitted: archive.omitted,
            missedCounts: archive.missedCounts,
          },
          secrets: { ...secrets, archiveOmitted: archiveOmittedSecrets },
          configuration: { ...configuration, archiveOmitted: archiveOmittedConfiguration },
        },
        null,
        2,
      ),
    );

    return;
  }

  console.log(`Архив: ${file}`);
  console.log(`SHA-256 файла: ${createHash('sha256').update(compressed).digest('hex')}`);
  console.log(`Отслеживается файлов: ${archive.trackedFiles}`);
  console.log(`Доступно для анализа: ${archive.files.length}`);
  console.log(`Пропущено при отборе архива: ${archive.omittedFiles}`);
  for (const [reason, count] of Object.entries(archive.omissions)) {
    if (!count) {
      continue;
    }

    console.log(`  ${archiveReasonLabels[reason]}: ${count}`);
    for (const item of archive.omitted.filter((item) => item.reason === reason)) {
      console.log(`    - ${item.path}`);
    }
  }
  printStage(
    'Возможные секреты',
    secrets,
    archiveOmittedSecrets.length,
    archiveOmittedSecrets.map((item) => `${item.path} [${archiveReasonLabels[item.reason]}]`),
    archive.files,
  );
  printStage(
    'Конфигурация (Dockerfile и Compose)',
    configuration,
    archiveOmittedConfiguration.length,
    archiveOmittedConfiguration.map((item) => `${item.path} [${archiveReasonLabels[item.reason]}]`),
    archive.files,
  );

  if (!configuration.coverage.inScope && !archiveOmittedConfiguration.length) {
    console.log('  Dockerfile и файлов Compose нет в доступных файлах снимка.');
  }
}

try {
  main();
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Не удалось разобрать архив');
  process.exit(1);
}
