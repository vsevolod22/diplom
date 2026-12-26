import { ARCHIVE_LIMITS, reject } from './guards';
import { archiveUtf8 } from './text';

export const TAR_BLOCK = 512;
const USTAR_MAGIC = new TextEncoder().encode('ustar\0' + '00');
const GLOBAL_PAX_KEYS = new Set(['comment', 'mtime']);
const LOCAL_PAX_KEYS = new Set(['path', 'linkpath', 'mtime']);
const INVALID_PAX = 'Некорректные метаданные PAX';
const textEncoder = new TextEncoder();
// eslint-disable-next-line no-control-regex -- Reject control characters in archive metadata.
const metadataControls = /[\x00-\x1f\x7f-\x9f]/;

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

export function hasNonZero(bytes: Uint8Array) {
  for (const byte of bytes) {
    if (byte !== 0) {
      return true;
    }
  }

  return false;
}

function readOctal(bytes: Uint8Array) {
  const match = /^ *([0-7]+)[\0 ]*$/.exec(latin1(bytes));

  if (!match) {
    reject('Некорректный заголовок tar');
  }

  return Number.parseInt(match[1], 8);
}

export function readTarMember(tar: Uint8Array, offset: number, header: Uint8Array) {
  for (let index = 0; index < USTAR_MAGIC.length; index++) {
    if (header[257 + index] !== USTAR_MAGIC[index]) {
      reject('Ожидался tar в формате USTAR');
    }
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

function paxRecordEnd(bytes: Uint8Array, offset: number, space: number) {
  if (space <= offset || space - offset > 4) {
    reject(INVALID_PAX);
  }

  const length = latin1(bytes.subarray(offset, space));

  if (!/^[1-9][0-9]*$/.test(length)) {
    reject(INVALID_PAX);
  }

  const end = offset + Number(length);

  if (end <= space + 3 || end > bytes.length || bytes[end - 1] !== 10) {
    reject(INVALID_PAX);
  }

  return end;
}

export function readPax(bytes: Uint8Array, type: 'g' | 'x') {
  if (!bytes.length || bytes.length > ARCHIVE_LIMITS.paxBytes) {
    reject(INVALID_PAX);
  }

  const allowed = type === 'g' ? GLOBAL_PAX_KEYS : LOCAL_PAX_KEYS;
  const records = new Map<string, string>();
  for (let offset = 0; offset < bytes.length; ) {
    const space = bytes.indexOf(32, offset);
    const end = paxRecordEnd(bytes, offset, space);
    const record = archiveUtf8.decode(bytes.subarray(space + 1, end - 1));
    const equals = record.indexOf('=');

    if (equals < 1) {
      reject(INVALID_PAX);
    }

    const key = record.slice(0, equals);
    const value = record.slice(equals + 1);

    if (
      !allowed.has(key) ||
      records.has(key) ||
      !value ||
      byteLength(value) > ARCHIVE_LIMITS.paxFieldBytes ||
      metadataControls.test(value)
    ) {
      reject(INVALID_PAX);
    }

    records.set(key, value);
    offset = end;
  }

  return records;
}

function readTarNameField(field: Uint8Array) {
  const nul = field.indexOf(0);

  if (nul < 0) {
    return archiveUtf8.decode(field);
  }

  if (hasNonZero(field.subarray(nul))) {
    reject('Некорректное имя в tar');
  }

  return archiveUtf8.decode(field.subarray(0, nul));
}

export function readTarName(header: Uint8Array) {
  const name = readTarNameField(header.subarray(0, 100));
  const prefix = readTarNameField(header.subarray(345, 500));

  if (!name) {
    reject('Пустое имя в tar');
  }

  return prefix ? `${prefix}/${name}` : name;
}

export function splitPath(path: string) {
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
