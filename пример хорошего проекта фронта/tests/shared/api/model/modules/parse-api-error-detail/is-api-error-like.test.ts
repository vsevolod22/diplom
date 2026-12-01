import { isApiErrorLike } from '@/shared/api/model/modules/parse-api-error-detail/is-api-error-like';

describe('shared/api parse-api-error-detail is-api-error-like module', () => {
  it('returns true for records that match known api error shape', () => {
    expect(isApiErrorLike({ status: 500 })).toBe(true);
    expect(isApiErrorLike({ statusCode: '401' })).toBe(true);
    expect(isApiErrorLike({ response: {} })).toBe(true);
    expect(isApiErrorLike({ cause: {} })).toBe(true);
  });

  it('returns false for unknown values', () => {
    expect(isApiErrorLike(null)).toBe(false);
    expect(isApiErrorLike('error')).toBe(false);
    expect(isApiErrorLike({ foo: 'bar' })).toBe(false);
  });
});
