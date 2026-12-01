import { normalizeMeetingMentionIds } from '@/features/meetings/mentions';

import { parseCommentHtml, resolveCommentQuoteFromDto } from '../modules/comment-quote-parser';
import { filterDeletedComments } from '../modules/comment-tree';
import type { CommentDTO, MeetingComment, MeetingCommentTree } from '../types/chat.types';

export const mapCommentDtoToNode = (dto: CommentDTO): MeetingComment => {
  const children = Array.isArray(dto.children) ? dto.children.map(mapCommentDtoToNode) : [];
  const { text: parsedText, quoteFromHtml } = parseCommentHtml(dto.text);
  const normalizedQuote = resolveCommentQuoteFromDto(dto, quoteFromHtml);
  const normalizedMentions = normalizeMeetingMentionIds(dto.mentions);

  return {
    id: dto.id,
    meetingId: dto.meeting_id ?? null,
    parentId: dto.parent_id ?? null,
    text: parsedText,
    mentions: normalizedMentions,
    quote: normalizedQuote,
    author: {
      id: dto.user_id ?? null,
      fullName: dto.full_name ?? null,
      email: dto.email ?? null,
      role: dto.role ?? null,
      avatarUrl: dto.image_url ?? null,
    },
    createdAt: dto.created_at ?? null,
    updatedAt: dto.updated_at ?? null,
    isDeleted: Boolean(dto.is_delete),
    children,
  };
};

export const mapCommentTree = (tree: CommentDTO[] | null | undefined): MeetingCommentTree => {
  if (!Array.isArray(tree)) {
    return [];
  }
  const mapped = tree.map(mapCommentDtoToNode);
  return filterDeletedComments(mapped);
};
