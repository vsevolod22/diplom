const useMutationMock = jest.fn();
const kubbAuthRequestClientMock = jest.fn();
const parseApiErrorMock = jest.fn();
const formatAiChatErrorMessageMock = jest.fn((detail: unknown) =>
  typeof detail === 'string' ? `formatted:${detail}` : undefined,
);

jest.mock('@tanstack/react-query', () => ({
  useMutation: (config: unknown) => useMutationMock(config),
}));

jest.mock('@/shared/api/request-client', () => ({
  kubbAuthRequestClient: (...args: unknown[]) => kubbAuthRequestClientMock(...args),
}));

jest.mock('@/shared/api/parse-api-error', () => ({
  parseApiError: (...args: unknown[]) => parseApiErrorMock(...args),
}));

jest.mock('@/features/auth', () => ({
  formatErrorMessage: (...args: unknown[]) => formatAiChatErrorMessageMock(...args),
}));

import {
  resolveAiChatSendErrorMessage,
  useSendAiMessage,
} from '@/features/ai-chat/model/api/use-send-ai-message';
import type { AiChatSendMessageRequest, AiChatSendMessageResponse } from '@/features/ai-chat/model/types';

type MutationLike = {
  mutateAsync: jest.Mock<Promise<AiChatSendMessageResponse>, [unknown]>;
  isPending: boolean;
  isSuccess: boolean;
  isError: boolean;
  data: unknown;
  error: unknown;
};

const createResponse = (): AiChatSendMessageResponse => ({
  thread_id: 'thread-1',
  user_message_id: 'user-msg-1',
  assistant_message_id: 'assistant-msg-1',
  status: 'queued',
});

const createMutation = (overrides: Partial<MutationLike> = {}): MutationLike => ({
  mutateAsync: jest.fn(async () => createResponse()),
  isPending: false,
  isSuccess: false,
  isError: false,
  data: undefined,
  error: undefined,
  ...overrides,
});

type MutationConfig = {
  mutationFn: (body: AiChatSendMessageRequest) => Promise<AiChatSendMessageResponse>;
};

const getMutationConfig = (): MutationConfig => useMutationMock.mock.calls[0][0] as MutationConfig;

describe('TASK-056 useSendAiMessage typed mutation contract', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    kubbAuthRequestClientMock.mockResolvedValue({ data: createResponse() });
    parseApiErrorMock.mockReturnValue({});
    formatAiChatErrorMessageMock.mockImplementation((detail: unknown) =>
      typeof detail === 'string' ? `formatted:${detail}` : undefined,
    );
  });

  it('uses POST /api/v1/messages and sends typed payload', async () => {
    const mutation = createMutation();
    useMutationMock.mockReturnValue(mutation);

    const api = useSendAiMessage();
    const payload: AiChatSendMessageRequest = {
      meeting_id: 'meeting-1',
      tenant_id: 'tenant-1',
      user_id: 'user-1',
      message: 'hello',
      thread_id: 'thread-1',
    };

    await getMutationConfig().mutationFn(payload);

    expect(kubbAuthRequestClientMock).toHaveBeenCalledWith({
      method: 'POST',
      url: '/api/v1/messages',
      data: payload,
    });

    const response = await api.sendMessageAsync(payload);

    expect(mutation.mutateAsync).toHaveBeenCalledWith(payload);
    expect(response).toEqual(createResponse());
  });

  it('drops thread_id when withoutThreadId option is enabled', async () => {
    const mutation = createMutation();
    useMutationMock.mockReturnValue(mutation);

    const api = useSendAiMessage();
    await api.sendMessageAsync(
      {
        meeting_id: 'meeting-1',
        tenant_id: 'tenant-1',
        user_id: 'user-1',
        message: 'start new thread',
        thread_id: 'thread-1',
      },
      { withoutThreadId: true },
    );

    expect(mutation.mutateAsync).toHaveBeenCalledWith({
      meeting_id: 'meeting-1',
      tenant_id: 'tenant-1',
      user_id: 'user-1',
      message: 'start new thread',
    });
  });

  it('formats error message using parsed API detail', () => {
    const rawError = { response: { status: 400 }, detail: 'Validation failed' };
    const mutation = createMutation({
      isError: true,
      error: rawError,
    });
    useMutationMock.mockReturnValue(mutation);
    parseApiErrorMock.mockReturnValue({
      detail: 'Validation failed',
    });

    const api = useSendAiMessage();

    expect(parseApiErrorMock).toHaveBeenCalledWith(rawError);
    expect(formatAiChatErrorMessageMock).toHaveBeenCalledWith('Validation failed');
    expect(api.errorMessage).toBe('formatted:Validation failed');
  });

  it('reuses the same boundary helper for send error formatting', () => {
    parseApiErrorMock.mockReturnValue({
      detail: 'Transport failed',
    });

    expect(resolveAiChatSendErrorMessage({ response: { status: 500 } })).toBe(
      'formatted:Transport failed',
    );
    expect(parseApiErrorMock).toHaveBeenCalledWith({ response: { status: 500 } });
    expect(formatAiChatErrorMessageMock).toHaveBeenCalledWith('Transport failed');
  });
});
