import { isApiErrorLike, parseApiErrorDetail } from '@/shared/api/parse-api-error-detail';

describe('parseApiErrorDetail', () => {
  it('returns detail/message for plain string error', () => {
    expect(parseApiErrorDetail('Request failed')).toEqual({
      detail: 'Request failed',
      message: 'Request failed',
    });
  });

  it('extracts status and detail from top-level fields', () => {
    expect(
      parseApiErrorDetail({
        status: 400,
        detail: 'Bad Request',
      }),
    ).toEqual({
      status: 400,
      detail: 'Bad Request',
      message: 'Bad Request',
    });
  });

  it('supports nested response/data shape and validation detail array', () => {
    expect(
      parseApiErrorDetail({
        response: {
          status: '422',
          data: {
            detail: [
              {
                loc: ['body', 'email'],
                msg: 'value is not a valid email address',
              },
            ],
          },
        },
      }),
    ).toEqual({
      status: 422,
      detail: [
        {
          loc: ['body', 'email'],
          msg: 'value is not a valid email address',
          type: 'value_error',
        },
      ],
      message: undefined,
    });
  });

  it('returns empty object for unknown non-api shape', () => {
    expect(parseApiErrorDetail({ foo: 'bar' })).toEqual({});
  });

  it('keeps api error-like predicate exported from shared facade', () => {
    expect(isApiErrorLike({ response: { status: 500 } })).toBe(true);
    expect(isApiErrorLike({ foo: 'bar' })).toBe(false);
  });
});
