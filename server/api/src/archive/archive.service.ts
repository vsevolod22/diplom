import { HttpException, Injectable, ServiceUnavailableException, type OnModuleDestroy } from '@nestjs/common';
import Database from 'better-sqlite3';
import { randomUUID } from 'node:crypto';
import { request, type IncomingMessage } from 'node:http';
import type { ScanSessionGuard } from '../scans/browser-scan-session.js';
import { MAX_RESULT_BYTES } from './contract.js';
import { analysisSchema, archiveReference, type ArchiveJob, type ArchiveRow } from './public-contract.js';

const unavailable = () => new ServiceUnavailableException({ errorCode: 'ARCHIVE_UNAVAILABLE' });
const fields = 'id AS scanId, created AS createdAt, label AS imageReference, state';

async function readResult(stream: IncomingMessage) {
  const chunks: Buffer[] = [];
  let bytes = 0;
  for await (const chunk of stream) {
    bytes += chunk.length;

    if (bytes > MAX_RESULT_BYTES) {
      throw unavailable();
    }

    chunks.push(chunk);
  }

  return JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown;
}

@Injectable()
export class ArchiveService implements OnModuleDestroy {
  private readonly socket = process.env.ARCHIVE_SOCKET;
  private readonly db?: Database.Database;
  private active?: { controller: AbortController; scanId?: string };

  constructor() {
    const path = process.env.ARCHIVE_REPORTS_PATH;

    if (!this.socket || !path) {
      return;
    }

    this.db = new Database(path);
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS archive_reports (
        id TEXT PRIMARY KEY, owner TEXT NOT NULL, created TEXT NOT NULL,
        label TEXT NOT NULL, state TEXT NOT NULL, error TEXT, report TEXT
      );
      CREATE INDEX IF NOT EXISTS archive_owner ON archive_reports(owner, created DESC);
      UPDATE archive_reports SET state='failed', error='ARCHIVE_UNAVAILABLE' WHERE state='running';
    `);
  }

  private database() {
    if (!this.db?.open) {
      throw unavailable();
    }

    return this.db;
  }

  list(owner: string) {
    return {
      scans: this.database()
        .prepare(`SELECT ${fields} FROM archive_reports WHERE owner=? ORDER BY created DESC LIMIT 50`)
        .all(owner) as ArchiveRow[],
    };
  }

  get(owner: string, scanId: string): ArchiveJob | null {
    const row = this.database()
      .prepare(`SELECT ${fields}, error AS errorCode, report FROM archive_reports WHERE owner=? AND id=?`)
      .get(owner, scanId) as
      | (ArchiveRow & { errorCode: ArchiveJob['errorCode']; report: string | null })
      | undefined;

    return row ? { ...row, report: row.report ? JSON.parse(row.report) : null } : null;
  }

  cancel(owner: string, scanId: string) {
    const result = this.database()
      .prepare("UPDATE archive_reports SET state='cancelled' WHERE owner=? AND id=? AND state='running'")
      .run(owner, scanId);

    if (!result.changes) {
      return false;
    }

    if (this.active?.scanId === scanId) {
      this.active.controller.abort();
    }

    return true;
  }

  async submit(req: IncomingMessage, owner: string, guard: ScanSessionGuard) {
    const db = this.database();

    if (this.active) {
      throw new HttpException({ errorCode: 'ARCHIVE_BUSY' }, 429);
    }

    const controller = new AbortController();
    this.active = { controller };
    const abort = () => controller.abort();
    req.once('aborted', abort);
    const timeout = AbortSignal.timeout(630_000);
    const signal = AbortSignal.any([controller.signal, timeout]);
    try {
      // Forward only the body and its two framing headers. No credentials,
      // filenames from URLs, account metadata or registry access in the worker.
      const response = await new Promise<IncomingMessage>((resolve, reject) => {
        const upstream = request(
          {
            socketPath: this.socket,
            path: '/',
            method: 'POST',
            agent: false,
            signal,
            headers: {
              'content-type': req.headers['content-type']!,
              'content-length': req.headers['content-length']!,
            },
          },
          resolve,
        );
        upstream.once('error', reject);
        req.pipe(upstream);
      });
      const label = archiveReference.safeParse(response.headers['x-image-label']);

      if (response.statusCode !== 202 || !label.success) {
        response.resume();

        if (response.statusCode === 429) {
          throw new HttpException({ errorCode: 'ARCHIVE_BUSY' }, 429);
        }

        if (response.statusCode === 413) {
          throw new HttpException({ errorCode: 'ARCHIVE_TOO_LARGE' }, 413);
        }

        if (response.statusCode === 422) {
          throw new HttpException({ errorCode: 'INVALID_IMAGE_REFERENCE' }, 400);
        }

        throw new HttpException({ errorCode: 'INVALID_ARCHIVE' }, 400);
      }

      const identity = {
        scanId: randomUUID(),
        imageReference: label.data,
        createdAt: new Date().toISOString(),
      };
      guard(() =>
        db.transaction(() => {
          db.prepare(
            "INSERT INTO archive_reports(id,owner,created,label,state) VALUES(?,?,?,?,'running')",
          ).run(identity.scanId, owner, identity.createdAt, identity.imageReference);
          db.prepare(
            `DELETE FROM archive_reports WHERE id IN
          (SELECT id FROM archive_reports WHERE owner=? ORDER BY created DESC LIMIT -1 OFFSET 50)`,
          ).run(owner);
        })(),
      );
      this.active.scanId = identity.scanId;
      void this.finish(response, identity, timeout)
        .catch(() => {
          // A failed commit must not leave the API serving stale running jobs.
          // The next startup marks interrupted reports as failed.
          this.db?.close();
        })
        .finally(() => {
          this.active = undefined;
        });

      return { scanId: identity.scanId };
    } catch (error) {
      controller.abort();
      this.active = undefined;

      if (error instanceof HttpException) {
        throw error;
      }

      throw unavailable();
    } finally {
      req.off('aborted', abort);
    }
  }

  private async finish(response: IncomingMessage, identity: Omit<ArchiveRow, 'state'>, timeout: AbortSignal) {
    let state: ArchiveRow['state'] = 'failed';
    let code: ArchiveJob['errorCode'] = 'ARCHIVE_UNAVAILABLE';
    let report: string | null = null;
    try {
      const body = await readResult(response);

      if (body && typeof body === 'object' && 'errorCode' in body) {
        if (body.errorCode === 'INVALID_ARCHIVE' || body.errorCode === 'ARCHIVE_TIMEOUT') {
          code = body.errorCode;
        }
      } else {
        const result = analysisSchema.parse(body);
        report = JSON.stringify({ ...identity, ...result });
        state = result.checks.some((c) => c.state !== 'passed' && c.state !== 'findings')
          ? 'partial'
          : 'completed';
        code = null;
      }
    } catch {
      if (timeout.aborted) {
        code = 'ARCHIVE_TIMEOUT';
      }
    }

    if (this.db?.open) {
      this.db
        .prepare("UPDATE archive_reports SET state=?, error=?, report=? WHERE id=? AND state='running'")
        .run(state, code, report, identity.scanId);
    }
  }

  onModuleDestroy() {
    this.active?.controller.abort();

    if (this.db?.open) {
      this.db.close();
    }
  }
}
