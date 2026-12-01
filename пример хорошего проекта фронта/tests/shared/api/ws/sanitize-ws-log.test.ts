import {
  extractWsEventContext,
  sanitizeWsLogPayload,
  sanitizeWsLogString,
  sanitizeWsUrl,
} from '@/shared/api/ws/sanitize-ws-log';

const wsScheme = `ws${'s'}`;

describe('sanitize-ws-log helpers', () => {
  it('masks secret query parameters in websocket URL', () => {
    const sanitizedUrl = sanitizeWsUrl(
      `${wsScheme}://ws.example.test/api/v1/ws/chat?access_token=secret-123&thread=t-1&token=legacy-token`,
    );

    expect(sanitizedUrl).toContain('access_token=***');
    expect(sanitizedUrl).toContain('token=***');
    expect(sanitizedUrl).toContain('thread=t-1');
    expect(sanitizedUrl).not.toContain('secret-123');
    expect(sanitizedUrl).not.toContain('legacy-token');
  });

  it('masks token-like values inside nested payloads and ws URLs', () => {
    const sanitizedPayload = sanitizeWsLogPayload({
      access_token: 'secret-123',
      nested: {
        token: 'legacy-token',
        url: `${wsScheme}://ws.example.test/ws/notifications/?access_token=token-debug`,
      },
      message:
        `Socket failed for ${wsScheme}://ws.example.test/ws/notifications/?access_token=token-debug`,
    });

    const serialized = JSON.stringify(sanitizedPayload);
    expect(serialized).toContain('access_token=***');
    expect(serialized).toContain('"access_token":"***"');
    expect(serialized).toContain('"token":"***"');
    expect(serialized).not.toContain('secret-123');
    expect(serialized).not.toContain('legacy-token');
    expect(serialized).not.toContain('token-debug');
  });

  it('masks bearer tokens and socket target URL in extracted event context', () => {
    const context = extractWsEventContext({
      type: 'error',
      message: 'Connection failed with Bearer token-very-secret',
      target: {
        url: `${wsScheme}://ws.example.test/ws/chat?access_token=token-very-secret`,
        readyState: 0,
      },
    });

    const serialized = JSON.stringify(context);
    expect(serialized).toContain('Bearer ***');
    expect(serialized).toContain('access_token=***');
    expect(serialized).toContain('"readyState":0');
    expect(serialized).not.toContain('token-very-secret');
  });

  it('masks key-value token format in plain log strings', () => {
    const sanitized = sanitizeWsLogString('access_token=secret-token token:legacy-token');

    expect(sanitized).toContain('access_token=***');
    expect(sanitized).toContain('token:***');
    expect(sanitized).not.toContain('secret-token');
    expect(sanitized).not.toContain('legacy-token');
  });
});
