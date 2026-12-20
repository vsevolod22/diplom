import assert from 'node:assert/strict';
import test from 'node:test';
import { estimateOpenAiCost, observeOpenAiUsage, openAiReserve } from '../openai-usage.js';
import { makeOpenAiPolicy } from './openai-core.fixture.js';

const source = 'server-estimated-configured-rates-not-invoice';
test('configured integer rates use one total BigInt ceiling, no cached discount, estimates never pretend to be provider invoice/cost receipts', () => {
  const policy = makeOpenAiPolicy({ inputPriceMicrosPerMillion: 1, outputPriceMicrosPerMillion: 1 });
  for (const [input, output, expected] of [
    [0, 0, 0],
    [1, 0, 1],
    [0, 1, 1],
    [1, 1, 1],
    [499999, 500001, 1],
    [500000, 500001, 2],
  ]) {
    assert.equal(estimateOpenAiCost(input, output, policy), expected);
  }
  for (const invalid of [-1, NaN, Infinity, 1.5, 1048577, '1']) {
    assert.throws(() => estimateOpenAiCost(invalid as number, 0, policy));
  }
  const paid = makeOpenAiPolicy(),
    reserve = openAiReserve(100, paid);
  const observation = observeOpenAiUsage(
    {
      prompt_tokens: 20,
      completion_tokens: 10,
      total_tokens: 30,
      prompt_tokens_details: { cached_tokens: 20, audio_tokens: 0 },
      completion_tokens_details: {
        reasoning_tokens: 10,
        audio_tokens: 0,
        accepted_prediction_tokens: 0,
        rejected_prediction_tokens: 0,
      },
    },
    reserve,
    paid,
  );
  assert.deepEqual(observation, { normal: true, input: 20, output: 10, costMicros: 40, source });
  assert.ok(Object.isFrozen(observation));
});

test('unknown/missing/inconsistent usage is abnormal with no fabricated zero estimate; exact positive input with completion0 is paid', () => {
  const policy = makeOpenAiPolicy(),
    reserve = openAiReserve(100, policy);
  for (const value of [
    null,
    undefined,
    {},
    [],
    { prompt_tokens: 20 },
    { prompt_tokens: '20', completion_tokens: 10, total_tokens: 30 },
    { prompt_tokens: 20, completion_tokens: 10, total_tokens: 31 },
    { prompt_tokens: -1, completion_tokens: 1, total_tokens: 0 },
    { prompt_tokens: NaN, completion_tokens: 10, total_tokens: 30 },
  ]) {
    assert.deepEqual(observeOpenAiUsage(value, reserve, policy), { normal: false, source });
  }
  assert.deepEqual(
    observeOpenAiUsage({ prompt_tokens: 20, completion_tokens: 0, total_tokens: 20 }, reserve, policy),
    { normal: true, input: 20, output: 0, costMicros: 20, source },
  );
});

test('usage details, reservation input/output/cost and configured budget are strict, never normal overrun or foreign provider cost', () => {
  const policy = makeOpenAiPolicy(),
    reserve = openAiReserve(100, policy),
    usage = { prompt_tokens: 20, completion_tokens: 10, total_tokens: 30 };
  for (const patch of [
    { cost: 0 },
    { provider: 'OpenRouter' },
    { prompt_tokens_details: { cached_tokens: 21 } },
    { prompt_tokens_details: { audio_tokens: 1 } },
    { completion_tokens_details: { reasoning_tokens: 11 } },
    { completion_tokens_details: { accepted_prediction_tokens: 1 } },
    { completion_tokens_details: { extra: 0 } },
    { prompt_tokens_details: { cached_tokens: -1 } },
  ]) {
    const result = observeOpenAiUsage({ ...usage, ...patch }, reserve, policy);
    assert.equal(result.normal, false);
    assert.equal(result.costMicros, 40);
    assert.equal(result.source, source);
  }
  assert.equal(
    observeOpenAiUsage({ prompt_tokens: 101, completion_tokens: 0, total_tokens: 101 }, reserve, policy)
      .normal,
    false,
  );
  assert.equal(
    observeOpenAiUsage({ prompt_tokens: 20, completion_tokens: 257, total_tokens: 277 }, reserve, policy)
      .normal,
    false,
  );
  assert.equal(observeOpenAiUsage(usage, { ...reserve, costMicros: 39 }, policy).normal, false);
  assert.throws(() => openAiReserve(0, policy));
  assert.throws(() => openAiReserve(65537, policy));
  assert.throws(() => openAiReserve(100, makeOpenAiPolicy({ requestBudgetMicros: 1 })));
});
