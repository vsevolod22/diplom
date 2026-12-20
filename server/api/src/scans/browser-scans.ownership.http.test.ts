import 'reflect-metadata';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { NestFactory } from '@nestjs/core';
import { LedgerStore } from '../ledger/ledger-store.js';
import type { ScanLedger } from '../ledger/ledger.js';
import { ScansModule } from './scans.module.js';

const origin = 'http://127.0.0.1:8080';

function saveReport(ledger: ScanLedger, subject: string, marker: 'a' | 'b') {
  // Store a report with the ledger's legacy image identity; no registry request is made.
  const target = {
    registry: 'registry-1.docker.io',
    repository: 'library/alpine',
    digest: `sha256:${marker.repeat(64)}` as const,
    platform: 'linux/amd64',
  };
  const image = `${target.registry}/${target.repository}@${target.digest}`;
  const { scanId } = ledger.enqueue({
    ...target,
    subject,
    idempotencyKey: marker,
    scope: 'image',
    checks: '["secret","sbom","vuln"]',
  });
  const job = ledger.claim();
  assert.ok(job);
  assert.equal(job.scanId, scanId);
  const ruleId = `fixture-rule-${marker}`,
    packageName = `fixture-package-${marker}`;
  const cveId = marker === 'a' ? 'CVE-2026-0001' : 'CVE-2026-0002';
  const provenanceRef = `target-${marker.repeat(64)}`,
    installedVersion = '1';
  const findingId = `vuln-${createHash('sha256')
    .update(JSON.stringify(['apk', provenanceRef, cveId, packageName, installedVersion]))
    .digest('hex')}`;
  const scannerVersion = '0.69.3';
  assert.equal(
    ledger.finishCombined(
      scanId,
      job.attempts,
      [
        {
          check: 'secret',
          outcome: 'checked',
          scannerVersion,
          findings: [{ findingId: 'secret-0-0', ruleId, line: 1, evidenceRef: 'result-0-secret-0' }],
        },
        {
          check: 'sbom',
          outcome: 'checked',
          scannerVersion,
          sbom: {
            image,
            platform: 'linux/amd64',
            os: { name: 'alpine', version: '3.20' },
            components: [{ ecosystem: 'apk', name: packageName, version: installedVersion }],
          },
        },
        {
          check: 'vuln',
          outcome: 'checked',
          scannerVersion,
          image,
          findings: [
            {
              findingId,
              cveId,
              provenanceRef,
              packageName,
              ecosystem: 'apk',
              installedVersion,
              fixedVersion: null,
              severity: 'LOW',
              severitySources: ['unknown'],
            },
          ],
        },
      ],
      undefined,
      job.leaseToken,
    ),
    true,
  );

  return { scanId, ruleId, packageName, cveId };
}

test(
  'browser scan reads and SSE are owner scoped and non-cacheable for two sessions and after logout',
  { timeout: 15_000 },
  async (t) => {
    const dir = mkdtempSync(join(tmpdir(), 'browser-scan-ownership-'));
    const env = {
      AUTH_DB_PATH: join(dir, 'auth.sqlite'),
      SCAN_LEDGER_PATH: join(dir, 'ledger.sqlite'),
      AUTH_ORIGIN: origin,
      AUTH_ALLOW_INSECURE_LOCAL_HTTP: 'true',
      SCAN_BROWSER_ALLOW_ALL_LOCAL_ACCOUNTS: 'true',
    };
    const previous = Object.keys(env).map((key) => [key, process.env[key]] as const);
    Object.assign(process.env, env);
    t.after(() => {
      for (const [key, value] of previous) {
        if (value === undefined) {
          delete process.env[key];
        } else {
          process.env[key] = value;
        }
      }
      rmSync(dir, { recursive: true, force: true });
    });
    const app = await NestFactory.create(ScansModule, { logger: false, abortOnError: false });
    try {
      await app.listen(0, '127.0.0.1');
      const { port } = app.getHttpServer().address() as { port: number };
      const base = `http://127.0.0.1:${port}/api/v1`;
      async function register(email: string) {
        const response = await fetch(`${base}/auth/register`, {
          method: 'POST',
          signal: AbortSignal.timeout(5_000),
          headers: { origin, 'content-type': 'application/json' },
          body: JSON.stringify({ email, password: 'synthetic-ownership-password' }),
        });
        assert.equal(response.status, 201);
        const cookie = response.headers.get('set-cookie')?.split(';')[0];
        assert.ok(cookie);
        const { id } = (await response.json()) as { id: string };

        return { id, cookie };
      }

      const alice = await register('alice@example.invalid'),
        bob = await register('bob@example.invalid');
      const ledger = app.get(LedgerStore).ledger;
      assert.ok(ledger);
      const a = { ...alice, ...saveReport(ledger, alice.id, 'a') },
        b = { ...bob, ...saveReport(ledger, bob.id, 'b') };
      const missing = randomUUID();
      const suffixes = [
        '',
        '/results?limit=1',
        '/results?view=report-v1',
        '/sbom?limit=1',
        '/sbom?view=report-v1',
        '/vuln?limit=1',
        '/vuln?view=report-v1',
        '/sbom/dependencies',
        '/events',
      ];
      async function read(path: string, status: number, cookie?: string) {
        const response = await fetch(`${base}/browser/scans${path}`, {
          headers: cookie ? { cookie } : undefined,
          signal: AbortSignal.timeout(5_000),
        });
        assert.equal(response.status, status, path);
        assert.equal(response.headers.get('cache-control'), 'no-store', path);
        const body = Buffer.from(await response.arrayBuffer());

        if (status === 401) {
          assert.deepEqual(JSON.parse(body.toString()), { errorCode: 'UNAUTHORIZED' }, path);
        }

        return {
          contentLength: response.headers.get('content-length'),
          contentType: response.headers.get('content-type'),
          body,
        };
      }

      for (const [owner, other] of [
        [a, b],
        [b, a],
      ]) {
        const list = JSON.parse((await read('', 200, owner.cookie)).body.toString()) as {
          scans: Array<{ scanId: string }>;
        };
        assert.deepEqual(
          list.scans.map((row) => row.scanId),
          [owner.scanId],
        );
        for (const suffix of suffixes) {
          const path = `/${owner.scanId}${suffix}`;
          const own = await read(path, 200, owner.cookie);

          if (suffix === '/events') {
            assert.match(own.contentType ?? '', /^text\/event-stream/);
            assert.ok(
              own.body
                .toString()
                .includes(
                  `data: ${JSON.stringify({ scanId: owner.scanId, state: 'completed', percent: null })}`,
                ),
            );
          } else {
            const report = JSON.parse(own.body.toString());

            if (suffix.startsWith('/results?')) {
              assert.equal(report.findings[0].ruleId, owner.ruleId);
            } else if (suffix.startsWith('/sbom?')) {
              assert.equal(report.components[0].name, owner.packageName);
            } else if (suffix.startsWith('/vuln?')) {
              assert.equal(report.findings[0].cveId, owner.cveId);
            } else if (suffix === '/sbom/dependencies') {
              assert.deepEqual(report, { scanId: owner.scanId, outcome: 'unavailable', reason: 'NO_GRAPH' });
            } else {
              assert.equal(report.scanId, owner.scanId);
              assert.equal(report.state, 'completed');
            }
          }

          const denied = await read(path, 404, other.cookie);
          const absent = await read(`/${missing}${suffix}`, 404, other.cookie);
          assert.deepEqual(
            JSON.parse(denied.body.toString()),
            { message: 'Not Found', statusCode: 404 },
            suffix,
          );
          assert.equal(denied.contentLength, String(denied.body.length), suffix);
          assert.deepEqual(denied, absent, `${suffix}: foreign and absent responses differ`);
          await read(path, 401);
        }
      }

      await read('', 401);
      const logout = await fetch(`${base}/auth/logout`, {
        method: 'POST',
        signal: AbortSignal.timeout(5_000),
        headers: { cookie: a.cookie, origin, 'content-type': 'application/json' },
        body: '{}',
      });
      assert.equal(logout.status, 204);
      await read('', 401, a.cookie);
      for (const suffix of suffixes) {
        await read(`/${a.scanId}${suffix}`, 401, a.cookie);
      }
      await read(`/${b.scanId}`, 200, b.cookie);
    } finally {
      await app.close();
    }
  },
);
