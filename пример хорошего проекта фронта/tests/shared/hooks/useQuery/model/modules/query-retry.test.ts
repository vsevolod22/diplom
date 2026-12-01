import {
  getInitialQueryRetryCount,
  getQueryRetryDelay,
} from '@/shared/hooks/useQuery/model/modules/query-retry';

describe('query retry helpers', () => {
  it('normalizes retry option into retry count', () => {
    expect(getInitialQueryRetryCount(undefined)).toBe(0);
    expect(getInitialQueryRetryCount(false)).toBe(0);
    expect(getInitialQueryRetryCount(true)).toBe(1);
    expect(getInitialQueryRetryCount(3)).toBe(3);
  });

  it('returns static retry delay number', () => {
    const delay = getQueryRetryDelay(250, 2, new Error('network'));

    expect(delay).toBe(250);
  });

  it('invokes retry delay factory with current retry and error', () => {
    const error = new Error('timeout');
    const retryDelayFactory = jest.fn((retry: number, err: Error) => {
      if (err === error && retry === 1) {
        return 500;
      }

      return 0;
    });

    const delay = getQueryRetryDelay(retryDelayFactory, 1, error);

    expect(delay).toBe(500);
    expect(retryDelayFactory).toHaveBeenCalledTimes(1);
    expect(retryDelayFactory).toHaveBeenCalledWith(1, error);
  });
});
