import * as fs from 'node:fs';
import { isAbsolute, join, resolve } from 'node:path';
import { TextDecoder } from 'node:util';
import {
  CURRENT_DB_POLICY,
  operatorUsableUntil,
  validateDbPolicyReceipt,
} from '../server/api/src/worker/cve-db-policy.mjs';
import { verifierArguments, verifiedOutput } from './refresh-local-cve.mjs';
import { childEnvironment, runChild } from './setup-local-cve.mjs';

const MAX_DESCRIPTOR_BYTES = 4096;
const MAX_OUTPUT_BYTES = 65_536; // Same bound as runChild, including for an injected runner.
const MAX_TIMEOUT = 120_000;
const ROLLOUT_RESERVE = 120_000;
const SHA256 = /^[a-f0-9]{64}(?![\s\S])/;
const MANIFEST = /^sha256:[a-f0-9]{64}(?![\s\S])/;
const UNVERIFIED = 'PREFENCE_CVE_UNVERIFIED';
const RECEIPT_INVALID = 'PREFENCE_CVE_RECEIPT_INVALID';
const BINDING_CHANGED = 'PREFENCE_CVE_BINDING_CHANGED';

const validPath = (path) =>
  typeof path === 'string' && isAbsolute(path) && resolve(path) === path && !path.includes('\0');
const isDigest = (pattern, value) => typeof value === 'string' && pattern.test(value);
const stamp = (s) => [s.dev, s.ino, s.mode, s.uid, s.nlink, s.size, s.mtimeNs, s.ctimeNs];
const sameStamp = (a, b) => a.every((value, i) => value === b[i]);
const failure = (code) => Object.assign(new Error(code), { code });
const stat = (path) => fs.lstatSync(path, { bigint: true });

function requireValid(condition) {
  if (!condition) {
    throw new Error('Pinned CVE preflight rejected');
  }
}

function descriptorIdentity(release) {
  const path = join(release, 'descriptor.json');
  requireValid(fs.realpathSync(release) === release);
  const directory = stat(release);
  requireValid(directory.isDirectory());
  const before = stat(path);
  requireValid(
    before.isFile() &&
      before.nlink === 1n &&
      before.uid === BigInt(process.getuid()) &&
      (before.mode & 0o7777n) === 0o444n &&
      before.size > 0n &&
      before.size <= BigInt(MAX_DESCRIPTOR_BYTES),
  );
  const fileStamp = stamp(before),
    dirStamp = stamp(directory);
  const fd = fs.openSync(path, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
  try {
    requireValid(sameStamp(fileStamp, stamp(fs.fstatSync(fd, { bigint: true }))));
    const buffer = Buffer.alloc(MAX_DESCRIPTOR_BYTES + 1);
    let total = 0;
    while (total < buffer.length) {
      const count = fs.readSync(fd, buffer, total, buffer.length - total, null);

      if (count === 0) {
        break;
      }

      total += count;
    }
    requireValid(
      BigInt(total) === before.size &&
        sameStamp(fileStamp, stamp(fs.fstatSync(fd, { bigint: true }))) &&
        fs.realpathSync(release) === release &&
        sameStamp(dirStamp, stamp(stat(release))) &&
        sameStamp(fileStamp, stamp(stat(path))),
    );

    return { fileStamp, dirStamp, bytes: buffer.subarray(0, total) };
  } finally {
    fs.closeSync(fd);
  }
}

// Keep the verified public files and executable entrypoints bound without rereading
// the large bundle/database. The child verifier, not stat metadata, authenticates bytes.
export function capturePinnedCveInputs(root, cve) {
  const { releaseHostDir: dir, publicKeyPath } = cve;
  try {
    const inputs = [
      [dir, 'directory'],
      [join(dir, 'db'), 'directory'],
      ...['descriptor.json', 'descriptor.sig', 'bundle.bin', 'db/metadata.json', 'db/trivy.db'].map(
        (name) => [join(dir, name), 'file'],
      ),
      [publicKeyPath, 'file'],
      ...['deploy-pinned-cve.mjs', 'verify-local-cve.mjs'].map((name) => [
        join(root, 'scripts', name),
        'file',
      ]),
      [process.execPath, 'executable'],
      [join(root, 'server/api/node_modules/tsx/dist/loader.mjs'), 'executable'],
    ];
    const stamps = inputs.map(([path, kind]) => {
      const target = fs.realpathSync(path),
        link = stat(path),
        file = stat(target);
      requireValid(kind === 'executable' || target === path);
      requireValid(kind === 'directory' ? file.isDirectory() : file.isFile());

      return { path, target, link: stamp(link), file: stamp(file) };
    });

    return () => {
      try {
        for (const { path, target, link, file } of stamps) {
          requireValid(
            fs.realpathSync(path) === target &&
              sameStamp(link, stamp(stat(path))) &&
              sameStamp(file, stamp(stat(target))),
          );
        }
      } catch {
        throw failure(BINDING_CHANGED);
      }
    };
  } catch {
    throw failure(UNVERIFIED);
  }
}

// Readiness preflight only. The local verifier owns trust, the signed envelope and policy.
export async function verifyPinnedDeploymentCve(root, profile, options = {}) {
  let code = UNVERIFIED;
  try {
    const cve = profile.cve;

    if (cve === null) {
      return;
    }

    const { timeout = MAX_TIMEOUT, minimumUsableMs = 0, run = runChild } = options;
    const { releaseHostDir, publicKeyPath, publicKeySha256, manifestDigest, artifactSha256 } = cve;
    requireValid(
      [root, releaseHostDir, publicKeyPath].every(validPath) &&
        isDigest(SHA256, publicKeySha256) &&
        isDigest(MANIFEST, manifestDigest) &&
        isDigest(SHA256, artifactSha256) &&
        Number.isSafeInteger(timeout) &&
        timeout > 0 &&
        Number.isSafeInteger(minimumUsableMs) &&
        minimumUsableMs >= 0 &&
        typeof run === 'function',
    );

    const before = descriptorIdentity(releaseHostDir);
    // The local read supplies only an extra DB cross-check, never the trusted pins or dates.
    const descriptor = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(before.bytes));
    const dbSha256 = descriptor?.dbSha256;
    requireValid(isDigest(SHA256, dbSha256));
    const pins = { manifestDigest, artifactSha256, dbSha256 };
    const args = verifierArguments(
      root,
      releaseHostDir,
      { publicPath: publicKeyPath, publicKeySha256 },
      pins,
    );
    let output,
      childRejected = false;
    try {
      output = await run(process.execPath, args, {
        cwd: root,
        env: childEnvironment(),
        timeout: Math.min(timeout, MAX_TIMEOUT),
      });
    } catch {
      childRejected = true;
    }

    code = BINDING_CHANGED;
    const after = descriptorIdentity(releaseHostDir);
    requireValid(
      profile.cve === cve &&
        sameStamp(before.dirStamp, after.dirStamp) &&
        sameStamp(before.fileStamp, after.fileStamp) &&
        before.bytes.equals(after.bytes),
    );
    code = UNVERIFIED;
    requireValid(!childRejected);

    code = RECEIPT_INVALID;
    requireValid(typeof output === 'string' && Buffer.byteLength(output, 'utf8') <= MAX_OUTPUT_BYTES);
    const receipt = verifiedOutput(output, pins);
    validateDbPolicyReceipt(receipt.db, receipt.dbPolicy, receipt.dbPolicy?.evaluatedAt, CURRENT_DB_POLICY);
    requireValid(receipt.usableUntil === operatorUsableUntil(receipt.db));
    const usableUntil = Date.parse(receipt.usableUntil);
    requireValid(Number.isFinite(usableUntil));

    code = UNVERIFIED;
    requireValid(usableUntil - Date.now() >= Math.max(ROLLOUT_RESERVE, minimumUsableMs));
  } catch {
    // Never propagate filesystem/child/parser errors (even ones with familiar codes).
    throw failure(code);
  }
}
