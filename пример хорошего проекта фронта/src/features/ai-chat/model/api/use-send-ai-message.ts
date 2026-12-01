import { useMutation } from '@tanstack/react-query';
import { formatApiErrorMessage } from '@/shared/api/format-api-error-message';
import { parseApiError } from '@/shared/api/parse-api-error';
import { kubbAuthRequestClient } from '@/shared/api/request-client';
import type { AiChatSendMessageRequest, AiChatSendMessageResponse } from '../types';

interface SendAiMessageOptions {
  withoutThreadId?: boolean;
}

export const resolveAiChatSendErrorMessage = (error: unknown): string | undefined => {
  const parsedError = parseApiError(error);

  return formatApiErrorMessage(parsedError.detail);
};

export const useSendAiMessage = () => {
  const mutation = useMutation({
    mutationFn: async (body: AiChatSendMessageRequest) => {
      const response = await kubbAuthRequestClient<
        AiChatSendMessageResponse,
        unknown,
        AiChatSendMessageRequest
      >({
        method: 'POST',
        url: '/api/v1/messages',
        data: body,
      });

      return response.data;
    },
  });

  const sendMessageAsync = (
    body: AiChatSendMessageRequest,
    options?: SendAiMessageOptions,
  ): Promise<AiChatSendMessageResponse> => {
    const normalizedBody: AiChatSendMessageRequest = { ...body };
    if (options?.withoutThreadId || !normalizedBody.thread_id) {
      delete normalizedBody.thread_id;
    }

    return mutation.mutateAsync(normalizedBody);
  };

  const parsedError = mutation.isError ? parseApiError(mutation.error) : undefined;
  const errorMessage = parsedError ? formatApiErrorMessage(parsedError.detail) : undefined;

  return {
    sendMessageAsync,
    isPending: mutation.isPending,
    isSuccess: mutation.isSuccess,
    isError: mutation.isError,
    errorMessage,
    data: mutation.data,
  };
};
