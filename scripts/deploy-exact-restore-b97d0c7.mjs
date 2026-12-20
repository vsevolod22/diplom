// Coordinator-owned incident recovery primitive. Importing this module performs no I/O.
// Deliberately no CLI, Docker transport, configuration loader or lifecycle release.
import { isDeepStrictEqual as equal } from 'node:util';
import { requireDeploySupervisor } from './deploy-supervisor.mjs';

export const ATTEMPT = 'b97d0c7d07f30071df7b2c7dbf425f51';
const ORDER = Object.freeze(['api', 'worker', 'web']);
const id = (value) => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const need = (value, code) => {
  if (!value) {
    throw Error(code);
  }
};

// Unlike readEngineJournal, this accepts exactly ONE specifically read-only
// uncompleted tail. Never rewrite/settle the original journal to manufacture success.
export function qualifyRestoreJournal(bytes) {
  need(Buffer.isBuffer(bytes) && bytes.length > 0 && bytes.length <= 4 * 1024 ** 2, 'EXACT_JOURNAL_SIZE');
  const text = bytes.toString('utf8');
  need(Buffer.from(text).equals(bytes) && text.endsWith('\n'), 'EXACT_JOURNAL_ENCODING');
  const rows = text
    .slice(0, -1)
    .split('\n')
    .map((line) => JSON.parse(line));
  need(rows.length <= 20000 && rows.length % 2 === 1, 'EXACT_JOURNAL_PENDING_REQUIRED');
  for (let i = 0; i < rows.length; i += 2) {
    const submitted = rows[i];
    need(
      equal(Object.keys(submitted).sort(), ['code', 'seq', 'state']) &&
        submitted.seq === i / 2 + 1 &&
        submitted.state === 'submitted' &&
        /^[A-Z][A-Z0-9_]{1,79}$/.test(submitted.code),
      'EXACT_JOURNAL_SUBMISSION',
    );

    if (i + 1 < rows.length) {
      need(equal(rows[i + 1], { seq: submitted.seq, state: 'settled', exit: 0 }), 'EXACT_JOURNAL_UNSETTLED');
    } else {
      need(submitted.code === 'RETAINED_IMAGE_INSPECT_FAILED', 'EXACT_JOURNAL_MUTATION_UNCERTAIN');
    }
  }

  return Object.freeze({ pendingSequence: rows.at(-1).seq, pendingReadOnly: true });
}

function qualify(evidence) {
  need(
    evidence?.attempt === ATTEMPT &&
      evidence.fenced === false &&
      evidence.snapshots === false &&
      evidence.migration === false &&
      evidence.newStart === false,
    'EXACT_INCIDENT_PHASE',
  );
  need(
    Array.isArray(evidence.candidates) &&
      evidence.candidates.length === 6 &&
      new Set(evidence.candidates.map((c) => c.role)).size === 6 &&
      evidence.candidates.every((c) => typeof c.role === 'string' && /^sha256:[a-f0-9]{64}$/.test(c.image)),
    'EXACT_CANDIDATES',
  );
  need(equal(Object.keys(evidence.old ?? {}).sort(), [...ORDER].sort()), 'EXACT_OLD_ROLES');
  const peers = ORDER.map((role) => evidence.old[role]);
  need(
    peers.every((p) => id(p?.id) && /^sha256:[a-f0-9]{64}$/.test(p.image)) &&
      new Set(peers.map((p) => p.id)).size === 3,
    'EXACT_OLD_IDS',
  );
  qualifyRestoreJournal(evidence.journal);
}

// ops is a trusted coordinator capability, NOT deserialized audit data:
// verify(evidence, started): recheck sealed original evidence, lock identity,
// unpublished NEW config and published OLD config independently, daemon identity,
// exact full namespace/control/mount/image authority and expected process epochs.
// It must reject helpers, replacements and any unexpected running writer.
// record(): exclusive, fsynced records in a NEW recovery audit only; never original files.
// startExact(id): one bounded start by full ID; no compose/name lookup or retry.
// ready(role,id): bounded read-only readiness + fresh exact-ID process inspection.
export async function restoreExactOld({ root, evidence, ops, supervisor = requireDeploySupervisor }) {
  // Copy caller data before the first await so later caller changes cannot retarget a start.
  const selected = structuredClone(evidence);

  if (selected?.journal) {
    selected.journal = Buffer.from(selected.journal);
  }

  qualify(selected);
  for (const method of ['verify', 'record', 'startExact', 'ready']) {
    need(typeof ops?.[method] === 'function', 'EXACT_COORDINATOR_REQUIRED');
  }
  const lease = supervisor(root);
  lease.verify();
  const started = [];
  const fence = async () => {
    lease.verify();
    await ops.verify(structuredClone(selected), Object.freeze([...started]));
    lease.verify();
  };
  await fence();
  await ops.record('adoption.json', {
    version: 1,
    attempt: ATTEMPT,
    kind: 'exact-old-restore',
    lockRetained: true,
  });
  for (const role of ORDER) {
    const peer = selected.old[role];
    await fence();
    await ops.record(`start-${role}-intent.json`, { version: 1, role, id: peer.id, image: peer.image });
    await fence();
    // An ambiguous start is a maintenance hold, never permission to retry.
    await ops.startExact(peer.id);
    started.push(role);
    await fence();
    await ops.ready(role, peer.id);
    await fence();
    await ops.record(`start-${role}-ready.json`, { version: 1, role, id: peer.id });
  }
  await fence();
  const result = {
    version: 1,
    attempt: ATTEMPT,
    outcome: 'old-restored-maintenance-hold',
    lockRetained: true,
    publishedProfileUnchanged: true,
    migration: false,
    databaseRollback: false,
  };
  await ops.record('restored.json', result);
  await fence();

  return result;
}
