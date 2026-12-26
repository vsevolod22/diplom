import { expect, test, type Locator } from '@playwright/test';
import type { ChatConsent } from '../src/shared/api/auth/chatConsent';
import type { ChatContext, ChatHistory, ChatReadiness } from '../src/shared/api/scans/llmChatContract';
import {
  MODULEAPI_COST_BASIS,
  MODULEAPI_LUNA_MODEL,
  MODULEAPI_MODEL,
} from '../src/shared/api/scans/llmPublicContract';
import { meta, scanId, status, vulnRows, vulnWire } from '../tests-vite/ui/scans/reportViewSynthetic';

const reportPath = `/scans/${scanId}`;
const reportApi = `/api/v1/browser${reportPath}`;
const consentApi = '/api/v1/auth/chat-consent';
const chatApi = `${reportApi}/llm/chat`;
const owner = { id: 'chat-consent-fixture', email: 'chat-consent@example.invalid' };
const originalPolicyVersion = 'c'.repeat(64);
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
const chatContext = {
  ...binding,
  epoch: history.epoch,
  revision: history.revision,
  enabled: true,
  policyVersion: originalPolicyVersion,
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
} satisfies ChatContext;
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

const moduleApiDisclosure: ChatContext['disclosure'] = {
  provider: 'ModuleAPI',
  model: MODULEAPI_MODEL,
  monetaryLimit: 'uncapped',
  lifetimeUserCostMicros: 5000000,
  requestBudgetMicros: null,
  userBudgetMicros: null,
  scanBudgetMicros: null,
  retention: 'unknown',
  operatorApprovedRouting: true,
  providerComplianceNotProvenByDeclaration: true,
  zeroDataRetentionVerified: false,
  tariffVerified: false,
  costBasis: MODULEAPI_COST_BASIS,
  estimatedPrice: { unit: 'microUSD-per-million-tokens', input: 750000, output: 4500000 },
  data: chatContext.disclosure.data,
  sentData: chatContext.disclosure.sentData,
  localRetention: chatContext.disclosure.localRetention,
};
const moduleApiReadiness = {
  ...readiness,
  credential: 'environment-valid',
  accounting: 'configured',
  costBasis: MODULEAPI_COST_BASIS,
  provider: {
    name: 'ModuleAPI',
    model: MODULEAPI_MODEL,
    status: 'configured-unprobed',
    liveVerified: false,
    retention: 'unknown',
    operatorApprovedRouting: true,
    zeroDataRetentionVerified: false,
    tariffVerified: false,
  },
  setupAction: 'operator-server-environment-configuration',
} satisfies ChatReadiness;

async function expectCompactComposer(form: Locator, draft: Locator, send: Locator) {
  await expect(form).not.toContainText(
    /Согласие сохранено|Управлять согласием|Цена вопроса|Доступно по общему лимиту/,
  );
  await expect(form.locator('#scan-chat-send-help')).toHaveCount(0);
  for (const control of [draft, send]) {
    await expect(control).toHaveAccessibleDescription(/Shift\+Enter/);
    const missing = await control.evaluate((element) => {
      const refs = element.getAttribute('aria-describedby')?.trim().split(/\s+/) ?? [];

      return refs.filter((id) => !document.getElementById(id));
    });
    expect(missing).toEqual([]);
  }
}

// One checked finding is enough for both report-v1 and the chat's whole-report source read.
const findings = vulnRows.slice(0, 1);
const scan = {
  ...status,
  result: null,
  checks: ['vuln'],
  perCheck: { vuln: { ...status.perCheck?.vuln, findingCount: findings.length } },
};

for (const paidModel of [null, MODULEAPI_MODEL, MODULEAPI_LUNA_MODEL] as const) {
  test(`ordinary report chat (${paidModel ? `ModuleAPI ${paidModel}` : 'OpenRouter'}) confirms the first send once and fences the grant revision`, async ({
    baseURL,
    context,
    page,
  }) => {
    const origin = new URL(baseURL ?? '').origin;
    expect(origin).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/);
    const luna = paidModel === MODULEAPI_LUNA_MODEL;
    const policyVersion = luna ? 'e'.repeat(64) : originalPolicyVersion;
    const blocked: string[] = [];
    const consentReads: ChatConsent[] = [];
    let historyReads = 0;
    let holdReadiness: Promise<void> | undefined;
    let holdPost: Promise<void> | undefined;
    const grants: unknown[] = [];
    const chatPosts: unknown[] = [];
    const oldGrantRevision = luna ? 'f'.repeat(32) : null;
    let saved: ChatConsent = {
      subject: owner.id,
      policyVersion: luna ? originalPolicyVersion : null,
      revision: oldGrantRevision,
    };

    if (luna) {
      await page.setViewportSize({ width: 390, height: 844 });
    }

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

      if (url.origin !== origin) {
        return deny();
      }

      if (path === consentApi && !url.search && method === 'PUT') {
        const body = request.postDataJSON();
        grants.push(body);

        if (
          grants.length !== 1 ||
          body?.subject !== saved.subject ||
          body.policyVersion !== policyVersion ||
          body.revision !== saved.revision
        ) {
          return deny();
        }

        saved = { subject: owner.id, policyVersion, revision: firstRevision };

        return json(saved);
      }

      if (path === chatApi && !url.search && method === 'POST') {
        chatPosts.push(request.postDataJSON());
        await holdPost;

        // Observe the dispatch, but never run generation or simulate a provider reply.
        return json({ errorCode: 'LLM_CONSENT_REQUIRED' }, 403);
      }

      if (method !== 'GET') {
        return deny();
      }

      if (!/^\/api(?:\/|$)/.test(path)) {
        return route.continue();
      }

      if (path === '/api/v1/auth/me' && !url.search) {
        return json(owner);
      }

      if (path === '/api/v1/auth/report-preferences' && !url.search) {
        return json({ subject: owner.id, language: 'original', autoSummary: false, revision: null });
      }

      if (path === consentApi && !url.search) {
        consentReads.push(saved);

        return json(saved);
      }

      if (path === reportApi && !url.search) {
        return json(scan);
      }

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

      if (url.search) {
        return deny();
      }

      if (path === `${chatApi}/context`) {
        return json(
          paidModel
            ? {
                ...chatContext,
                policyVersion,
                disclosure: { ...moduleApiDisclosure, model: paidModel },
              }
            : chatContext,
        );
      }

      if (path === `${reportApi}/llm/history`) {
        historyReads++;

        return json(history);
      }

      if (path === `${reportApi}/llm/readiness`) {
        await holdReadiness;

        return json(
          paidModel
            ? {
                ...moduleApiReadiness,
                provider: { ...moduleApiReadiness.provider, model: paidModel },
              }
            : readiness,
        );
      }

      if (path === `${chatApi}/usage`) {
        return json({ ...binding, available: false, admission: { status: 'unavailable' } });
      }

      if (path === `${reportApi}/llm/context`) {
        return json({ errorCode: 'LLM_DISABLED' }, 503);
      }

      return deny();
    });

    const tabs = page.getByRole('tablist', { name: 'Разделы отчёта' });
    const findingsTab = tabs.getByRole('tab', { name: 'Находки и исправления', exact: true });
    const coverageTab = tabs.getByRole('tab', { name: 'Что проверено', exact: true });
    const chatLink = page.getByRole('link', { name: 'Задать вопрос', exact: true });
    const chat = page.getByRole('dialog', { name: 'Ассистент отчёта' });
    const agreement = page.locator('a[href="/agreement#chat"]');
    const terms = page.getByRole('dialog').or(page.getByRole('alertdialog')).filter({ has: agreement });
    const grant = terms.getByRole('button', { name: /отправить/i });
    const send = chat.getByRole('button', { name: 'Отправить вопрос', exact: true });
    const draft = chat.getByRole('textbox', { name: 'Вопрос чату', exact: true });
    const form = chat.getByRole('form', { name: 'Отправка вопроса по отчёту' });
    const expectLockedDraft = async () => {
      // BlockNote retains its document and undo stack while the question is shown in the thread.
      const locked = form.locator('[data-sending] [role="textbox"][aria-label="Вопрос чату"]');
      await expect(draft).toHaveCount(0);
      await expect(locked).toHaveCSS('visibility', 'hidden');
      await expect(locked).toHaveAttribute('aria-disabled', 'true');
      await expect(locked).toHaveText(question);
    };

    await page.goto(reportPath);
    await expect(page).toHaveURL(`${origin}${reportPath}`);
    await expect(findingsTab).toHaveAttribute('aria-selected', 'true');
    await expect(chat).toHaveCount(0);
    await coverageTab.click();
    await expect(page).toHaveURL(`${reportPath}#scan-tab-coverage`);
    await expect(chatLink).toHaveAttribute('href', '#scan-report-chat');
    await chatLink.click();
    await expect(draft).toBeVisible();
    await expect(chat.getByRole('checkbox')).toHaveCount(0);
    await expect(terms).toHaveCount(0);
    await expect(coverageTab).toHaveAttribute('aria-selected', 'true');
    await expect(page).toHaveURL(`${reportPath}#scan-tab-coverage`);
    await draft.fill(question);
    await expect(send).toBeEnabled();
    await draft.press('Enter');
    await expect(terms).toBeVisible();
    await expect(agreement).toBeVisible();
    await expect(grant).toBeEnabled();
    expect(
      await terms.evaluate((element) => {
        const box = element.getBoundingClientRect();

        return (
          element.contains(document.activeElement) &&
          box.left >= 0 &&
          box.right <= innerWidth &&
          box.top >= 0 &&
          box.bottom <= innerHeight
        );
      }),
    ).toBe(true);
    await page.keyboard.press('Escape');
    await expect(terms).toHaveCount(0);
    expect(grants).toEqual([]);
    expect(chatPosts).toEqual([]);
    await expect(draft).toHaveText(question);
    await draft.focus();
    await page.keyboard.press('Tab');
    await expect(send).toBeFocused();
    await expect(send).toHaveCSS('outline-style', 'solid');
    await expect(send).toHaveCSS('outline-width', '2px');

    const readsBeforeTabSwitch = { consent: consentReads.length, history: historyReads };
    await chat.getByRole('button', { name: 'Свернуть чат', exact: true }).click();
    await expect(chatLink).toBeFocused();
    await expect(chat).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Отправить вопрос', exact: true })).toHaveCount(0);
    await findingsTab.click();
    await expect(findingsTab).toHaveAttribute('aria-selected', 'true');
    await chatLink.click();
    await expect(draft).toHaveText(question);
    await expect(send).toBeEnabled();
    await expect(page).toHaveURL(`${reportPath}#scan-tab-findings`);
    expect({ consent: consentReads.length, history: historyReads }).toEqual(readsBeforeTabSwitch);
    expect(grants).toEqual([]);
    expect(chatPosts).toEqual([]);

    await send.click();
    await expect(terms).toBeVisible();
    expect(grants).toEqual([]);
    expect(chatPosts).toEqual([]);
    await grant.click();
    await expect(terms).toHaveCount(0);
    const expectedGrant = { subject: owner.id, policyVersion, revision: oldGrantRevision };
    await expect
      .poll(() => chatPosts)
      .toEqual([
        expect.objectContaining({
          question: expect.stringMatching(/^Что проверить дальше\?\n?$/),
          consent: { accepted: true, policyVersion, grantRevision: firstRevision },
        }),
      ]);
    expect(grants).toEqual([expectedGrant]);
    await expect(draft).toHaveText(question);
    const readsBeforeReload = consentReads.length;
    await page.reload();
    await expect(findingsTab).toHaveAttribute('aria-selected', 'true');
    await expect(chat).toHaveCount(0);
    await chatLink.click();
    const suggestions = chat.getByRole('group', { name: 'Подготовить вопрос без отправки' });
    await suggestions.getByRole('button').first().click();
    await expect(suggestions).toHaveCount(0);
    await expect(chat).toBeVisible();
    await expect(draft).toBeFocused();
    await expect(draft).not.toHaveText('');
    expect(chatPosts).toHaveLength(1);
    // Replace the suggestion through BlockNote's own selection before typing a new question.
    await draft.press('ControlOrMeta+a');
    await draft.press('Backspace');
    await expect(draft).toHaveText('');
    await expect(send).toBeDisabled();
    await page.keyboard.insertText(question);
    await expect(draft).toHaveText(question);
    await expect(send).toBeEnabled();
    await expect(terms).toHaveCount(0);
    await expectCompactComposer(form, draft, send);
    expect(consentReads.slice(readsBeforeReload)).toContainEqual({
      ...expectedGrant,
      revision: firstRevision,
    });
    expect(grants).toEqual([expectedGrant]);
    expect(chatPosts).toHaveLength(1);
    // Change only the server-side grant revision after the page confirmed the first one.
    saved = { ...saved, revision: currentRevision };
    const outgoing = chat.getByRole('article', { name: 'Текущий вопрос' });
    const sendStatus = outgoing.getByRole('status');
    const typingDots = sendStatus.locator('.cs-typing-indicator__dot');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const preflight = Promise.withResolvers<void>();
    holdReadiness = preflight.promise;
    try {
      await send.click();
      await expect(outgoing.getByText(question, { exact: true })).toBeVisible();
      await expect(sendStatus).toBeVisible();
      await expect(sendStatus).toHaveText('Проверяем доступ к чату…');
      await expect(typingDots).toHaveCount(3);
      await expect(typingDots.first()).toBeVisible();
      await expect(typingDots.first()).toHaveCSS('animation-name', 'none');
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await expect(typingDots.first()).not.toHaveCSS('animation-name', 'none');
      await expectLockedDraft();
      await expect(send).toBeDisabled();
      expect(chatPosts).toHaveLength(1);
    } finally {
      holdReadiness = undefined;
      preflight.resolve();
    }
    const errorToasts = page.locator(
      '[data-sonner-toast][data-type="error"][data-removed="false"] [data-title]',
    );
    const expectSendError = async (message: string) => {
      const notice = errorToasts.filter({ hasText: message });
      await expect(notice).toBeVisible();
      await expect(notice).toHaveText(message);
      await expect(chat.getByText(message, { exact: true })).toHaveCount(0);
    };
    await expectSendError('Согласие изменилось. Вопрос не отправлен.');
    await expect(outgoing).toHaveCount(0);
    await expect(draft).toHaveText(question);
    await expect(send).toBeEnabled();
    expect(chatPosts).toHaveLength(1);

    const dispatched = Promise.withResolvers<void>();
    holdPost = dispatched.promise;
    try {
      await send.click();
      await expect.poll(() => chatPosts.length).toBe(2);
      await expect(outgoing.getByText(question, { exact: true })).toBeVisible();
      await expect(sendStatus).toBeVisible();
      await expect(sendStatus.getByText('ИИ готовит ответ', { exact: true })).toBeVisible();
      await expect(sendStatus).not.toContainText(/расход|стоимость/i);
      await expect(typingDots.first()).not.toHaveCSS('animation-name', 'none');
      const order = await outgoing.evaluate((article) => {
        const question = article.querySelector('.cs-message--outgoing');
        const status = article.querySelector('[role="status"]');

        return (
          !!question &&
          !!status &&
          !!(question.compareDocumentPosition(status) & Node.DOCUMENT_POSITION_FOLLOWING)
        );
      });
      expect(order).toBe(true);
      await expect(form.locator('#scan-chat-connection')).toHaveText('');
      await expectLockedDraft();
      await expect(send).toBeDisabled();
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await expect(typingDots.first()).toHaveCSS('animation-name', 'none');
    } finally {
      holdPost = undefined;
      dispatched.resolve();
    }
    await expectSendError('Нужно подтвердить согласие заново.');
    await expect(chat.getByRole('button', { name: 'Повторить загрузку' })).toBeVisible();
    await expect(outgoing).toHaveCount(0);
    await expect(draft).toHaveText(question);
    expect(chatPosts.slice(1)).toEqual([
      expect.objectContaining({
        question: expect.stringMatching(/^Что проверить дальше\?\n?$/),
        consent: { accepted: true, policyVersion, grantRevision: currentRevision },
      }),
    ]);
    expect(grants).toEqual([expectedGrant]);
    expect(blocked).toEqual([]);
  });
}
