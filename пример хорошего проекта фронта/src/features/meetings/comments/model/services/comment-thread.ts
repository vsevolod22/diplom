import i18n from '@/shared/config/i18n/i18n';

import type { MeetingComment } from '../types/chat.types';

export const MAX_REPLY_DEPTH = Number.MAX_SAFE_INTEGER;

export interface FlattenedMeetingCommentNode {
  comment: MeetingComment;
  depth: number;
  parentAuthorLabel?: string | null;
}

export const getAuthorLabel = (comment: MeetingComment) =>
  comment.author.fullName ?? comment.author.email ?? i18n.t('meetings:comments.author_unknown');

export const isOwnComment = (comment: MeetingComment, currentUserId?: string | null) =>
  Boolean(comment.author.id && currentUserId && comment.author.id === currentUserId);

export const canReplyToComment = (_depth: number) => true;

export const getReplyParentId = (comment: MeetingComment, _depth?: number) => comment.id;

export const getCommentContent = (rawText?: string | null) => {
  const safeText = rawText ?? '';
  const paragraphs = safeText
    .split(/\n{2,}/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean);

  if (paragraphs.length > 0) {
    return paragraphs;
  }

  return [safeText || '—'];
};

export const flattenMeetingCommentThread = (root: MeetingComment): FlattenedMeetingCommentNode[] => {
  const nodes: FlattenedMeetingCommentNode[] = [];

  const traverse = (node: MeetingComment, depth: number, parentAuthorLabel?: string | null): void => {
    nodes.push({ comment: node, depth, parentAuthorLabel });

    for (const child of node.children) {
      traverse(child, depth + 1, getAuthorLabel(node));
    }
  };

  traverse(root, 0, null);
  return nodes;
};

export const flattenMeetingCommentThreads = (comments: MeetingComment[]) =>
  comments.map((comment) => flattenMeetingCommentThread(comment));
