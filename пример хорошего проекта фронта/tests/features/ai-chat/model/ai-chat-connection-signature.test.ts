import {
  buildAiChatConnectionSignature,
  normalizeAiChatConnectionEndpoint,
} from '@/features/ai-chat/model/api/utils/ai-chat-connection-signature';

describe('TASK-050 ai-chat connection signature', () => {
  it('normalizes endpoint by trimming and removing trailing slash', () => {
    expect(normalizeAiChatConnectionEndpoint('  wss://ws.example.test/api/v1/  ')).toBe(
      'wss://ws.example.test/api/v1',
    );
  });

  it('treats equivalent endpoint and empty token variants as same signature', () => {
    const threadId = 'thread-1';

    const first = buildAiChatConnectionSignature({
      threadId,
      endpoint: '  wss://ws.example.test/api/v1/  ',
      accessToken: undefined,
    });
    const second = buildAiChatConnectionSignature({
      threadId,
      endpoint: 'wss://ws.example.test/api/v1',
      accessToken: null,
    });

    expect(first).toBe(second);
  });

  it('changes signature when thread or token changes', () => {
    const base = buildAiChatConnectionSignature({
      threadId: 'thread-1',
      endpoint: 'wss://ws.example.test/api/v1',
      accessToken: 'token-1',
    });
    const nextThread = buildAiChatConnectionSignature({
      threadId: 'thread-2',
      endpoint: 'wss://ws.example.test/api/v1',
      accessToken: 'token-1',
    });
    const nextToken = buildAiChatConnectionSignature({
      threadId: 'thread-1',
      endpoint: 'wss://ws.example.test/api/v1',
      accessToken: 'token-2',
    });

    expect(nextThread).not.toBe(base);
    expect(nextToken).not.toBe(base);
  });
});
