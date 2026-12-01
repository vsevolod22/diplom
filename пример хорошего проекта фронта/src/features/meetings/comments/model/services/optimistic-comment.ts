import { normalizeMeetingMentionIds } from '@/features/meetings/mentions';

import { normalizeCommentQuote } from '../modules/comment-quote-parser';
import type { MeetingChatCurrentUser, MeetingComment, MeetingCommentQuote } from '../types/chat.types';

export const createOptimisticComment = (params: {
  id: string;
  meetingId: string;
  parentId?: string | null;
  text: string;
  mentions?: string[] | null;
  user?: MeetingChatCurrentUser | null;
  quote?: MeetingCommentQuote | null;
}): MeetingComment => {
  const now = new Date().toISOString();
  const normalizedQuote = normalizeCommentQuote(params.quote);

  return {
    id: params.id,
    meetingId: params.meetingId,
    parentId: params.parentId ?? null,
    text: params.text,
    mentions: normalizeMeetingMentionIds(params.mentions),
    quote: normalizedQuote,
    author: {
      id: params.user?.id ?? null,
      fullName: params.user?.full_name ?? 'Вы',
      email: params.user?.email ?? null,
      role: params.user?.role ?? null,
      avatarUrl: params.user?.image_url ?? null,
    },
    createdAt: now,
    updatedAt: now,
    isDeleted: false,
    children: [],
    meta: {
      isOptimistic: true,
      isPending: true,
    },
  };
};
