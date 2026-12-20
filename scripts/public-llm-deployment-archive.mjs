#!/usr/bin/env node
// Standalone filesystem-only operator workflow. Never imported by historical recovery.
import * as fs from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual as equal } from 'node:util';
import {
  PROJECT,
  STATE,
  acquireLock,
  assertReconciliationHistory,
  checkIgnores,
  validateExportManifest,
} from './public-image-stand.mjs';
import { directory, readBounded, writeExclusive, syncDirectory } from './setup-local-cve.mjs';
import {
  DEPLOYMENT_ARCHIVE,
  DEPLOYMENT_ARCHIVE_OPERATIONS,
  DEPLOYMENT_ARCHIVE_BATCH,
  DEPLOYMENT_ARCHIVE_LIMIT,
  captureDeploymentCatalog,
  ordinaryDeployment,
  completedDeployment,
  deploymentName,
  archiveDirectory,
  archiveFile,
  archiveExists as exists,
  archiveHash as hash,
  archiveSafe as safe,
} from './public-llm-deployment-catalog.mjs';
const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const phases = ['fenced', 'before-api', 'after-api'];
const stamp = (s) => ({
  dev: s.dev,
  ino: s.ino,
  uid: s.uid,
  mode: s.mode,
  size: s.size,
  mtime: s.mtimeMs,
  ctime: s.ctimeMs,
});
const sorted = (values) => [...values].sort();
function selection(names) {
  safe(
    Array.isArray(names) &&
      names.length > 0 &&
      names.length <= DEPLOYMENT_ARCHIVE_BATCH &&
      names.every(deploymentName) &&
      new Set(names).size === names.length,
  );

  return sorted(names);
}

function admission(root, lock) {
  safe(resolve(root) === root && fs.realpathSync(root) === root);
  checkIgnores(root);
  const state = join(root, STATE);
  directory(state, 0o700);
  const blocked = fs
    .readdirSync(state)
    .filter(
      (n) =>
        n.endsWith('.lock') ||
        n.startsWith('.llm-pending-') ||
        ['.cve-refresh-work', '.profile.pending', '.compose.cve.pending', '.compose.images.pending'].includes(
          n,
        ),
    );
  safe(equal(sorted(blocked), lock ? ['.operation.lock'] : []));

  if (lock) {
    safe(lock.path === join(state, '.operation.lock'));
    lock.verify();
  }

  assertReconciliationHistory(root);
}

// Bind review to production script bytes, including this workflow and imported
// readers, but not concurrent tests. No source text is included in the plan.
function sourceProof(root, selected) {
  const path = join(root, 'scripts'),
    parent = fs.lstatSync(path);
  safe(
    parent.isDirectory() &&
      !parent.isSymbolicLink() &&
      parent.uid === process.getuid() &&
      !(parent.mode & 0o022),
  );
  const names = fs
    .readdirSync(path)
    .filter((n) => n.endsWith('.mjs') && !/test|fixture/.test(n))
    .sort();
  safe(
    names.length <= 128 &&
      [
        'public-llm-deployment-archive.mjs',
        'public-llm-deployment-catalog.mjs',
        'public-llm-stand.mjs',
        'public-image-stand.mjs',
        'setup-local-cve.mjs',
        'public-cve-bridge.mjs',
      ].every((n) => names.includes(n)),
  );
  const files = [],
    guards = [];
  let bytes = 0;
  for (const name of names) {
    const p = join(path, name),
      s = fs.lstatSync(p);
    safe(
      s.isFile() &&
        !s.isSymbolicLink() &&
        s.nlink === 1 &&
        s.uid === process.getuid() &&
        !(s.mode & 0o022) &&
        s.size <= 2 * 1024 ** 2,
    );
    const text = readBounded(p, 2 * 1024 ** 2, s.mode & 0o777);
    bytes += Buffer.byteLength(text);
    safe(bytes <= 32 * 1024 ** 2 && equal(stamp(s), stamp(fs.lstatSync(p))));
    const literals = text.match(/deploy-[a-f0-9]{32}/g) ?? [];
    safe(!selected.some((n) => literals.includes(n)));
    const digest = hash(text);
    files.push({ name, digest });
    guards.push(() =>
      safe(
        equal(stamp(s), stamp(fs.lstatSync(p))) &&
          hash(readBounded(p, 2 * 1024 ** 2, s.mode & 0o777)) === digest,
      ),
    );
  }

  return {
    files,
    verify() {
      const s = fs.lstatSync(path);
      safe(
        s.isDirectory() &&
          !s.isSymbolicLink() &&
          s.dev === parent.dev &&
          s.ino === parent.ino &&
          s.uid === parent.uid &&
          s.mode === parent.mode,
      );
      safe(
        equal(
          fs
            .readdirSync(path)
            .filter((n) => n.endsWith('.mjs') && !/test|fixture/.test(n))
            .sort(),
          names,
        ),
      );
      guards.forEach((g) => g());
    },
  };
}

// Exclude both matching CVE nonces and explicit linkage anywhere in bounded CVE
// evidence. Only directory metadata and llm-audit.json are read, never DB bodies.
function cveProof(root, selected) {
  const guards = [],
    records = [];
  let entries = 0;
  const walk = (path, depth) => {
    safe(depth <= 12 && ++entries <= 4096);
    const s = fs.lstatSync(path);
    safe(!s.isSymbolicLink());

    if (!s.isDirectory()) {
      return;
    }

    const d = archiveDirectory(path);
    guards.push(d);
    records.push({ path: path.slice(root.length + 1), dev: d.dev, ino: d.ino, names: d.names });
    for (const n of d.names) {
      safe(!selected.some((a) => n === a || n === 'refresh-' + a.slice(7)));

      if (n === 'llm-audit.json') {
        const f = archiveFile(join(path, n), 4096),
          v = JSON.parse(f.bytes);
        safe(v.version === 1 && deploymentName(v.name) && !selected.includes(v.name));
        guards.push(f);
        records.push({ path: f.path.slice(root.length + 1), digest: f.digest });
      }

      walk(join(path, n), depth + 1);
    }
  };
  for (const name of ['cve-backups', 'cve-backups-archive']) {
    const path = join(root, STATE, name);

    if (exists(path)) {
      walk(path, 0);
    } else {
      records.push({ path: STATE + '/' + name, absent: true });
      guards.push({
        verify() {
          safe(!exists(path));
        },
      });
    }
  }

  return {
    records,
    verify() {
      guards.forEach((g) => g.verify());
    },
  };
}

function captureTree(path, name, budget) {
  ordinaryDeployment(path, name).verify();
  // Validate all leaf names before hashing: this command is not an arbitrary
  // private-file reader, even when an unexpected file fits the byte budget.
  for (const phase of phases) {
    safe(equal(archiveDirectory(join(path, phase)).names, ['core', 'llm']));
    for (const group of ['core', 'llm']) {
      const names = archiveDirectory(join(path, phase, group)).names;
      const required = ['auth.sqlite', 'ledger.sqlite', 'private-manifest.json'];
      const sidecars =
        group === 'core'
          ? ['auth.sqlite-shm', 'auth.sqlite-wal', 'ledger.sqlite-shm', 'ledger.sqlite-wal']
          : [];
      safe(
        required.every((n) => names.includes(n)) &&
          names.every((n) => required.includes(n) || sidecars.includes(n)),
      );
    }
  }
  const files = [],
    directories = [];
  const walk = (relative, depth = 0) => {
    safe(depth <= 3 && ++budget.entries <= 2048 && performance.now() < budget.deadline);
    const p = join(path, relative),
      s = fs.lstatSync(p);
    safe(!s.isSymbolicLink() && s.uid === process.getuid());

    if (s.isDirectory()) {
      const d = archiveDirectory(p);
      directories.push({ path: relative, dev: d.dev, ino: d.ino, names: d.names });
      for (const n of d.names) {
        walk(relative ? relative + '/' + n : n, depth + 1);
      }
      d.verify();

      return;
    }

    safe(s.isFile() && s.nlink === 1 && (s.mode & 0o777) === 0o600);
    budget.bytes += s.size;
    safe(budget.bytes <= 16 * 1024 ** 3);
    const fd = fs.openSync(p, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK),
      h = createHash('sha256'),
      buffer = Buffer.alloc(65536);
    let total = 0;
    try {
      safe(equal(stamp(s), stamp(fs.fstatSync(fd))));
      for (;;) {
        safe(performance.now() < budget.deadline);
        const n = fs.readSync(fd, buffer, 0, buffer.length, null);

        if (!n) {
          break;
        }

        total += n;
        safe(total <= s.size);
        h.update(buffer.subarray(0, n));
      }
      safe(
        total === s.size &&
          equal(stamp(s), stamp(fs.fstatSync(fd))) &&
          equal(stamp(s), stamp(fs.lstatSync(p))),
      );
    } finally {
      fs.closeSync(fd);
    }
    files.push({ path: relative, ...stamp(s), digest: h.digest('hex') });
  };
  walk('');
  for (const phase of phases) {
    const phaseDir = directories.find((d) => d.path === phase);
    safe(phaseDir && equal(phaseDir.names, ['core', 'llm']));
    for (const group of ['core', 'llm']) {
      const prefix = phase + '/' + group,
        d = directories.find((x) => x.path === prefix);
      const required = ['auth.sqlite', 'ledger.sqlite', 'private-manifest.json'];
      const sidecars =
        group === 'core'
          ? ['auth.sqlite-shm', 'auth.sqlite-wal', 'ledger.sqlite-shm', 'ledger.sqlite-wal']
          : [];
      safe(
        d &&
          required.every((n) => d.names.includes(n)) &&
          d.names.every((n) => required.includes(n) || sidecars.includes(n)),
      );
      const manifest = JSON.parse(archiveFile(join(path, prefix, 'private-manifest.json'), 131072).bytes);
      validateExportManifest(manifest);
      for (const role of ['auth', 'ledger']) {
        const f = files.find((f) => f.path === prefix + '/' + role + '.sqlite'),
          r = manifest.receipt[role];
        safe(f && f.size === r.bytes && f.digest === r.sha256);
        const wal = files.find((f) => f.path === prefix + '/' + role + '.sqlite-wal');
        safe(!wal || wal.size === 0);
        const shm = files.find((f) => f.path === prefix + '/' + role + '.sqlite-shm');
        safe(!shm || shm.size <= 32768);
      }
    }
  }

  return { name, directories, files };
}

function verifyTree(path, tree) {
  for (const d of tree.directories) {
    const now = archiveDirectory(join(path, d.path));
    safe(now.dev === d.dev && now.ino === d.ino && equal(now.names, d.names));
  }
  for (const f of tree.files) {
    const s = fs.lstatSync(join(path, f.path));
    safe(
      s.isFile() &&
        !s.isSymbolicLink() &&
        s.nlink === 1 &&
        equal(stamp(s), Object.fromEntries(Object.keys(stamp(s)).map((k) => [k, f[k]]))),
    );
  }
}

async function prepare(root, names, lock) {
  const selected = selection(names);
  admission(root, lock);
  const state = join(root, STATE),
    stateId = fs.lstatSync(state);
  const locations = ['', 'llm-deployments', DEPLOYMENT_ARCHIVE, DEPLOYMENT_ARCHIVE_OPERATIONS].map((name) => {
    const path = join(state, name);

    if (!exists(path)) {
      return { name, absent: true };
    }

    directory(path, 0o700);
    const s = fs.lstatSync(path);

    return { name, dev: s.dev, ino: s.ino };
  });
  const catalog = captureDeploymentCatalog(root);
  safe(
    selected.every((n) => catalog.active.includes(n)) &&
      catalog.active.length > selected.length &&
      catalog.archived.length + selected.length <= DEPLOYMENT_ARCHIVE_LIMIT,
  );
  const source = sourceProof(root, selected),
    cve = cveProof(root, selected);
  const llm = await import('./public-llm-stand.mjs'),
    retained = llm.capturePublicLlmRetentions(root);
  const unselected = [],
    completions = [];
  for (const e of catalog.entries) {
    const f = completedDeployment(e.path);
    completions.push({ name: e.name, digest: f.digest });

    if (!selected.includes(e.name)) {
      unselected.push(archiveDirectory(e.path), f);
      for (const n of ['build-checkpoint.json', 'image-retention.json', 'image-retention-intent.json']) {
        if (exists(join(e.path, n))) {
          unselected.push(archiveFile(join(e.path, n)));
        }
      }
    }
  }
  for (const record of catalog.records) {
    const path = join(state, DEPLOYMENT_ARCHIVE_OPERATIONS, record.review);
    unselected.push(
      archiveDirectory(path),
      archiveFile(join(path, 'intent.json'), 4 * 1024 ** 2),
      archiveFile(join(path, 'complete.json'), 4096),
    );
  }
  const budget = { bytes: 0, entries: 0, deadline: performance.now() + 120000 };
  const trees = selected.map((name) => captureTree(join(root, STATE, 'llm-deployments', name), name, budget));
  const plan = {
    version: 1,
    root,
    selected,
    catalog: {
      locations,
      active: catalog.active,
      archived: catalog.archived,
      records: catalog.records,
      completions,
    },
    source: source.files,
    cve: cve.records,
    trees,
  };
  safe(Buffer.byteLength(JSON.stringify(plan)) <= 4 * 1024 ** 2 - 4096);
  const review = hash(plan),
    verify = () => {
      admission(root, lock);
      const s = fs.lstatSync(state);
      safe(s.dev === stateId.dev && s.ino === stateId.ino);
      source.verify();
      cve.verify();
      unselected.forEach((p) => p.verify());
    };
  verify();
  catalog.verify();
  retained.verify();
  trees.forEach((t) => verifyTree(join(root, STATE, 'llm-deployments', t.name), t));

  return {
    plan,
    review,
    catalog,
    verify,
    summary: {
      version: 1,
      command: 'archive-completed-deployments',
      review,
      selected,
      activeBefore: catalog.active.length,
      activeAfter: catalog.active.length - selected.length,
      archivedBefore: catalog.archived.length,
      archivedAfter: catalog.archived.length + selected.length,
      totalAudits: catalog.entries.length,
      retainedRefs: retained.tags.length,
      bytesPreserved: budget.bytes,
      entriesPreserved: budget.entries,
      payloadRead: 'bounded-opaque-hashes-only',
      diskReclaimed: false,
      refreshActiveCountBelow16: catalog.active.length - selected.length < 16,
      runtimeAccess: false,
    },
  };
}

export async function planPublicLlmDeploymentArchive(root, names) {
  return (await prepare(root, names)).summary;
}
export async function archivePublicLlmDeployments(
  root,
  names,
  { review, acknowledge = false, onBeforeMove = () => {} } = {},
) {
  safe(acknowledge === true && typeof review === 'string' && /^[a-f0-9]{64}$/.test(review));
  selection(names);
  admission(root);
  const lock = acquireLock(root);
  let hold = false,
    committed = false;
  try {
    const p = await prepare(root, names, lock);
    safe(p.review === review);
    p.verify();
    p.catalog.verify();
    const state = join(root, STATE),
      active = join(state, 'llm-deployments'),
      archive = join(state, DEPLOYMENT_ARCHIVE),
      operations = join(state, DEPLOYMENT_ARCHIVE_OPERATIONS);
    safe(fs.readdirSync(lock.path).length === 0 && !exists(join(operations, review)));
    // From this durable boundary every uncertain result retains the shared lock.
    hold = true;
    const intent = {
      version: 1,
      project: PROJECT,
      command: 'archive-completed-deployments',
      review,
      plan: p.plan,
    };
    writeExclusive(join(lock.path, 'intent.json'), JSON.stringify(intent), 0o600);
    syncDirectory(lock.path);
    const intentProof = archiveFile(join(lock.path, 'intent.json'), 4 * 1024 ** 2);
    for (const path of [archive, operations]) {
      if (!exists(path)) {
        fs.mkdirSync(path, { mode: 0o700 });
        syncDirectory(state);
      }
    }
    const parents = [active, archive, operations].map((path) => {
      directory(path, 0o700);
      const s = fs.lstatSync(path);

      return { path, dev: s.dev, ino: s.ino };
    });
    safe(parents.every((s) => s.dev === parents[0].dev));
    const operationNames = fs.readdirSync(operations).sort(),
      moved = new Set();
    const progress = () => {
      p.verify();
      intentProof.verify();
      safe(equal(fs.readdirSync(lock.path).sort(), ['intent.json']));
      for (const old of parents) {
        directory(old.path, 0o700);
        const n = fs.lstatSync(old.path);
        safe(n.dev === old.dev && n.ino === old.ino);
      }
      safe(
        equal(
          fs.readdirSync(active).sort(),
          p.catalog.active.filter((n) => !moved.has(n)),
        ) &&
          equal(fs.readdirSync(archive).sort(), sorted([...p.catalog.archived, ...moved])) &&
          equal(fs.readdirSync(operations).sort(), operationNames),
      );
      for (const tree of p.plan.trees) {
        verifyTree(join(moved.has(tree.name) ? archive : active, tree.name), tree);
      }
    };
    for (const name of p.plan.selected) {
      await onBeforeMove(name);
      progress();
      safe(!exists(join(archive, name)));
      fs.renameSync(join(active, name), join(archive, name));
      moved.add(name);
      syncDirectory(active);
      syncDirectory(archive);
      progress();
    }
    progress();
    const complete = { version: 1, project: PROJECT, review, archived: p.plan.selected, preserved: true };
    writeExclusive(join(lock.path, 'complete.json'), JSON.stringify(complete), 0o600);
    syncDirectory(lock.path);
    lock.verify();
    intentProof.verify();
    safe(equal(fs.readdirSync(lock.path).sort(), ['complete.json', 'intent.json']));
    safe(
      archiveFile(join(lock.path, 'complete.json'), 4096).bytes === JSON.stringify(complete) &&
        !exists(join(operations, review)),
    );
    // Atomic commit archives the operation evidence itself; no evidence unlink,
    // no automatic rollback, no duplicate review consumption or recovery path.
    fs.renameSync(lock.path, join(operations, review));
    committed = true;
    syncDirectory(operations);
    syncDirectory(state);

    return { ...p.summary, outcome: 'archived', preserved: true };
  } finally {
    if (!hold && !committed) {
      lock.release();
    }
  }
}
export async function publicLlmDeploymentArchive(argv, { root = ROOT } = {}) {
  if (argv[0] === 'plan' && argv[1] === '--completed') {
    return planPublicLlmDeploymentArchive(root, argv.slice(2));
  }

  safe(
    argv[0] === 'archive' &&
      argv[1] === '--review' &&
      argv[3] === '--ack-preserve-completed-deployments' &&
      argv[4] === '--completed',
  );

  return archivePublicLlmDeployments(root, argv.slice(5), { review: argv[2], acknowledge: true });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  publicLlmDeploymentArchive(process.argv.slice(2))
    .then((result) => console.log(JSON.stringify(result)))
    .catch(() => {
      console.error(
        'PUBLIC deployment archive refused/HOLD; evidence retained. No automatic retry, rollback or lock removal.',
      );
      process.exitCode = 1;
    });
}
