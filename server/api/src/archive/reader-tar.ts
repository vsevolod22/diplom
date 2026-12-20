export function check(condition: unknown): asserts condition {
  if (!condition) {
    throw new Error('Invalid or unsupported image archive');
  }
}

export type TarBudget = { headers: number; names: number; attributes: number };
export type Member = {
  path: string;
  mode: number;
  type: 'file' | 'directory' | 'link' | 'hardlink';
  target: string;
  offset: number;
  size: number;
};

const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
const zero = (bytes: Buffer) => bytes.every((byte) => byte === 0);

function field(bytes: Buffer) {
  const end = bytes.indexOf(0);

  if (end < 0) {
    return decoder.decode(bytes);
  }

  check(zero(bytes.subarray(end)));

  return decoder.decode(bytes.subarray(0, end));
}

function octal(bytes: Buffer) {
  const value = bytes.toString('latin1');
  check(/^ *[0-7]+[\0 ]*$/.test(value));

  return Number.parseInt(value, 8);
}

function safeText(value: string) {
  check(value && Buffer.byteLength(value) <= 4096 && !/[\\\p{Cc}]/u.test(value));
}

export function memberPath(value: string, directory = false) {
  safeText(value);
  check(!value.startsWith('/') && !value.includes('//'));

  if (value.startsWith('./')) {
    value = value.slice(2);
  }

  if (directory && value.endsWith('/')) {
    value = value.slice(0, -1);
  }

  if (directory && (value === '.' || !value)) {
    return '';
  }

  check(!/^[a-z]:/i.test(value));
  const parts = value.split('/');
  check(
    parts.length <= 64 &&
      parts.every((part) => part && part !== '..' && part !== '.' && Buffer.byteLength(part) <= 255),
  );

  return value;
}

// Only local overrides are supported. Sparse files and global headers can change
// the interpretation of later records; never silently discard those extensions.
function pax(bytes: Buffer, budget: TarBudget) {
  const fields = new Map<string, string>();
  for (let at = 0; at < bytes.length; ) {
    const space = bytes.indexOf(32, at);
    check(--budget.attributes >= 0 && space > at && space - at <= 6);
    const length = bytes.toString('latin1', at, space);
    check(/^[1-9]\d*$/.test(length));
    const end = at + Number(length);
    check(end > space + 2 && end <= bytes.length && bytes[end - 1] === 10);
    const record = bytes.subarray(space + 1, end - 1);
    const eq = record.indexOf(61);
    check(eq > 0);
    const key = record.toString('latin1', 0, eq);
    check(!fields.has(key));

    if (/^SCHILY\.xattr\.security\.(?:capability|selinux)$/.test(key)) {
      fields.set(key, ''); // Binary metadata, never applied on the host.
    } else {
      check(/^(path|linkpath|size|mtime|atime|ctime|uid|gid|uname|gname)$/.test(key));
      const value = decoder.decode(record.subarray(eq + 1));
      check(!value.includes('\0'));
      fields.set(key, value);
    }

    at = end;
  }

  return fields;
}

// Consume the entire stream (including padding) but retain only the requested
// prefix of each payload. The outer pass needs offsets, never the layer bodies.
export async function scanTar(
  source: AsyncIterable<Buffer>,
  budget: TarBudget,
  capture: (member: Member) => number,
  visit: (member: Member, data: Buffer) => void,
) {
  const input = source[Symbol.asyncIterator]();
  let chunk: Buffer = Buffer.alloc(0);
  let offset = 0;
  async function take(size: number, keep = size) {
    let remaining = size;
    const data = Buffer.allocUnsafe(keep);
    while (remaining > 0) {
      if (!chunk.length) {
        const next = await input.next();
        check(!next.done);
        chunk = next.value;
      }

      const n = Math.min(remaining, chunk.length);

      if (size - remaining < keep) {
        chunk.copy(data, size - remaining, 0, n);
      }

      chunk = chunk.subarray(n);
      offset += n;
      remaining -= n;
    }

    return data;
  }

  let attributes: Map<string, string> | undefined;
  let longPath: string | undefined;
  let longLink: string | undefined;
  for (;;) {
    const header = await take(512);

    if (zero(header)) {
      check(!attributes && !longPath && !longLink && zero(await take(512)));
      // No second tar, hidden suffix or partial record after end-of-archive.
      let trailing = 0;
      for (;;) {
        trailing += chunk.length;
        check(trailing <= 1024 * 1024 && zero(chunk));
        const next = await input.next();

        if (next.done) {
          break;
        }

        chunk = next.value;
      }
      check(trailing % 512 === 0);

      return;
    }

    check(--budget.headers >= 0);
    const checksum = octal(header.subarray(148, 156));
    header.fill(32, 148, 156);
    check(checksum === header.reduce((sum, byte) => sum + byte, 0));
    const magic = header.toString('latin1', 257, 265);
    const gnu = magic === 'ustar  \0';
    check(gnu || magic === 'ustar\0' + '00');
    const size = octal(header.subarray(124, 136));
    const mode = octal(header.subarray(100, 108));
    const flag = String.fromCharCode(header[156] || 48);
    check(size <= 256 * 1024 ** 2 && mode <= 0o7777);

    if (flag === 'x' || flag === 'L' || flag === 'K') {
      const marker = field(header.subarray(0, 100));
      safeText(marker);
      check(!marker.startsWith('/') && !marker.split('/').includes('..'));
      check(size > 0 && size <= 64 * 1024);
      const data = await take(size);

      if (flag === 'x') {
        check(!attributes && !longPath && !longLink);
        attributes = pax(data, budget);
      } else {
        check(!attributes && !(flag === 'L' ? longPath : longLink));
        const value = field(data);
        safeText(value);

        if (flag === 'L') {
          longPath = value;
        } else {
          longLink = value;
        }
      }
    } else {
      check(['0', '1', '2', '5'].includes(flag) && (flag === '0' || size === 0));
      check(!attributes?.has('size') || attributes.get('size') === String(size));
      const prefix = gnu ? '' : field(header.subarray(345, 500));
      const name = (prefix ? `${prefix}/` : '') + field(header.subarray(0, 100));
      const path = memberPath(attributes?.get('path') ?? longPath ?? name, flag === '5');
      const link = attributes?.get('linkpath') ?? longLink ?? field(header.subarray(157, 257));

      if (flag === '1' || flag === '2') {
        safeText(link);
      } else {
        check(!link);
      }

      budget.names -= Buffer.byteLength(path) + Buffer.byteLength(link);
      check(budget.names >= 0);
      const member: Member = {
        path,
        mode,
        size,
        offset,
        type: flag === '0' ? 'file' : flag === '5' ? 'directory' : flag === '1' ? 'hardlink' : 'link',
        // Absolute and relative symlink targets are opaque. Only hard links
        // reference another member, and only inside the in-memory image.
        target: flag === '1' ? memberPath(link) : '',
      };
      visit(member, await take(size, Math.min(size, capture(member))));
      attributes = longPath = longLink = undefined;
    }

    check(zero(await take((512 - (size % 512)) % 512)));
  }
}
