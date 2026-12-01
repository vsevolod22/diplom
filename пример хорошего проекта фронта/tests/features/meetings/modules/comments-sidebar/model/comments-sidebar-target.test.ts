import {
  normalizeCommentTargetId,
  resolvePendingCommentHighlight,
  resolvePendingCommentTarget,
} from '@/features/meetings/comments/model/comments-sidebar-target';

describe('comments-sidebar-target', () => {
  it('normalizes target identifiers', () => {
    expect(normalizeCommentTargetId(' comment-1 ')).toBe('comment-1');
    expect(normalizeCommentTargetId('')).toBeNull();
    expect(normalizeCommentTargetId('   ')).toBeNull();
    expect(normalizeCommentTargetId(undefined)).toBeNull();
  });

  it('resolves pending target from comment/reply ids', () => {
    expect(
      resolvePendingCommentTarget({
        targetCommentId: ' comment-1 ',
        targetReplyToId: ' reply-9 ',
      }),
    ).toEqual({
      primaryId: 'comment-1',
      fallbackId: 'reply-9',
    });

    expect(
      resolvePendingCommentTarget({
        targetCommentId: null,
        targetReplyToId: ' reply-9 ',
      }),
    ).toEqual({
      primaryId: 'reply-9',
      fallbackId: null,
    });

    expect(
      resolvePendingCommentTarget({
        targetCommentId: 'same-id',
        targetReplyToId: 'same-id',
      }),
    ).toEqual({
      primaryId: 'same-id',
      fallbackId: null,
    });

    expect(
      resolvePendingCommentTarget({
        targetCommentId: null,
        targetReplyToId: ' ',
      }),
    ).toBeNull();
  });

  it('picks highlight id with primary-first fallback behavior', () => {
    const target = {
      primaryId: 'primary-comment',
      fallbackId: 'reply-comment',
    };

    expect(resolvePendingCommentHighlight(target, (commentId) => commentId === 'primary-comment')).toBe(
      'primary-comment',
    );
    expect(resolvePendingCommentHighlight(target, (commentId) => commentId === 'reply-comment')).toBe(
      'reply-comment',
    );
    expect(resolvePendingCommentHighlight(target, () => false)).toBeNull();
  });
});
