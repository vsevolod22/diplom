const { toastErrorMock } = vi.hoisted(() => ({
  toastErrorMock: vi.fn(),
}));

vi.mock('sonner', () => ({
  toast: {
    error: toastErrorMock,
    warning: vi.fn(),
  },
}));

vi.mock('@/shared/config/i18n/i18n', () => ({
  __esModule: true,
  default: {
    t: (key: string) => key,
  },
}));

import { QueryClient } from '@tanstack/react-query';

import { ChatAction } from '../../../../../../src/features/meetings/comments/model/types/chat.types';
import {
  createAddCommentCommand,
  createEditCommentCommand,
} from '../../../../../../src/features/meetings/comments/model/services/meeting-chat-commands';
import type { MeetingCommentTree } from '../../../../../../src/features/meetings/comments/model/types/chat.types';

describe('meeting chat mention commands', () => {
  beforeEach(() => {
    toastErrorMock.mockReset();
  });

  it('sends mentions and stores them in optimistic add state', async () => {
    const randomUuidSpy = vi.spyOn(globalThis.crypto, 'randomUUID').mockReturnValue('temp-comment-id');
    const sendMock = vi.fn();
    let tree: MeetingCommentTree = [];

    try {
      const addComment = createAddCommentCommand({
        meetingId: 'meeting-1',
        currentUser: {
          id: 'author-1',
          full_name: 'Автор',
          email: 'author@example.com',
        },
        getAdapter: () => ({
          send: sendMock,
          requestTree: vi.fn(),
          disconnect: vi.fn(),
        }),
        safeUpdateTree: (updater) => {
          tree = updater(tree);
        },
      });

      await addComment({
        text: 'Привет @Иван Петров',
        mentions: ['user-1'],
      });

      expect(tree).toHaveLength(1);
      expect(tree[0]).toMatchObject({
        id: 'temp-comment-id',
        text: 'Привет @Иван Петров',
        mentions: ['user-1'],
        meta: {
          isOptimistic: true,
          isPending: true,
        },
      });
      expect(sendMock).toHaveBeenCalledWith(
        ChatAction.CommentAdd,
        expect.objectContaining({
          id: 'temp-comment-id',
          meeting_id: 'meeting-1',
          mentions: ['user-1'],
        }),
      );
    } finally {
      randomUuidSpy.mockRestore();
    }
  });

  it('sends full mention list on comment edit and updates pending cache node', async () => {
    const queryClient = new QueryClient();
    const sendMock = vi.fn();
    const queryKey = ['meeting-chat', 'meeting-1'] as const;

    queryClient.setQueryData<MeetingCommentTree>(queryKey, [
      {
        id: 'comment-1',
        meetingId: 'meeting-1',
        parentId: null,
        text: 'Старый текст',
        mentions: ['user-1'],
        author: {
          id: 'author-1',
          fullName: 'Автор',
          email: 'author@example.com',
          role: null,
          avatarUrl: null,
        },
        createdAt: '2026-04-01T10:00:00Z',
        updatedAt: '2026-04-01T10:00:00Z',
        isDeleted: false,
        children: [],
      },
    ]);

    const editComment = createEditCommentCommand({
      meetingId: 'meeting-1',
      currentUser: {
        id: 'author-1',
        full_name: 'Автор',
      },
      activeQueryKey: queryKey,
      queryClient,
      getAdapter: () => ({
        send: sendMock,
        requestTree: vi.fn(),
        disconnect: vi.fn(),
      }),
      safeUpdateTree: (updater) => {
        queryClient.setQueryData<MeetingCommentTree>(queryKey, (prev) => updater(prev ?? []));
      },
    });

    await editComment({
      id: 'comment-1',
      text: 'Привет @Иван и @Маша',
      mentions: ['user-1', 'user-2'],
    });

    expect(queryClient.getQueryData<MeetingCommentTree>(queryKey)).toMatchObject([
      {
        id: 'comment-1',
        text: 'Привет @Иван и @Маша',
        mentions: ['user-1', 'user-2'],
        meta: {
          isPending: true,
        },
      },
    ]);
    expect(sendMock).toHaveBeenCalledWith(
      ChatAction.CommentEdit,
      expect.objectContaining({
        id: 'comment-1',
        mentions: ['user-1', 'user-2'],
      }),
    );
  });
});
