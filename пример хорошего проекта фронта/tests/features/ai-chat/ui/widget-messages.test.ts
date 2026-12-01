import { deriveAiChatConversationView } from '@/features/ai-chat/modules/ChatConversation/chat-conversation-view';

describe('ai-chat widget message derivation', () => {
  it('extracts latest assistant/status and filters hidden status entries', () => {
    const messages = [
      { id: '1', role: 'status' as const, text: 'connecting' },
      { id: '2', role: 'assistant' as const, text: 'first' },
      { id: '3', role: 'user' as const, text: 'question' },
      { id: '4', role: 'assistant' as const, text: 'latest' },
      { id: '5', role: 'status' as const, text: 'idle' },
    ];

    expect(deriveAiChatConversationView(messages)).toEqual({
      lastAssistantMessage: { id: '4', role: 'assistant', text: 'latest' },
      latestStatusMessage: { id: '5', role: 'status', text: 'idle' },
      visibleMessages: [
        { id: '2', role: 'assistant', text: 'first' },
        { id: '3', role: 'user', text: 'question' },
        { id: '4', role: 'assistant', text: 'latest' },
      ],
    });
  });

  it('returns empty view model for empty message array', () => {
    expect(deriveAiChatConversationView([])).toEqual({
      lastAssistantMessage: null,
      latestStatusMessage: null,
      visibleMessages: [],
    });
  });
});
