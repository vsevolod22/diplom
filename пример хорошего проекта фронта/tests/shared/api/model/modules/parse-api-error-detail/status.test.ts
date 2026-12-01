import { pickStatus } from '@/shared/api/model/modules/parse-api-error-detail/status';

describe('shared/api parse-api-error-detail status module', () => {
  it('picks top-level numeric and string status values', () => {
    expect(
      pickStatus({
        status: 401,
        response: {
          status: 500,
        },
      }),
    ).toBe(401);

    expect(
      pickStatus({
        statusCode: '422',
      }),
    ).toBe(422);
  });

  it('falls back to nested response/detail/cause statuses', () => {
    expect(
      pickStatus({
        response: {
          status: '403',
        },
      }),
    ).toBe(403);

    expect(
      pickStatus({
        detail: {
          status: 409,
        },
      }),
    ).toBe(409);

    expect(
      pickStatus({
        cause: {
          status: '429',
        },
      }),
    ).toBe(429);
  });

  it('returns undefined for unsupported status shape', () => {
    expect(
      pickStatus({
        status: 'not-a-number',
      }),
    ).toBeUndefined();
  });
});
