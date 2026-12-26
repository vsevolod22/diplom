import { ConflictException } from '@nestjs/common';
import type Database from 'better-sqlite3';
import {
  bindingValues,
  chargeAmounts,
  type AttemptRow,
  type Charge,
  type MatchesAttempt,
  type QuotaBindings,
} from './quota-accounting.js';
import { DAY, integer, quotaUnavailable, type QuotaPolicy, type Vector } from './quota-policy.js';

const BOUND_ATTEMPTS = 'user_key=? AND scan_key=? AND report_hash=? AND policy_hash=? AND request_hash=?';
const SENT_ATTEMPTS = "state IN ('dispatched','settled','fault')";
type BindingValues = ReturnType<typeof bindingValues>;
export type AttemptAccounting = { kind: 'free' } | { kind: 'paid' | 'translation'; snapshot: string };

// Each operation uses the caller's connection and transaction. Only reservations,
// paid dispatches and paid observations advance the persisted clock.
export function checkedTime(db: Database.Database, now: number): number {
  const time = integer(now, 8640000000000000);
  const previous = (db.prepare('SELECT clock FROM quota_meta WHERE id=1').get() as { clock: number }).clock;

  if (time < previous) {
    throw quotaUnavailable();
  }

  return time;
}

export function advanceClock(db: Database.Database, time: number) {
  db.prepare('UPDATE quota_meta SET clock=? WHERE id=1').run(time);
}

export function lifetimeTotals(db: Database.Database, userKey: string) {
  // No window, scan or policy filter: retained history remains an account liability.
  return db
    .prepare(
      `SELECT coalesce(sum(CASE WHEN state='settled' THEN cost ELSE 0 END),0) AS usedMicros,
    coalesce(sum(CASE WHEN state IN ('reserved','dispatched','fault') THEN cost ELSE 0 END),0) AS heldMicros
    FROM quota_attempt WHERE user_key=?`,
    )
    .get(userKey) as { usedMicros: number; heldMicros: number };
}

export function scopeTotals(
  db: Database.Database,
  key: 'user_key' | 'scan_key',
  value: string,
  window: number,
) {
  function aggregate(condition: string): Vector {
    const row = db
      .prepare(
        `SELECT coalesce(sum(input),0) AS input, coalesce(sum(output),0) AS output,
        coalesce(sum(cost),0) AS costMicros FROM quota_attempt WHERE ${key}=? AND ${condition}`,
      )
      .get(value, window) as Vector;

    // Known overages can exceed the policy cap. Check each sum before doing more work.
    return {
      input: integer(row.input, Number.MAX_SAFE_INTEGER),
      output: integer(row.output, Number.MAX_SAFE_INTEGER),
      costMicros: integer(row.costMicros, Number.MAX_SAFE_INTEGER),
    };
  }

  return {
    used: aggregate("window=? AND state='settled'"),
    held: aggregate("window=? AND state IN ('reserved','dispatched','fault')"),
    carried: aggregate("window<? AND state IN ('reserved','dispatched','fault')"),
  };
}

export function policyFaults(db: Database.Database, userKey: string, scanKey: string) {
  const userFault = db
    .prepare("SELECT 1 FROM quota_attempt WHERE state='fault' AND user_key=? LIMIT 1")
    .get(userKey);
  const scanFault = db
    .prepare("SELECT 1 FROM quota_attempt WHERE state='fault' AND scan_key=? LIMIT 1")
    .get(scanKey);

  return { userFault: !!userFault, scanFault: !!scanFault };
}

export function alreadySent(db: Database.Database, binding: QuotaBindings): boolean {
  return !!db
    .prepare(
      `SELECT 1 FROM quota_attempt WHERE ${BOUND_ATTEMPTS}
          AND ${SENT_ATTEMPTS} LIMIT 1`,
    )
    .get(...bindingValues(binding));
}

export function checkSingleSend(db: Database.Database, keys: BindingValues, time: number) {
  const blocked = db
    .prepare(
      `SELECT 1 FROM quota_attempt WHERE ${BOUND_ATTEMPTS}
          AND (${SENT_ATTEMPTS} OR (state='reserved' AND expires>=?)) LIMIT 1`,
    )
    .get(...keys, time);

  if (blocked) {
    throw new ConflictException({ errorCode: 'LLM_SOURCE_ALREADY_SENT' });
  }

  // Expiry proves non-send only while the matching attempt is still reserved.
  db.prepare(
    `UPDATE quota_attempt SET state='released',input=0,output=0,cost=0
          WHERE ${BOUND_ATTEMPTS} AND state='reserved' AND expires<?`,
  ).run(...keys, time);
}

export function cleanupReleased(db: Database.Database, policy: QuotaPolicy, time: number) {
  // Retain settlements even while lifetime enforcement is disabled: a later enable
  // must still include all retained spend. Released rows owe zero.
  db.prepare(
    `DELETE FROM quota_attempt WHERE id IN (SELECT id FROM quota_attempt
        WHERE state='released' AND cost=0 AND window+?<? LIMIT ?)`,
  ).run(DAY * (1 + policy.replayDays), time, policy.cleanupBatch);
}

type Reservation = {
  id: string;
  keys: BindingValues;
  accounting: AttemptAccounting;
  window: number;
  time: number;
  reserve: Vector;
};

export function insertReservation(
  db: Database.Database,
  policy: QuotaPolicy,
  { id, keys, accounting, window, time, reserve }: Reservation,
) {
  db.prepare(`INSERT INTO quota_attempt VALUES(?,?,?,?,?,?,?,?,?,'reserved',?,?,?,?,?,?,NULL)`).run(
    id,
    ...keys,
    accounting.kind === 'free' ? JSON.stringify(policy) : accounting.snapshot,
    window,
    time + policy.receiptMs,
    reserve.input,
    reserve.output,
    reserve.costMicros,
    reserve.input,
    reserve.output,
    reserve.costMicros,
  );
}

export function findAttempt(
  db: Database.Database,
  id: string,
  matches: MatchesAttempt,
): AttemptRow | undefined {
  const row = db.prepare<[string], AttemptRow>('SELECT * FROM quota_attempt WHERE id=?').get(id);

  return row && matches(row) ? row : undefined;
}

export function dispatchPaid(db: Database.Database, id: string): boolean {
  return (
    db.prepare("UPDATE quota_attempt SET state='dispatched' WHERE id=? AND state='reserved'").run(id)
      .changes === 1
  );
}

export function dispatchFree(db: Database.Database, id: string, time: () => number): boolean {
  return (
    db
      .prepare("UPDATE quota_attempt SET state='dispatched' WHERE id=? AND state='reserved' AND expires>=?")
      .run(id, time()).changes === 1
  );
}

export function releaseReserved(db: Database.Database, id: string): boolean {
  return (
    db
      .prepare(
        "UPDATE quota_attempt SET state='released',input=0,output=0,cost=0 WHERE id=? AND state='reserved'",
      )
      .run(id).changes === 1
  );
}

export function releaseUnsentTranslation(db: Database.Database, id: string) {
  db.prepare(
    `UPDATE quota_attempt SET state='released',input=0,output=0,cost=0
                WHERE id=? AND state='dispatched' AND receipt IS NULL
                  AND input=reserve_input AND output=reserve_output AND cost=reserve_cost`,
  ).run(id);
}

export function releaseUnsentPaid(db: Database.Database, id: string) {
  db.prepare(
    `UPDATE quota_attempt SET state='released',input=0,output=0,cost=0
            WHERE id=? AND state='dispatched' AND receipt IS NULL`,
  ).run(id);
}

export function recordCharge(db: Database.Database, id: string, receipt: string, charge: Charge) {
  db.prepare(
    `UPDATE quota_attempt SET state=?,input=?,output=?,cost=?,receipt=? WHERE id=? AND state='dispatched'`,
  ).run(charge.normal ? 'settled' : 'fault', ...chargeAmounts(charge), receipt, id);
}
