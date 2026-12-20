// Inert synthetic data adapted from frontend-review-chat.mjs, frontend-review.report.spec.ts
// and tests-vite/ui/scans/reportPaging.test.tsx. No server/provider/session imports.
import assert from 'node:assert/strict';

export const scanId = '00000000-0000-4000-8000-000000000039';
export const owner = 'release-final-ux-synthetic';
export const rootPath = `/api/v1/browser/scans/${scanId}`;
export const reportPath = `/scans/${scanId}`;
const checkedAt = '2026-10-08T12:00:00.000Z';
const digest = `sha256:${'a'.repeat(64)}`;
const image = `registry-1.docker.io/library/alpine@${digest}`;
export const binding = { scanId, digest, platform: 'linux/amd64', reportVersion: 'b'.repeat(64) };
const coverage = (check, total) => ({
  check,
  coverage: 'image',
  outcome: 'checked',
  scannerVersion: 'synthetic',
  checkedAt,
  ...(check === 'sbom' ? { componentCount: total } : { findingCount: total }),
  ...(check === 'secret' ? { errorCode: null } : {}),
});
export const status = {
  scanId,
  digest,
  imageReference: image,
  platform: 'linux/amd64',
  state: 'completed',
  checks: ['secret', 'sbom', 'vuln'],
  perCheck: { secret: coverage('secret', 1), sbom: coverage('sbom', 2), vuln: coverage('vuln', 14) },
  result: null,
};
const secret = {
  findingId: 'secret-0-1',
  ruleId: 'rule-0000000000000000',
  line: 1,
  evidenceRef: 'result-0-secret-1',
};
const components = [0, 1].map((index) => ({
  ecosystem: 'apk',
  name: `synthetic-inventory-${index}`,
  version: '1.0',
}));
const findings = Array.from({ length: 14 }, (_, index) => ({
  findingId: `review-${index}`,
  cveId: `CVE-2026-${1000 + index}`,
  ecosystem: 'apk',
  packageName: `synthetic-package-${index}`,
  installedVersion: '1.0',
  fixedVersion: '9.0',
  severity: 'HIGH',
}));
const cursor = (offset) =>
  Buffer.from(JSON.stringify({ v: 1, q: 'c'.repeat(64), r: 'd'.repeat(64), o: offset })).toString(
    'base64url',
  );
export function dataset(kind, url) {
  const limit = Number(url.searchParams.get('limit') ?? 100);
  const encoded = url.searchParams.get('cursor');
  const offset = encoded ? JSON.parse(Buffer.from(encoded, 'base64url').toString()).o : 0;
  assert(Number.isInteger(offset) && offset >= 0 && offset < 1000);
  const all = kind === 'vuln' ? findings : kind === 'sbom' ? components : [secret];
  const rows = all.slice(offset, offset + limit);
  const nextCursor = offset + rows.length < all.length ? cursor(offset + rows.length) : null;
  const reportView = url.searchParams.get('view') === 'report-v1';
  const page = {
    version: 1,
    limit,
    offset,
    returnedCount: rows.length,
    totalCount: all.length,
    matchedCount: all.length,
    sort: url.searchParams.get('sort'),
    filters:
      kind === 'vuln'
        ? { severity: null }
        : kind === 'sbom'
          ? { ecosystem: null, name: null }
          : { ruleId: null, linePresence: null },
  };
  const base = {
    outcome: 'checked',
    coverage: 'image',
    image,
    platform: 'linux/amd64',
    scannerVersion: 'synthetic',
    checkedAt,
  };
  const payload =
    kind === 'results'
      ? { findings: rows, coverage: status.perCheck.secret }
      : kind === 'sbom'
        ? { ...base, componentCount: 2, components: rows, os: { name: 'alpine', version: '3.21' } }
        : { ...base, findingCount: 14, findings: rows };

  return {
    ...payload,
    nextCursor: reportView ? nextCursor : nextCursor ? offset + rows.length : null,
    ...(reportView ? { page } : {}),
  };
}
const epoch = '00000000-0000-4000-8000-000000000001';
export const contextFor = (empty) => ({
  ...binding,
  epoch,
  revision: empty ? 0 : 10,
  enabled: true,
  pending: false,
  policyVersion: 'c'.repeat(64),
  limits: { questionBytes: 2048, bodyBytes: 8192 },
  deliveryMode: 'completed-response',
  disclosure: {
    provider: 'OpenRouter',
    model: 'apodex/apodex-1.1-mini:free',
    providers: ['novita/bf16'],
    region: 'global',
    retention: 'no-storage',
    operatorApprovedRouting: true,
    providerComplianceNotProvenByDeclaration: true,
    requestBudgetUsd: 0,
    freeOnly: true,
    maxPrice: { prompt: 0, completion: 0, request: 0 },
    data: 'Sanitized scanner findings and coverage; no raw evidence or credentials.',
    sentData:
      'Cleaned question, all user history/accepted decisions and selected findings with complete coverage.',
    localRetention:
      'Durable owner+scan history until separately authorized operator lifecycle; capacity can refuse; context cache only, not output cache.',
  },
});
export const historyFor = (empty) => ({
  ...binding,
  epoch,
  revision: empty ? 0 : 10,
  pending: null,
  decisions: [],
  retention:
    'Confirmed history persists until separately authorized operator lifecycle; no automatic expiry or reset.',
  turns: empty
    ? []
    : Array.from({ length: 5 }, (_, index) => ({
        id: `00000000-0000-4000-8000-${String(index + 10).padStart(12, '0')}`,
        mutationId: `00000000-0000-4000-8000-${String(index + 20).padStart(12, '0')}`,
        state: 'completed',
        question: `Что проверить в образе: пример ${index + 1}?`,
        report: binding,
        createdAt: 0,
        reply: {
          ...binding,
          kind: 'hypothesis',
          text:
            `**Синтетический ответ ${index + 1}**\n\n- Пересоберите образ\n- Проверьте источники\n\n| Пакет | Состояние |\n| --- | --- |\n| библиотека | требуется проверка |\n\n` +
            '```text\nпример --проверка\n```\n\n' +
            'Проверка сохранённого отчёта без новой генерации. '.repeat(8),
          sources: [{ ...binding, finding: { check: 'secret', ...secret, severity: 'UNKNOWN' } }],
        },
      })),
});
export const usage = {
  ...binding,
  integrationEnabled: true,
  quotaEnabled: true,
  available: false,
  reason: 'unavailable',
};
export const disabledSummary = { ...binding, enabled: false, policyVersion: null, disclosure: null };

export async function validateFixtures(server) {
  const chat = await server.ssrLoadModule('/src/shared/api/scans/llmChatContract.ts');
  const wire = await server.ssrLoadModule('/src/shared/api/scans/scanTransport.ts');
  const usageContract = await server.ssrLoadModule('/src/shared/api/scans/llmUsageClient.ts');
  for (const empty of [false, true]) {
    chat.chatContextSchema.parse(contextFor(empty));
    chat.chatHistorySchema.parse(historyFor(empty));
  }
  usageContract.usageSchema.parse(usage);
  wire.parseCurrentStatus(status);
  for (const kind of ['vuln', 'sbom', 'results']) {
    const sort = kind === 'vuln' ? 'severity:desc' : kind === 'sbom' ? 'name:asc' : 'ruleId:asc';
    const limit = kind === 'vuln' ? 7 : 25;
    const parse =
      kind === 'vuln'
        ? wire.parseCurrentVuln
        : kind === 'sbom'
          ? wire.parseCurrentSbom
          : wire.parseCurrentResults;
    for (const offset of kind === 'vuln' ? [0, 7] : [0]) {
      const url = new URL(`http://fixture.invalid/${kind}?view=report-v1&limit=${limit}&sort=${sort}`);

      if (offset) {
        url.searchParams.set('cursor', cursor(offset));
      }

      parse(
        dataset(kind, url),
        { view: 'report-v1', limit, sort },
        url.searchParams.get('cursor') ?? undefined,
      );
    }
    parse(dataset(kind, new URL(`http://fixture.invalid/${kind}`)));
  }

  return 'Current production chat/history/usage/status and report-v1 parsers accepted fixtures before browser execution.';
}
