import {
  isMeetingChatConnecting,
  isMeetingChatInitialLoading,
  resolveMeetingChatQueryKeys,
} from '@/features/meetings/comments/meeting-chat-state';

describe('meeting-chat-state', () => {
  it('resolves chat query keys with meeting fallback', () => {
    expect(resolveMeetingChatQueryKeys('meeting-42')).toEqual({
      queryKey: ['meeting-chat', 'meeting-42'],
      activeQueryKey: ['meeting-chat', 'meeting-42'],
    });

    expect(resolveMeetingChatQueryKeys(undefined)).toEqual({
      queryKey: ['meeting-chat', 'unknown'],
      activeQueryKey: ['meeting-chat', 'unknown'],
    });

    expect(resolveMeetingChatQueryKeys(null, 'fallback-id')).toEqual({
      queryKey: ['meeting-chat', 'fallback-id'],
      activeQueryKey: ['meeting-chat', 'fallback-id'],
    });
  });

  it('detects connecting statuses', () => {
    expect(isMeetingChatConnecting('connecting')).toBe(true);
    expect(isMeetingChatConnecting('reconnecting')).toBe(true);
    expect(isMeetingChatConnecting('idle')).toBe(false);
    expect(isMeetingChatConnecting('connected')).toBe(false);
    expect(isMeetingChatConnecting('error')).toBe(false);
    expect(isMeetingChatConnecting('closed')).toBe(false);
  });

  it('computes initial loading state from status and tree size', () => {
    expect(isMeetingChatInitialLoading('idle', 0)).toBe(true);
    expect(isMeetingChatInitialLoading('connecting', 0)).toBe(true);
    expect(isMeetingChatInitialLoading('reconnecting', 0)).toBe(true);
    expect(isMeetingChatInitialLoading('connected', 0)).toBe(false);
    expect(isMeetingChatInitialLoading('idle', 2)).toBe(false);
    expect(isMeetingChatInitialLoading('reconnecting', 1)).toBe(false);
  });
});
