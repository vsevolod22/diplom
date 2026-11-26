import { expect, test } from '@playwright/test';
import type { ChatConsent } from '../src/shared/api/auth/chatConsent';
import type { ChatContext, ChatHistory, ChatReadiness } from '../src/shared/api/scans/llmChatContract';
import { meta, scanId, status, vulnRows, vulnWire } from '../tests-vite/ui/scans/reportViewSynthetic';

const origin = 'http://127.0.0.1:4178';
const reportPath = `/scans/${scanId}`;
const reportApi = `/api/v1/browser${reportPath}`;
const consentApi = '/api/v1/auth/chat-consent';
const chatApi = `${reportApi}/llm/chat`;
const owner = { id: 'chat-consent-fixture', email: 'chat-consent@example.invalid' };
const policyVersion = 'c'.repeat(64);
const firstRevision = 'a'.repeat(32);
const currentRevision = 'b'.repeat(32);
const question = 'Что проверить дальше?';
const binding = {
  scanId,
  digest: `sha256:${'a'.repeat(64)}`,
  platform: 'linux/amd64',
  reportVersion: 'd'.repeat(64),
} as const;
const model = 'dots-studio/dots-3-note-preview:free';
const endpoint = 'atlas-cloud/fp8';
const history: ChatHistory = {
  ...binding,
  epoch: '10000000-0000-4000-8000-000000000002',
  revision: 0,
  turns: [],
  decisions: [],
  pending: null,
  retention:
    'Confirmed history persists until separately authorized operator lifecycle; no automatic expiry or reset.',
};
const chatContext: ChatContext = {
  ...binding,
  epoch: history.epoch,
  revision: history.revision,
  enabled: true,
  policyVersion,
  requiresSavedConsent: true,
  pending: false,
  deliveryMode: 'completed-response',
  limits: { questionBytes: 2048, bodyBytes: 8192 },
  disclosure: {
    provider: 'OpenRouter',
    model,
    providers: [endpoint],
    region: 'global',
    retention: 'no-training',
    operatorApprovedRouting: true,
    providerComplianceNotProvenByDeclaration: true,
    requestBudgetUsd: 0,
    freeOnly: true,
    maxPrice: { prompt: 0, completion: 0, request: 0 },
    data: 'Sanitized scanner findings and coverage; no raw evidence or credentials.',
    sentData:
      'Cleaned question, all retained user questions and accepted decisions, cited sources including from earlier reports, selected prior assistant replies, and selected current findings with complete coverage.',
    localRetention:
      'Durable owner+scan history until separately authorized operator lifecycle; capacity can refuse; context cache only, not output cache.',
  },
};
const readiness: ChatReadiness = {
  ...binding,
  status: 'locally-configured',
  localReady: true,
  blockers: [],
  credential: 'metadata-valid',
  quota: 'available',
  history: 'available',
  provider: {
    status: 'catalog-listed-unprobed',
    model,
    endpoint,
    checkedOn: '2026-10-29',
    liveVerified: false,
    zdrListed: false,
    retention: 'no-training',
  },
  generationVerified: false,
  requiresConsent: true,
  acceptsCredentials: false,
  setupAction: 'operator-public-file-configuration',
};

// One checked finding is enough for both report-v1 and the chat's whole-report source read.
const findings = vulnRows.slice(0, 1);
const scan = {
  ...status,
  result: null,
  checks: ['vuln'],
  perCheck: { vuln: { ...status.perCheck?.vuln, findingCount: findings.length } },
};

test('ordinary report chat keeps consent separate from send and fences the grant revision', async ({
  baseURL,
  context,
  page,
}) => {
  expect(baseURL).toBe(origin);
  const blocked: string[] = [];
  const consentReads: ChatConsent[] = [];
  const grants: unknown[] = [];
  const chatPosts: unknown[] = [];
  let saved: ChatConsent = { subject: owner.id, policyVersion: null, revision: null };

  await context.routeWebSocket('**/*', (socket) => socket.close());
  await context.route('**/*', async (route) => {
    const request = route.request();
    const method = request.method();
    const url = new URL(request.url());
    const path = url.pathname;
    const json = (data: unknown, status = 200) => route.fulfill({ status, json: data });
    const deny = () => {
      blocked.push(`${method} ${url.origin === origin ? path : 'off-origin'}`);
      return route.abort();
    };
    if (url.origin !== origin) return deny();
    if (path === consentApi && !url.search && method === 'PUT') {
      const body = request.postDataJSON();
      grants.push(body);
      if (
        grants.length !== 1 ||
        body?.subject !== saved.subject ||
        body.policyVersion !== policyVersion ||
        body.revision !== saved.revision
      )
        return deny();
      saved = { subject: owner.id, policyVersion, revision: firstRevision };
      return json(saved);
    }
    if (path === chatApi && !url.search && method === 'POST') {
      chatPosts.push(request.postDataJSON());
      // Observe the dispatch, but never run generation or simulate a provider reply.
      return json({ errorCode: 'LLM_CONSENT_REQUIRED' }, 403);
    }
    if (method !== 'GET') return deny();
    if (!path.startsWith('/api/')) return route.continue();
    if (path === '/api/v1/auth/me' && !url.search) return json(owner);
    if (path === '/api/v1/auth/report-preferences' && !url.search) {
      return json({ subject: owner.id, language: 'original', autoSummary: false, revision: null });
    }
    if (path === consentApi && !url.search) {
      consentReads.push(saved);
      return json(saved);
    }
    if (path === reportApi && !url.search) return json(scan);
    if (path === `${reportApi}/vuln`) {
      const pageMeta =
        url.searchParams.get('view') === 'report-v1'
          ? meta({
              limit: Number(url.searchParams.get('limit')),
              returnedCount: findings.length,
              totalCount: findings.length,
              matchedCount: findings.length,
            })
          : undefined;
      return json(vulnWire({ findings, findingCount: findings.length, nextCursor: null, page: pageMeta }));
    }
    if (url.search) return deny();
    if (path === `${chatApi}/context`) return json(chatContext);
    if (path === `${reportApi}/llm/history`) return json(history);
    if (path === `${reportApi}/llm/readiness`) return json(readiness);
    if (path === `${chatApi}/usage`)
      return json({ ...binding, available: false, admission: { status: 'unavailable' } });
    if (path === `${reportApi}/llm/context`) return json({ errorCode: 'LLM_DISABLED' }, 503);
    return deny();
  });

  const launcher = page.getByRole('button', { name: 'Открыть чат по отчёту', exact: true });
  const chat = page.getByRole('dialog', { name: 'Ассистент отчёта' });
  const checkbox = chat.getByRole('checkbox', { name: 'Согласен на передачу данных для ответов чата' });
  const grant = chat.getByRole('button', { name: 'Сохранить согласие', exact: true });
  const send = chat.getByRole('button', { name: 'Отправить вопрос', exact: true });
  const draft = chat.getByRole('textbox', { name: 'Вопрос чату', exact: true });
  const savedHint = chat.getByText(/^Согласие сохранено ·/);

  await page.goto(reportPath);
  await expect(page).toHaveURL(`${origin}${reportPath}`);
  await launcher.click();
  await expect(checkbox).toBeVisible();
  await expect(checkbox).not.toBeChecked();
  await expect(grant).toBeDisabled();
  await draft.fill(question);
  await expect(send).toBeDisabled();
  await draft.press('Enter');
  await checkbox.check();
  await expect(grant).toBeEnabled();
  await expect(send).toBeDisabled();
  expect(grants).toEqual([]);
  expect(chatPosts).toEqual([]);

  await grant.click();
  await expect(savedHint).toBeVisible();
  await expect(draft).toHaveText(question);
  await expect(send).toBeEnabled();
  const expectedGrant = { subject: owner.id, policyVersion, revision: null };
  expect(grants).toEqual([expectedGrant]);
  expect(chatPosts).toEqual([]);

  const readsBeforeReload = consentReads.length;
  await page.reload();
  await launcher.click();
  await expect(savedHint).toBeVisible();
  await expect(checkbox).toHaveCount(0);
  expect(consentReads.slice(readsBeforeReload)).toContainEqual({ ...expectedGrant, revision: firstRevision });
  expect(grants).toEqual([expectedGrant]);
  expect(chatPosts).toEqual([]);

  await draft.fill(question);
  await expect(send).toBeEnabled();
  // Change only the server-side grant revision after the page confirmed the first one.
  saved = { ...saved, revision: currentRevision };
  await send.click();
  await expect(chat.getByRole('alert')).toHaveText(
    'Согласие изменилось. Отправьте сохранённый черновик заново.',
  );
  await expect(draft).toHaveText(question);
  await expect(send).toBeEnabled();
  expect(chatPosts).toEqual([]);

  await send.click();
  await expect(chat.getByRole('alert')).toHaveText(
    'Отправка не разрешена. Повторите загрузку, чтобы проверить доступ и согласие.',
  );
  expect(chatPosts).toEqual([
    expect.objectContaining({
      question: expect.stringMatching(/^Что проверить дальше\?\n?$/),
      consent: { accepted: true, policyVersion, grantRevision: currentRevision },
    }),
  ]);
  expect(grants).toEqual([expectedGrant]);
  expect(blocked).toEqual([]);
});
