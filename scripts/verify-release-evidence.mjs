import { createHash, timingSafeEqual } from 'node:crypto';
import { closeSync, constants, fstatSync, lstatSync, openSync, readSync } from 'node:fs';
import process from 'node:process';
import { TextDecoder } from 'node:util';

const MAX_BYTES = 16 * 1024;

function readEvidence(path) {
  try {
    if (!lstatSync(path).isFile()) {
      return { error: 'not-regular-file' };
    }

    const fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    try {
      const stat = fstatSync(fd);

      if (!stat.isFile()) {
        return { error: 'not-regular-file' };
      }

      if (stat.size > MAX_BYTES) {
        return { error: 'file-too-large' };
      }

      // The extra byte detects growth beyond the limit after fstat.
      const buffer = Buffer.alloc(MAX_BYTES + 1);
      let length = 0;
      while (length < buffer.length) {
        const count = readSync(fd, buffer, length, buffer.length - length, null);

        if (count === 0) {
          return { bytes: buffer.subarray(0, length) };
        }

        length += count;
      }

      return { error: 'file-too-large' };
    } finally {
      closeSync(fd);
    }
  } catch {
    return { error: 'file-unavailable' };
  }
}

function fail(error, code) {
  process.exitCode = code;

  return { status: 'error', error };
}

async function verify(args) {
  const [path, flag, reference] = args;

  const hasPath = path && !path.startsWith('-');
  const hasReference =
    args.length === 3 && flag === '--sha256' && reference.length === 64 && /^[0-9a-f]{64}$/.test(reference);

  if (!hasPath || (args.length !== 1 && !hasReference)) {
    return fail('invalid-arguments', 2);
  }

  const { bytes, error } = readEvidence(path);

  if (error) {
    return fail(error, 2);
  }

  let raw;
  try {
    // Preserve a leading BOM so JSON.parse rejects it instead of silently stripping it.
    raw = JSON.parse(new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes));
  } catch {
    return fail('invalid-json', 1);
  }

  const { parseReleaseEvidence, serializeReleaseEvidence } =
    await import('../src/features/scans/comparison/model/releaseEvidenceFormat.ts');
  let evidence;
  try {
    evidence = parseReleaseEvidence(raw);
  } catch {
    return fail('invalid-evidence', 1);
  }

  const canonical = Buffer.from(serializeReleaseEvidence(evidence), 'utf8');

  if (!bytes.equals(canonical)) {
    return fail('non-canonical', 1);
  }

  const digest = createHash('sha256').update(bytes).digest();

  if (reference !== undefined && !timingSafeEqual(digest, Buffer.from(reference, 'hex'))) {
    return fail('sha256-mismatch', 1);
  }

  return {
    status: 'canonical',
    sha256: digest.toString('hex'),
    reference: reference === undefined ? 'reference not supplied' : 'matched',
  };
}

const result = await verify(process.argv.slice(2)).catch(() => fail('internal-error', 3));
process.stdout.write(`${JSON.stringify(result)}\n`);
