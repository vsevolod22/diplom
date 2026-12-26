import { ARCHIVE_LIMITS, reject, throwIfAborted } from './guards';
import { TAR_BLOCK, hasNonZero, readPax, readTarMember, readTarName, splitPath } from './tarRecords';

const ENTRY_TYPES = new Set(['0', '1', '2', '3', '4', '5', '6']);
type FileVisitor = (path: string, parts: readonly string[], bytes: Uint8Array, regular: boolean) => void;

function validateParentDirectories(paths: ReadonlyMap<string, boolean>) {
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
}

// `path` is relative to the root, `parts` includes it. Each payload is a view into the expanded tar.
export function visitTarFiles(tar: Uint8Array, visit: FileVisitor, signal?: AbortSignal) {
  if (tar.length < 3 * TAR_BLOCK || tar.length % TAR_BLOCK) {
    reject('Некорректный tar');
  }

  const paths = new Map<string, boolean>();
  let root: string | undefined;
  let globalPax: Map<string, string> | undefined;
  let pax: Map<string, string> | undefined;
  let entries = 0;

  for (let offset = 0; offset < tar.length; ) {
    throwIfAborted(signal);
    const header = tar.subarray(offset, offset + TAR_BLOCK);

    if (!hasNonZero(header)) {
      if (
        !root ||
        pax ||
        tar.length - offset < 2 * TAR_BLOCK ||
        hasNonZero(tar.subarray(offset + TAR_BLOCK))
      ) {
        reject('Некорректное завершение tar');
      }

      validateParentDirectories(paths);

      return;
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

      globalPax = readPax(bytes, type);
      continue;
    }

    if (type === 'x') {
      if (pax) {
        reject('Некорректный локальный PAX');
      }

      pax = readPax(bytes, type);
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

    if (!directory) {
      visit(path, parts, bytes, regular);
    }
  }

  reject('Не найден конец tar');
}
