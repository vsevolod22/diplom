import { describe, expect, test } from '@jest/globals';
import { shouldRetryQuery } from '../../../src/shared/api/query-client';

describe('query-client retry policy', () => {
  test('does not retry unauthorized errors (401)', () => {
    expect(shouldRetryQuery(0, { status: 401 })).toBe(false);
    expect(shouldRetryQuery(1, { response: { status: 401 } })).toBe(false);
  });

  test('retries non-auth errors only once', () => {
    expect(shouldRetryQuery(0, { status: 500 })).toBe(true);
    expect(shouldRetryQuery(1, { status: 500 })).toBe(false);
  });

  test('keeps legacy single retry fallback for unknown errors', () => {
    expect(shouldRetryQuery(0, new Error('Network down'))).toBe(true);
    expect(shouldRetryQuery(1, new Error('Network down'))).toBe(false);
  });
});
