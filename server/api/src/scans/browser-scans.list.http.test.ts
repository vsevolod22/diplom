import 'reflect-metadata';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { get, type IncomingMessage } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { text } from 'node:stream/consumers';
import test from 'node:test';
import { Module, type INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AuthStore } from '../auth/auth.store.js';
import { LedgerStore } from '../ledger/ledger-store.js';
import { OciResolver } from '../oci/oci-resolver.js';
import { BrowserScansController } from './browser-scans.controller.js';
import { ScansService } from './scans.service.js';

@Module({
  controllers: [BrowserScansController],
  providers: [
    AuthStore,
    LedgerStore,
    ScansService,
    {
      provide: OciResolver,
      useValue: { resolvePublicAlpine: () => assert.fail('List must not resolve an image') },
    },
  ],
})
class BrowserScanListTestModule {}

const listPath = '/api/v1/browser/scans';
const schemaRef = '#/components/schemas/';
const snapshotUrl = new URL('../../../../contracts/browser/openapi.json', import.meta.url);

// Only the schema keywords consumed by this operation's HTTP assertions.
type PropertySchema = {
  type: string;
  enum?: string[];
  format?: string;
  nullable?: boolean;
  pattern?: string;
  maxItems?: number;
  items?: { $ref: string };
};
type ObjectSchema = {
  type: string;
  required: string[];
  properties: Record<string, PropertySchema>;
  additionalProperties?: boolean;
};
type JsonResponse<Schema> = {
  headers: { 'Cache-Control': { schema: PropertySchema } };
  content: { 'application/json': { schema: Schema } };
};
type ListSnapshot = {
  openapi: string;
  paths: Record<
    string,
    {
      get?: {
        operationId: string;
        parameters: Array<{
          in: string;
          name: string;
          schema: PropertySchema & { minimum?: number; maximum?: number };
        }>;
        responses: { '200': JsonResponse<{ $ref: string }>; '400': JsonResponse<ObjectSchema> };
      };
    }
  >;
  components: { schemas: Record<string, ObjectSchema> };
};

function loadListContract() {
  const snapshot = JSON.parse(readFileSync(snapshotUrl, 'utf8')) as ListSnapshot;
  assert.equal(snapshot.openapi, '3.0.3');
  const operation = snapshot.paths[listPath]?.get;
  assert.ok(operation, `Missing GET ${listPath} in ${snapshotUrl.pathname}`);
  assert.equal(operation.operationId, 'listBrowserScans');

  const page = snapshot.components.schemas.BrowserScanListPage;
  const row = snapshot.components.schemas.BrowserScanListRow;
  assert.deepEqual(operation.responses['200']?.content?.['application/json']?.schema, {
    $ref: `${schemaRef}BrowserScanListPage`,
  });
  assert.deepEqual(page.properties.scans.items, { $ref: `${schemaRef}BrowserScanListRow` });
  assert.ok(page.required.includes('scans') && page.required.includes('nextCursor'));
  assert.equal(page.properties.nextCursor.nullable, true);
  assert.equal(row.properties.createdAt.format, 'date-time');
  assert.notEqual(row.properties.createdAt.nullable, true);
  assert.ok(!row.required.includes('createdAt'), 'createdAt must remain optional');

  const paginationError = operation.responses['400']?.content?.['application/json']?.schema;
  assert.ok(paginationError?.required.includes('errorCode'), '400 must require errorCode');
  assert.deepEqual(paginationError.properties.errorCode.enum, ['INVALID_PAGINATION']);

  const parameter = (name: string) =>
    operation.parameters.find((entry) => entry.in === 'query' && entry.name === name)?.schema;
  const limit = parameter('limit');
  assert.ok(limit, 'Missing limit query parameter');
  assert.equal(limit.type, 'integer');
  const { minimum, maximum } = limit;
  assert.ok(typeof minimum === 'number' && typeof maximum === 'number', 'Missing limit bounds');
  const cursor = parameter('cursor');
  assert.ok(cursor?.pattern, 'Missing query cursor pattern');

  return { page, row, paginationError, minimum, maximum, cursor, responses: operation.responses };
}

function assertObject(
  value: unknown,
  schema: ObjectSchema,
  at: string,
): asserts value is Record<string, unknown> {
  assert.equal(schema.type, 'object', at);
  assert.ok(value !== null && typeof value === 'object' && !Array.isArray(value), at);
  for (const key of schema.required) {
    assert.ok(Object.hasOwn(value, key), `${at}.${key} is required`);
  }

  if (schema.additionalProperties === false) {
    for (const key of Object.keys(value)) {
      assert.ok(Object.hasOwn(schema.properties, key), `${at}.${key} is not declared`);
    }
  }
}

function assertString(value: unknown, schema: PropertySchema, at: string) {
  assert.equal(schema.type, 'string', at);

  if (value === null && schema.nullable === true && schema.enum === undefined) {
    return;
  }

  assert.ok(typeof value === 'string', `${at} must be a string`);

  if (schema.enum) {
    assert.ok(schema.enum.includes(value), `${at} is outside the enum`);
  }

  if (schema.pattern !== undefined) {
    assert.match(value, new RegExp(schema.pattern), at);
  }

  if (schema.format === 'uuid') {
    assert.match(value, /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i, at);
  } else if (schema.format === 'date-time') {
    // The ledger emits canonical UTC timestamps, a narrower form than OAS date-time.
    const date = new Date(value);
    assert.ok(Number.isFinite(date.getTime()), `${at} must be a valid timestamp`);
    assert.equal(date.toISOString(), value, at);
  } else {
    assert.equal(schema.format, undefined, `${at}: unhandled string format`);
  }
}

function assertStringObject(
  value: unknown,
  schema: ObjectSchema,
  at: string,
): asserts value is Record<string, unknown> {
  assertObject(value, schema, at);
  for (const [key, property] of Object.entries(schema.properties)) {
    if (Object.hasOwn(value, key)) {
      assertString(value[key], property, `${at}.${key}`);
    }
  }
}

test(
  'browser scan history matches OpenAPI and paginates only the cookie owner’s saved rows over HTTP',
  { timeout: 15_000 },
  async (t) => {
    const contract = loadListContract();
    const dir = mkdtempSync(join(tmpdir(), 'browser-scans-list-'));
    const env = {
      AUTH_DB_PATH: join(dir, 'accounts.sqlite'),
      SCAN_LEDGER_PATH: join(dir, 'ledger.sqlite'),
      AUTH_ORIGIN: 'http://127.0.0.1:8080',
      AUTH_ALLOW_INSECURE_LOCAL_HTTP: 'true',
      SCAN_BROWSER_ALLOW_ALL_LOCAL_ACCOUNTS: 'true',
      SCAN_BROWSER_ALLOWED_USER_IDS: '',
    };
    const previous = Object.keys(env).map((key) => [key, process.env[key]] as const);
    const resources: { app?: INestApplication } = {};
    t.after(async () => {
      try {
        await resources.app?.close();
      } finally {
        for (const [key, value] of previous) {
          if (value === undefined) {
            delete process.env[key];
          } else {
            process.env[key] = value;
          }
        }
        rmSync(dir, { recursive: true, force: true });
      }
    });
    Object.assign(process.env, env);
    t.mock.method(globalThis, 'fetch', () => assert.fail('Unexpected outbound fetch in list fixture'));

    const app = await NestFactory.create(BrowserScanListTestModule, { logger: false, abortOnError: false });
    resources.app = app;
    const auth = app.get(AuthStore);
    const ledger = app.get(LedgerStore).ledger;
    assert.ok(ledger);
    const alice = await auth.register('alice@example.invalid', 'synthetic-list-password');
    const bob = await auth.register('bob@example.invalid', 'synthetic-list-password');
    const emptyOwner = await auth.register('empty-owner@example.invalid', 'synthetic-list-password');
    assert.ok(alice && bob && emptyOwner);
    const aliceCookie = `demo_session=${auth.createAuthenticatedSession(alice)}`;
    const bobCookie = `demo_session=${auth.createAuthenticatedSession(bob)}`;
    const emptyCookie = `demo_session=${auth.createAuthenticatedSession(emptyOwner)}`;

    const seed = (subject: string, marker: 'a' | 'b' | 'c', imageTag?: string) => {
      const registry = 'registry.example.invalid';
      const repository = 'fixture/history';
      const platform = 'linux/amd64';
      const digest = `sha256:${marker.repeat(64)}` as const;
      const { scanId } = ledger.enqueue({
        subject,
        idempotencyKey: marker,
        registry,
        repository,
        digest,
        platform,
        ...(imageTag ? { imageTag } : {}),
      });

      return {
        scanId,
        state: 'queued',
        digest,
        platform,
        targetLabel: `${registry}/${repository}@${digest}`,
        ...(imageTag ? { imageTag } : {}),
      };
    };
    const older = seed(alice.id, 'a');
    const other = seed(bob.id, 'b');
    const newer = seed(alice.id, 'c', 'alpine');

    await app.listen(0, '127.0.0.1');
    const { port } = app.getHttpServer().address() as { port: number };
    const url = `http://127.0.0.1:${port}${listPath}`;
    const request = async (cookie: string, query: string, status: 200 | 400): Promise<unknown> => {
      const response = await new Promise<IncomingMessage>((resolve, reject) => {
        get(
          `${url}?${query}`,
          { agent: false, headers: { cookie }, signal: AbortSignal.timeout(5_000) },
          resolve,
        ).once('error', reject);
      });
      const body = await text(response);
      assert.equal(response.statusCode, status, query);
      assert.equal(response.headers['content-type']?.split(';', 1)[0], 'application/json', query);
      const cacheControl = response.headers['cache-control'];
      assert.equal(cacheControl, 'no-store', query);
      assertString(
        cacheControl,
        contract.responses[status].headers['Cache-Control'].schema,
        `${query}: Cache-Control`,
      );

      return JSON.parse(body) as unknown;
    };
    const assertPage = async (cookie: string, query: string, expected: ReturnType<typeof seed>[]) => {
      const body = await request(cookie, query, 200);
      assertObject(body, contract.page, query);
      const { scans, nextCursor } = body;
      const scansSchema = contract.page.properties.scans;
      assert.equal(scansSchema.type, 'array', query);
      assert.ok(Array.isArray(scans), query);

      if (scansSchema.maxItems !== undefined) {
        assert.ok(scans.length <= scansSchema.maxItems, query);
      }

      assertString(nextCursor, contract.page.properties.nextCursor, `${query}.nextCursor`);
      assert.equal(scans.length, expected.length, query);
      expected.forEach((row, i) => {
        const actual = scans[i] as unknown;
        const at = `${query}.scans[${i}]`;
        assertStringObject(actual, contract.row, at);
        assert.equal(typeof actual.createdAt, 'string', `${at}: freshly seeded row has a timestamp`);
        for (const [key, value] of Object.entries(row)) {
          assert.equal(actual[key], value, `${at}.${key}`);
        }
      });

      return nextCursor;
    };

    assertStringObject(newer, contract.row, 'fixture projection without optional createdAt');
    assert.equal(await assertPage(emptyCookie, 'limit=50', []), null);
    assert.equal(await assertPage(aliceCookie, 'limit=50', [newer, older]), null);
    const firstQuery = `limit=${contract.minimum}`;
    const cursor = await assertPage(aliceCookie, firstQuery, [newer]);
    assert.ok(typeof cursor === 'string');
    assertString(cursor, contract.cursor, 'continuation input cursor');
    assert.equal(
      await assertPage(aliceCookie, `${firstQuery}&cursor=${encodeURIComponent(cursor)}`, [older]),
      null,
    );
    assert.equal(await assertPage(bobCookie, 'limit=50', [other]), null);
    assert.equal(await assertPage(aliceCookie, `limit=${contract.maximum}`, [newer, older]), null);

    for (const query of [
      `limit=${contract.minimum - 1}`,
      `limit=${contract.maximum + 1}`,
      `${firstQuery}&cursor=invalid`,
    ]) {
      const body = await request(aliceCookie, query, 400);
      assertStringObject(body, contract.paginationError, query);
    }
  },
);
