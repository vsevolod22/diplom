interface BuildAiChatConnectionSignatureParams {
  threadId: string;
  accessToken?: string | null;
  endpoint?: string | null;
}

export const normalizeAiChatConnectionEndpoint = (endpoint?: string | null): string | null => {
  if (!endpoint) {
    return null;
  }

  const normalizedEndpoint = endpoint.trim().replace(/\/+$/, '');
  return normalizedEndpoint.length > 0 ? normalizedEndpoint : null;
};

export const buildAiChatConnectionSignature = ({
  threadId,
  accessToken,
  endpoint,
}: BuildAiChatConnectionSignatureParams): string => {
  const normalizedToken = accessToken ?? '';
  const normalizedEndpoint = normalizeAiChatConnectionEndpoint(endpoint) ?? '';
  return `${threadId}::${normalizedToken}::${normalizedEndpoint}`;
};
