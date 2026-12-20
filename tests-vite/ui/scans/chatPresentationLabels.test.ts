import { expect, it } from 'vitest';
import {
  chatPresentation,
  readinessMessages,
  type ChatSnapshot,
} from '@/features/report-chat/model/chatPresentation';
import {
  chatReadinessSchema,
  type ChatContext,
  type ChatReadiness,
} from '@/shared/api/scans/llmChatContract';
import {
  MODULEAPI_COST_BASIS,
  MODULEAPI_MODEL,
  moduleApiDisclosureSchema,
  openAiDisclosureSchema,
} from '@/shared/api/scans/llmPublicContract';
import { binding, context, history } from './llmChatFixtures';
import { lifetimeContext } from './lifetimeBudgetFixtures';
import { moduleApiReadinessWire } from './moduleapiReadinessFixture';

const openAiContext: ChatContext = {
  ...context,
  disclosure: {
    ...openAiDisclosureSchema.parse(lifetimeContext.disclosure),
    sentData: context.disclosure!.sentData,
    localRetention: context.disclosure!.localRetention,
  },
};
const moduleApiContext: ChatContext = {
  ...context,
  disclosure: {
    ...moduleApiDisclosureSchema.options[1].parse({
      ...lifetimeContext.disclosure,
      provider: 'ModuleAPI',
      model: MODULEAPI_MODEL,
      costBasis: MODULEAPI_COST_BASIS,
      retention: 'unknown',
      tariffVerified: false,
    }),
    sentData: context.disclosure!.sentData,
    localRetention: context.disclosure!.localRetention,
  },
};
const profiles = [
  { name: 'OpenRouter', policy: context, paid: false },
  { name: 'OpenAI', policy: openAiContext, paid: true },
  { name: 'ModuleAPI', policy: moduleApiContext, paid: true },
];
const financialCopy = /платн|бесплатн|стоимост|бюджет|микро-USD|токен/i;
function presentation(policy: ChatContext, readiness: ChatReadiness | null = null, publicReport = false) {
  const snapshot: ChatSnapshot = { context: policy, history, usage: null, sources: [] };

  return chatPresentation({
    snapshot,
    question: 'Что проверить?',
    decision: '',
    pending: false,
    operation: 'chat',
    publicReport,
    readiness,
    message: '',
  });
}

it.each(profiles)(
  'uses neutral send copy without changing $name policy classification or readiness admission',
  ({ policy, paid }) => {
    const before = structuredClone(policy);
    const result = presentation(policy);
    expect(result.sendLabel).toBe('Отправить вопрос');
    expect(result.sendLabel).not.toMatch(financialCopy);
    expect(result.paid).toBe(paid);
    expect(result.needsReadiness).toBe(paid);
    expect(result.generationAllowed).toBe(!paid);
    expect(result.context).toBe(policy);
    expect(policy).toEqual(before);
  },
);

it.each(profiles)(
  'keeps unavailable readiness blocking generation for a public $name report',
  ({ policy, paid }) => {
    const result = presentation(policy, null, true);
    expect(result.paid).toBe(paid);
    expect(result.needsReadiness).toBe(true);
    expect(result.generationAllowed).toBe(false);
    expect(result.connection).toBe('Не удалось проверить готовность чата. Обновите историю позже.');
  },
);

it('uses a neutral accounting error while retaining the actual readiness blocker', () => {
  const readiness = chatReadinessSchema.parse({
    ...binding,
    ...moduleApiReadinessWire({ accounting: false }),
  });
  const before = structuredClone(readiness);
  expect(readiness.blockers).toEqual(['accounting-configuration-required']);
  const result = presentation(moduleApiContext, readiness);
  expect(readinessMessages['accounting-configuration-required']).toBe(
    'Ассистент временно недоступен. Обратитесь к оператору.',
  );
  expect(result.connection).toBe(readinessMessages['accounting-configuration-required']);
  expect(result.connection).not.toMatch(financialCopy);
  expect(result.paid).toBe(true);
  expect(result.needsReadiness).toBe(true);
  expect(result.generationAllowed).toBe(false);
  expect(readiness).toEqual(before);
});

it('keeps generation gated by enabled context even with locally ready settings', () => {
  const readiness = chatReadinessSchema.parse({ ...binding, ...moduleApiReadinessWire() });
  expect(readiness.localReady).toBe(true);
  expect(presentation(moduleApiContext, readiness).generationAllowed).toBe(true);
  expect(presentation({ ...moduleApiContext, enabled: false }, readiness).generationAllowed).toBe(false);
});

it('retains the unavailable label when no provider is configured', () => {
  const result = presentation({ ...context, enabled: false, disclosure: null, policyVersion: null });
  expect(result.sendLabel).toBe('Отправка недоступна');
  expect(result.paid).toBe(false);
  expect(result.generationAllowed).toBe(false);
});
