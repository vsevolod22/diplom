#!/usr/bin/env node
// Offline planning only. No operational imports, discovery, payload reads or deletion capability.
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ADAPTER_HISTORY_LIMIT, IMAGE_REFERENCE_LIMIT } from './deploy-reference-custody.mjs';

export const LIMITS = Object.freeze({
  manifestBytes: 512 * 1024,
  items: 1024,
  references: 4096,
  pathBytes: 512,
  pathDepth: 16,
  staleScratchDays: 7,
  referenceMaxAgeHours: 24,
});
const DAY = 86400000;
const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const SHA = /^[a-f0-9]{64}$/;
const KINDS = [
  'cve-release',
  'cve-candidate',
  'deployment-snapshot',
  'recovery-evidence',
  'user-store',
  'scratch-leaf',
  'other',
];
const REASONS = ['active', 'current', 'history-sealed', 'recovery', 'user-store'];
const CENSUS = ['not-collected', 'not-authorized', 'volume-filter-only', 'operator-supplied-unverified'];
const HISTORY = [
  'deploy-adapter-v1',
  'llm-deployments',
  'llm-deployments-archive',
  'llm-deployment-archive-operations',
];
const RECOVERY = [
  'exact-recovery-compensations',
  'cve-backups',
  'cve-backups-archive',
  'cve-forward-b712',
  'cve-forward-b712-stop-ack',
  'redeployments',
  'reconciliations',
];
const PRIVATE_ROOTS = ['.local-auth', '.local-stand'];
class Refusal extends Error {}
const need = (condition, code) => {
  if (!condition) {
    throw new Refusal(code);
  }
};
const plain = (value) =>
  value !== null && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype;
const exact = (value, names) =>
  plain(value) && JSON.stringify(Object.keys(value).sort()) === JSON.stringify([...names].sort());
const within = (parent, child) => parent === child || child.startsWith(parent + '/');
export const pathsOverlap = (a, b) => within(a, b) || within(b, a);
function safePath(value) {
  need(
    typeof value === 'string' &&
      value.length > 0 &&
      Buffer.byteLength(value) <= LIMITS.pathBytes &&
      !isAbsolute(value),
    'UNSAFE_RELATIVE_PATH',
  );
  const parts = value.split('/');
  need(
    parts.length <= LIMITS.pathDepth &&
      parts.every((part) => /^[a-zA-Z0-9_.-]+$/.test(part) && !['.', '..'].includes(part)),
    'UNSAFE_RELATIVE_PATH',
  );

  return value;
}

function timestamp(value) {
  return (
    typeof value === 'string' && Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value
  );
}

function canonical(value) {
  if (Array.isArray(value)) {
    return value.map(canonical);
  }

  if (plain(value)) {
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((key) => [key, canonical(value[key])]),
    );
  }

  return value;
}

export function inventoryDigest(inventory) {
  return createHash('sha256')
    .update(JSON.stringify(canonical(inventory)))
    .digest('hex');
}
function validateInventory(value, now) {
  need(
    exact(value, ['version', 'capturedAt', 'scope', 'items']) &&
      value.version === 1 &&
      value.scope === 'sanitized-explicit-inventory' &&
      timestamp(value.capturedAt) &&
      Date.parse(value.capturedAt) <= now &&
      Array.isArray(value.items) &&
      value.items.length <= LIMITS.items,
    'INVENTORY_SCHEMA',
  );
  const ids = new Set(),
    paths = new Set();
  for (const item of value.items) {
    need(
      exact(item, ['id', 'path', 'kind', 'bytes', 'modifiedAt']) &&
        typeof item.id === 'string' &&
        /^[a-zA-Z0-9_-]{1,80}$/.test(item.id) &&
        KINDS.includes(item.kind) &&
        (item.bytes === null || (Number.isSafeInteger(item.bytes) && item.bytes >= 0)) &&
        (item.modifiedAt === null || (timestamp(item.modifiedAt) && Date.parse(item.modifiedAt) <= now)),
      'ITEM_SCHEMA',
    );
    safePath(item.path);
    need(!ids.has(item.id) && !paths.has(item.path), 'DUPLICATE_ITEM');
    ids.add(item.id);
    paths.add(item.path);
  }
}

function validateReferences(value, digest, now) {
  if (value === null) {
    return;
  }

  need(
    exact(value, [
      'version',
      'capturedAt',
      'inventorySha256',
      'coverage',
      'foreignBindCensus',
      'references',
    ]) &&
      value.version === 1 &&
      timestamp(value.capturedAt) &&
      Date.parse(value.capturedAt) <= now &&
      SHA.test(value.inventorySha256) &&
      value.inventorySha256 === digest &&
      ['partial', 'complete-declared'].includes(value.coverage) &&
      CENSUS.includes(value.foreignBindCensus) &&
      Array.isArray(value.references) &&
      value.references.length <= LIMITS.references,
    'REFERENCE_MANIFEST_SCHEMA_OR_BINDING',
  );
  const seen = new Set();
  for (const row of value.references) {
    need(exact(row, ['path', 'reason']) && REASONS.includes(row.reason), 'REFERENCE_SCHEMA');
    safePath(row.path);
    const key = row.reason + ':' + row.path;
    need(!seen.has(key), 'DUPLICATE_REFERENCE');
    seen.add(key);
  }
}

const stamp = (s) =>
  ['dev', 'ino', 'uid', 'gid', 'mode', 'nlink', 'size', 'mtimeNs', 'ctimeNs'].map((key) => String(s[key]));
const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b);
function safeNode(path, directory) {
  const node = fs.lstatSync(path, { bigint: true });
  need(!node.isSymbolicLink(), 'SYMLINK');
  need(directory ? node.isDirectory() : node.isFile(), 'UNSAFE_NODE_TYPE');
  need(node.uid === BigInt(process.getuid()) && (node.mode & 0o022n) === 0n, 'UNSAFE_OWNER_OR_MODE');
  need(directory || node.nlink === 1n, 'HARDLINK');

  return node;
}

// lstat every component; NOFOLLOW on a final file alone would not protect symlinked parents.
function checkedRoot(root) {
  need(typeof root === 'string' && isAbsolute(root) && resolve(root) === root && root !== sep, 'ROOT');
  const parts = root.split(sep).filter(Boolean);
  let path = sep;
  for (const part of parts) {
    path = join(path, part);
    const s = fs.lstatSync(path, { bigint: true });
    need(!s.isSymbolicLink() && s.isDirectory(), 'ROOT_SYMLINK_OR_TYPE');
  }

  return safeNode(root, true);
}

function metadata(root, leaf) {
  const seals = [];
  let path = root;
  const parts = leaf.split('/');
  for (let index = 0; index < parts.length; index++) {
    path = join(path, parts[index]);
    const s = fs.lstatSync(path, { bigint: true });
    need(!s.isSymbolicLink(), 'SYMLINK');
    const directory = index < parts.length - 1 || s.isDirectory();
    const checked = safeNode(path, directory);
    seals.push({ path, stamp: stamp(checked) });
  }
  const last = fs.lstatSync(path, { bigint: true });
  need(last.size <= BigInt(Number.MAX_SAFE_INTEGER), 'SIZE_BOUND');
  for (const proof of seals) {
    need(equal(stamp(fs.lstatSync(proof.path, { bigint: true })), proof.stamp), 'METADATA_CHANGED');
  }

  return {
    type: last.isDirectory() ? 'directory' : 'file',
    bytes: Number(last.size),
    modifiedAt: new Date(Number(last.mtimeMs)).toISOString(),
  };
}

function builtInProtection(item) {
  const path = item.path,
    parts = path.split('/'),
    base = parts.at(-1);

  if (path === '.local-public-images' || PRIVATE_ROOTS.includes(path)) {
    return 'state-root';
  }

  if (parts[0] === '.local-public-images' && HISTORY.includes(parts[1])) {
    return 'history-sealed';
  }

  if (
    parts[0] === '.local-public-images' &&
    (RECOVERY.includes(parts[1]) ||
      parts
        .slice(1)
        .some((part) =>
          /backup|recovery|compensation|baseline|snapshot|journal|evidence|fenced|provision|refresh/i.test(
            part,
          ),
        ))
  ) {
    return 'recovery';
  }

  if (
    parts[0] === '.local-public-images' &&
    (/lock|pending|hold/i.test(base) ||
      parts.some((part) => part.endsWith('.lock')) ||
      [
        'profile.json',
        'compose.cve.json',
        'compose.images.json',
        'compose.llm.json',
        'image-retirements-v1',
      ].includes(parts[1]))
  ) {
    return 'current-or-custody';
  }

  // CVE storage is classified separately below, never mistaken for disposable auth data.
  if (parts[0] === '.local-auth' && ['trivy-db-releases', 'trivy-db-candidates'].includes(parts[1])) {
    return null;
  }

  if (
    PRIVATE_ROOTS.includes(parts[0]) ||
    /(?:^|[-_.])(?:auth|jwt|signer|secret|credential|quota|history)(?:$|[-_.])/i.test(base) ||
    /\.(?:sqlite|db)(?:-(?:wal|shm|journal))?$|\.env$|^\.env(?:\.|$)/i.test(base)
  ) {
    return 'user-store-or-secret';
  }

  if (item.kind === 'user-store') {
    return 'user-store';
  }

  if (item.kind === 'deployment-snapshot') {
    return 'history-sealed';
  }

  if (item.kind === 'recovery-evidence') {
    return 'recovery';
  }

  return null;
}

const cvePath = (path) => /^\.local-auth\/trivy-db-(?:releases|candidates)(?:\/|$)/.test(path);
const scratchPath = (path) =>
  path.startsWith('.local-public-images/download-staging/') && /\.(?:partial|part|tmp|download)$/.test(path);

export function auditRetention({ root, inventory, references = null, now = Date.now() }) {
  try {
    need(Number.isSafeInteger(now) && now > 0, 'CLOCK');
    validateInventory(inventory, now);
    const digest = inventoryDigest(inventory);
    validateReferences(references, digest, now);
    const rootStamp = stamp(checkedRoot(root));
    const refsFresh =
      references !== null && now - Date.parse(references.capturedAt) <= LIMITS.referenceMaxAgeHours * 3600000;
    const inventoryFresh = now - Date.parse(inventory.capturedAt) <= LIMITS.referenceMaxAgeHours * 3600000;
    const rows = inventory.items.map((item) => {
      const row = {
        id: item.id,
        path: item.path,
        kind: item.kind,
        declaredBytes: item.bytes,
        observed: null,
        disposition: 'HOLD',
        reasons: [],
        deletionAuthorized: false,
      };
      const protection = builtInProtection(item);
      const refs = references?.references.filter((ref) => pathsOverlap(ref.path, item.path)) ?? [];

      if (protection || refs.length) {
        row.disposition = 'KEEP';
        row.reasons = [...new Set([...(protection ? [protection] : []), ...refs.map((ref) => ref.reason)])];

        // Protect user stores/sealed material without opening or recursively enumerating them.
        return row;
      }

      if (inventory.items.some((other) => other !== item && pathsOverlap(item.path, other.path))) {
        row.reasons.push('OVERLAPPING_INVENTORY_PATHS');
      }

      try {
        row.observed = metadata(root, item.path);
      } catch (error) {
        row.reasons.push(
          error instanceof Refusal
            ? error.message
            : error?.code === 'ENOENT'
              ? 'MISSING_PATH'
              : 'METADATA_UNAVAILABLE',
        );
      }

      if (!references) {
        row.reasons.push('REFERENCE_MANIFEST_MISSING');
      } else {
        if (references.coverage !== 'complete-declared') {
          row.reasons.push('REFERENCE_COVERAGE_INCOMPLETE');
        }

        if (!refsFresh) {
          row.reasons.push('REFERENCE_MANIFEST_STALE');
        }
      }

      if (!inventoryFresh) {
        row.reasons.push('INVENTORY_STALE');
      }

      if (
        row.observed &&
        row.observed.type === 'file' &&
        (item.bytes === null ||
          item.modifiedAt === null ||
          row.observed.bytes !== item.bytes ||
          row.observed.modifiedAt !== item.modifiedAt)
      ) {
        row.reasons.push('DECLARED_METADATA_MISMATCH_OR_MISSING');
      }

      if (cvePath(item.path) || ['cve-release', 'cve-candidate'].includes(item.kind)) {
        row.reasons.push('FOREIGN_DOCKER_BIND_CENSUS_NOT_VALIDATED');

        if (references?.foreignBindCensus === 'volume-filter-only') {
          row.reasons.push('VOLUME_FILTER_IS_NOT_BIND_PROOF');
        }

        row.reasons.push('CVE_RELEASE_OR_CANDIDATE_REQUIRES_SEPARATE_OPERATOR_REVIEW');
      } else if (item.kind !== 'scratch-leaf' || !scratchPath(item.path)) {
        row.reasons.push('UNCLASSIFIED_OR_NOT_SCRATCH_LEAF');
      }

      if (row.observed?.type !== 'file') {
        row.reasons.push('EXACT_REGULAR_LEAF_REQUIRED');
      }

      if (item.modifiedAt === null || now - Date.parse(item.modifiedAt) < LIMITS.staleScratchDays * DAY) {
        row.reasons.push('SCRATCH_AGE_BELOW_RECOMMENDATION_OR_UNKNOWN');
      }

      if (!row.reasons.length) {
        row.disposition = 'REVIEW_CANDIDATE';
        row.reasons.push('STALE_UNREFERENCED_EXACT_SCRATCH_LEAF_DECLARED_ONLY');
      }

      return row;
    });
    need(equal(rootStamp, stamp(checkedRoot(root))), 'ROOT_CHANGED');
    const candidateBytes = rows
      .filter((row) => row.disposition === 'REVIEW_CANDIDATE')
      .reduce((sum, row) => sum + row.observed.bytes, 0);
    need(Number.isSafeInteger(candidateBytes), 'TOTAL_SIZE_BOUND');

    return {
      version: 1,
      outcome: 'audit-only',
      mode: 'dry-run',
      capturedAt: new Date(now).toISOString(),
      inventorySha256: digest,
      deletionAuthorized: false,
      liveAuthority: false,
      dockerInspected: false,
      payloadsOpened: false,
      discoveryPerformed: false,
      historySealsValidated: false,
      referenceAuthority: 'supplied-manifest-only-not-live-or-cryptographic-census-proof',
      rows,
      totals: {
        entries: rows.length,
        keep: rows.filter((row) => row.disposition === 'KEEP').length,
        hold: rows.filter((row) => row.disposition === 'HOLD').length,
        reviewCandidates: rows.filter((row) => row.disposition === 'REVIEW_CANDIDATE').length,
        candidateLogicalBytes: candidateBytes,
        bytesMeaning: 'explicit-regular-leaf-logical-bytes-not-reclaimable-space-or-directory-totals',
      },
      recommendations: {
        scratchMinimumAgeDays: LIMITS.staleScratchDays,
        cveAdditionalCompleteSpare: 1,
        cveSpareIsNotRollbackProof: true,
        sealedHistory: 'retain-all-until-separately-reviewed-contract-compatible-retirement',
        failedRecoveryEvidence: 'retain-originals-including-partials-journals-and-custody',
        adapterHistoryHardLimit: ADAPTER_HISTORY_LIMIT,
        imageReferenceHardLimit: IMAGE_REFERENCE_LIMIT,
        capacityAction: 'alert-and-plan-before-capacity; never-age-delete-sealed-history',
        noAutomaticDeletion: true,
      },
    };
  } catch (error) {
    return {
      version: 1,
      outcome: 'refused',
      mode: 'dry-run',
      deletionAuthorized: false,
      reason: error instanceof Refusal ? error.message : 'UNREADABLE_OR_UNCLASSIFIED',
    };
  }
}

function readManifest(root, suppliedPath, expectedName) {
  const path = resolve(root, suppliedPath),
    leaf = relative(root, path).split(sep).join('/');
  safePath(leaf);
  need(
    leaf.split('/').at(-1) === expectedName &&
      !leaf
        .split('/')
        .some(
          (part) =>
            part.startsWith('.local') || /(?:^|[._-])(?:env|secret|credential)(?:$|[._-])/i.test(part),
        ),
    'MANIFEST_PATH',
  );
  const observed = metadata(root, leaf);
  need(observed.type === 'file', 'MANIFEST_TYPE');
  const before = safeNode(path, false);
  need(before.size > 0n && before.size <= BigInt(LIMITS.manifestBytes), 'MANIFEST_BYTES_BOUND');
  const fd = fs.openSync(path, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
  try {
    need(equal(stamp(before), stamp(fs.fstatSync(fd, { bigint: true }))), 'MANIFEST_CHANGED');
    const bytes = Buffer.alloc(Number(before.size) + 1);
    let offset = 0,
      length;
    while (offset < bytes.length && (length = fs.readSync(fd, bytes, offset, bytes.length - offset, null))) {
      offset += length;
    }
    need(
      offset === Number(before.size) &&
        equal(stamp(before), stamp(fs.fstatSync(fd, { bigint: true }))) &&
        equal(stamp(before), stamp(fs.lstatSync(path, { bigint: true }))),
      'MANIFEST_CHANGED',
    );

    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, offset)));
  } finally {
    fs.closeSync(fd);
  }
}

export function retentionAuditCli(argv, { defaultRoot = ROOT } = {}) {
  const usage =
    'node scripts/release-retention-audit.mjs [--dry-run] --inventory release-retention-inventory.json [--references release-retention-references.json] [--root DIR]';

  if (!argv.length || (argv.length === 1 && argv[0] === '--help')) {
    return {
      version: 1,
      outcome: 'inventory-required',
      mode: 'dry-run',
      deletionAuthorized: false,
      usage,
      note: 'Explicit sanitized manifests only; no automatic discovery, Docker, payload reads, apply or deletion. See the focused test fixtures for schemas.',
    };
  }

  try {
    const options = {};
    let dryRun = false;
    for (let index = 0; index < argv.length; index++) {
      const key = argv[index];

      if (key === '--dry-run') {
        need(!dryRun, 'ARGUMENTS');
        dryRun = true;
        continue;
      }

      need(
        ['--inventory', '--references', '--root'].includes(key) &&
          !Object.hasOwn(options, key) &&
          typeof argv[index + 1] === 'string' &&
          !argv[index + 1].startsWith('--'),
        'ARGUMENTS',
      );
      options[key] = argv[++index];
    }
    need(options['--inventory'], 'ARGUMENTS');
    const root = resolve(options['--root'] ?? defaultRoot);
    checkedRoot(root);
    const inventory = readManifest(root, options['--inventory'], 'release-retention-inventory.json');
    const references = options['--references']
      ? readManifest(root, options['--references'], 'release-retention-references.json')
      : null;

    return auditRetention({ root, inventory, references });
  } catch (error) {
    return {
      version: 1,
      outcome: 'refused',
      mode: 'dry-run',
      deletionAuthorized: false,
      reason: error instanceof Refusal ? error.message : 'UNREADABLE_OR_UNCLASSIFIED',
      usage,
    };
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const result = retentionAuditCli(process.argv.slice(2));
  console.log(JSON.stringify(result, null, 2));

  if (result.outcome === 'refused') {
    process.exitCode = 2;
  }
}
