import { normalizeDetail, pickDetail } from '@/shared/api/model/modules/parse-api-error-detail/detail';

describe('shared/api parse-api-error-detail detail module', () => {
  it('normalizes mixed validation detail array', () => {
    expect(
      normalizeDetail([
        ' simple error ',
        {
          loc: ['body', 'email'],
          msg: ' invalid email ',
        },
        {
          loc: ['body'],
          msg: ' ',
        },
      ]),
    ).toEqual([
      {
        loc: [],
        msg: 'simple error',
        type: 'value_error',
      },
      {
        loc: ['body', 'email'],
        msg: 'invalid email',
        type: 'value_error',
      },
    ]);
  });

  it('normalizes record detail message fallback', () => {
    expect(
      normalizeDetail({
        message: '  bad request  ',
      }),
    ).toBe('bad request');

    expect(
      normalizeDetail({
        msg: '  fallback  ',
      }),
    ).toBe('fallback');
  });

  it('picks detail from top-level first and falls back to response/cause', () => {
    expect(
      pickDetail({
        detail: 'top level detail',
        response: {
          detail: 'response detail',
        },
      }),
    ).toBe('top level detail');

    expect(
      pickDetail({
        response: {
          data: {
            detail: [
              {
                loc: ['query', 'search'],
                msg: 'missing',
              },
            ],
          },
        },
      }),
    ).toEqual([
      {
        loc: ['query', 'search'],
        msg: 'missing',
        type: 'value_error',
      },
    ]);

    expect(
      pickDetail({
        cause: {
          detail: {
            msg: 'from cause',
          },
        },
      }),
    ).toBe('from cause');
  });
});
