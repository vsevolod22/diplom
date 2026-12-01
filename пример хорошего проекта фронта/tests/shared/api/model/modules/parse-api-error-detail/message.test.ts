import { pickMessage } from '@/shared/api/model/modules/parse-api-error-detail/message';

describe('shared/api parse-api-error-detail message module', () => {
  it('returns string detail as a final message with highest priority', () => {
    expect(
      pickMessage(
        {
          message: 'fallback',
        },
        'detail message',
      ),
    ).toBe('detail message');
  });

  it('picks first non-empty message from known fields', () => {
    expect(
      pickMessage({
        message: ' top-level message ',
        response: {
          statusText: 'response message',
        },
      }),
    ).toBe('top-level message');

    expect(
      pickMessage({
        message: ' ',
        response: {
          statusText: ' ',
          data: {
            message: 'from response data',
          },
        },
      }),
    ).toBe('from response data');

    expect(
      pickMessage({
        detail: {
          message: 'from detail',
        },
      }),
    ).toBe('from detail');

    expect(
      pickMessage({
        cause: {
          message: 'from cause',
        },
      }),
    ).toBe('from cause');
  });
});
