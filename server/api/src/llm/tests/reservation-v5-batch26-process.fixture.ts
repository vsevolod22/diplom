import Database from 'better-sqlite3';
import { HttpException } from '@nestjs/common';
import { HistoryStore } from '../history-store.js';
import { QuotaLedger } from '../quota-ledger.js';
import { observeOpenAiUsage } from '../openai-usage.js';
import {
  owner,
  report,
  policy,
  value,
  quotaPolicy,
  context,
  provider,
} from './reservation-v5-batch26.fixture.js';

const path = process.argv[2],
  quotaPath = process.argv[3];
const store = new HistoryStore(path);
process.send?.({ ready: true });
process.once(
  'message',
  (command: {
    action: 'reserve' | 'crash';
    owner?: string;
    scanId?: string;
    phase?: 'reserve' | 'dispatch' | 'receipt' | 'commit' | 'shrink';
  }) => {
    let ledger: QuotaLedger | undefined;
    try {
      const subject = command.owner ?? owner,
        scanId = command.scanId ?? report.scanId;
      const token = store.reserveSummary(subject, scanId, Date.now() + 60000);

      if (command.action === 'reserve') {
        process.send?.({ result: token });
        store.close();
        process.disconnect();

        return;
      }

      const checkpoint = (phase: string) => {
        process.send?.({ checkpoint: phase, token });
        // Synchronous blocking enables SIGKILL exactly at the chosen phase without
        // calling cleanup. Process termination is not a power-loss/fsync proof.
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0);
      };

      if (command.phase === 'reserve') {
        return checkpoint('reserve');
      }

      ledger = new QuotaLedger(quotaPath, quotaPolicy);
      const id = ledger.reserveOpenAi(context);
      store.guardSummaryReservation(subject, scanId, token, () => {
        if (!ledger!.dispatchOpenAi(id, context)) {
          throw new Error('synthetic dispatch failed');
        }
      });

      if (command.phase === 'dispatch') {
        return checkpoint('dispatch');
      }

      if (
        !ledger.observeOpenAi(
          id,
          context,
          observeOpenAiUsage(
            { prompt_tokens: 20, completion_tokens: 10, total_tokens: 30 },
            context.reserve,
            provider,
          ),
        )
      ) {
        throw new Error('synthetic receipt failed');
      }

      if (command.phase === 'receipt') {
        return checkpoint('receipt');
      }

      if (command.phase === 'shrink') {
        const db = Reflect.get(store, 'db') as Database.Database;
        db.function('batch26_checkpoint', () => {
          checkpoint('shrink');

          return 0;
        });
        db.exec(`CREATE TRIGGER batch26_crash_shrink BEFORE UPDATE ON llm_summary
        WHEN json_extract(OLD.content,'$.version')='durable-summary-v1'
          AND length(CAST(NEW.content AS BLOB)) < length(CAST(OLD.content AS BLOB))
        BEGIN SELECT batch26_checkpoint(); END`);
      }

      store.writeSummary(subject, report, policy, value, token);
      checkpoint('commit');
    } catch (error) {
      process.send?.({
        denied: true,
        status: error instanceof HttpException ? error.getStatus() : 0,
        code:
          error instanceof HttpException
            ? (error.getResponse() as { errorCode?: string }).errorCode
            : 'UNEXPECTED',
      });
      ledger?.close();
      store.close();
      process.disconnect();
    }
  },
);
