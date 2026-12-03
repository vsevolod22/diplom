import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { PaidProviderDisclosure } from '@/features/report-summary/disclosure';
import { PaidProviderDisclosureContent } from '@/features/report-summary/ui/PaidProviderDisclosure/PaidProviderDisclosure';
import {
  MODULEAPI_COST_BASIS,
  MODULEAPI_MODEL,
  moduleApiDisclosureSchema,
} from '@/shared/api/scans/llmPublicContract';
import { lifetimeContext } from './lifetimeBudgetFixtures';

const base = lifetimeContext.disclosure;
if (base?.provider !== 'OpenAI' || base.monetaryLimit !== 'uncapped')
  throw new Error('Expected uncapped disclosure');

afterEach(cleanup);

it.each([false, true])(
  'retains concise privacy and provider-specific consent without cost UI, chat=%s',
  (chat) => {
    const view = render(
      chat ? <PaidProviderDisclosureContent disclosure={base} chat /> : <PaidProviderDisclosure disclosure={base} />,
    );
    expect(screen.getByText(/Внешнему провайдеру передаются очищенные находки/)).toBeVisible();
    expect(screen.getByText(/ZDR не подтверждён/)).toBeVisible();
    expect(screen.getByText(/провайдера и версии условий/)).toBeVisible();
    expect(view.container).not.toHaveTextContent(/платн|бесплат|стоим|бюджет|микро-USD|\$/i);
    expect(screen.queryByText('Стоимость и ограничения')).not.toBeInTheDocument();
    expect(view.container.textContent?.includes('история пользовательских сообщений')).toBe(chat);
  },
);

it.each([1, 5_000_000, 10_000_000, 1_000_000_000])(
  'does not leak declared limit %i into report or chat',
  (limit) => {
    const view = render(<PaidProviderDisclosure disclosure={{ ...base, lifetimeUserCostMicros: limit }} />);
    expect(view.container).not.toHaveTextContent(/\$|лимит|остаток|стоим/i);
  },
);

it('keeps legacy and capped contracts display-compatible without inventing free or unlimited usage', () => {
  const legacy = { ...base };
  delete legacy.lifetimeUserCostMicros;
  const view = render(<PaidProviderDisclosure disclosure={legacy} />);
  expect(view.container).not.toHaveTextContent(/бесплат|без лимит|\$/i);
  view.rerender(
    <PaidProviderDisclosure
      disclosure={{
        ...base,
        monetaryLimit: 'capped',
        requestBudgetMicros: 10000,
        userBudgetMicros: 100000,
        scanBudgetMicros: 50000,
      }}
    />,
  );
  expect(view.container).not.toHaveTextContent(/10000|стоим|бюджет|\$/i);
});

it('retains unknown ModuleAPI retention and no direct-OpenAI equivalence claim', () => {
  const disclosure = moduleApiDisclosureSchema.options[1].parse({
    ...base,
    provider: 'ModuleAPI',
    model: MODULEAPI_MODEL,
    costBasis: MODULEAPI_COST_BASIS,
    retention: 'unknown',
    tariffVerified: false,
  });
  const view = render(<PaidProviderDisclosureContent disclosure={disclosure} chat />);
  expect(screen.getByText(/Условия хранения и использования данных для обучения неизвестны/)).toBeVisible();
  expect(screen.getByText(/не гарантирует эквивалентности прямому OpenAI/)).toBeVisible();
  expect(view.container).not.toHaveTextContent(/платн|бесплат|стоим|бюджет|\$/i);
});
