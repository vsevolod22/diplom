vi.mock('@/shared/config/i18n/i18n', () => ({
  __esModule: true,
  default: {
    t: (key: string) => key,
  },
}));

import {
  flattenMeetingCommentThread,
  flattenMeetingCommentThreads,
} from '../../../../../src/features/meetings/comments/model/services/comment-thread';
import type { MeetingComment } from '../../../../../src/features/meetings/comments/model/types/chat.types';

const createComment = (overrides: Partial<MeetingComment> = {}): MeetingComment => ({
  id: overrides.id ?? 'comment-id',
  meetingId: overrides.meetingId ?? 'meeting-id',
  parentId: overrides.parentId ?? null,
  text: overrides.text ?? 'Comment body',
  mentions: overrides.mentions ?? [],
  quote: overrides.quote,
  author: overrides.author ?? {
    id: 'user-id',
    fullName: 'Author Name',
    email: 'author@example.com',
    role: null,
    avatarUrl: null,
  },
  createdAt: overrides.createdAt ?? '2026-01-01T00:00:00Z',
  updatedAt: overrides.updatedAt ?? '2026-01-01T00:00:00Z',
  isDeleted: overrides.isDeleted ?? false,
  children: overrides.children ?? [],
  meta: overrides.meta,
});

describe('commentThread services', () => {
  it('flattens nested comment tree with stable depth and parent labels', () => {
    const grandChild = createComment({
      id: 'child-2',
      parentId: 'child-1',
      author: {
        id: 'user-3',
        fullName: null,
        email: 'child2@example.com',
        role: null,
        avatarUrl: null,
      },
      children: [],
    });
    const child = createComment({
      id: 'child-1',
      parentId: 'root-1',
      author: {
        id: 'user-2',
        fullName: 'Child Author',
        email: 'child1@example.com',
        role: null,
        avatarUrl: null,
      },
      children: [grandChild],
    });
    const root = createComment({
      id: 'root-1',
      parentId: null,
      author: {
        id: 'user-1',
        fullName: 'Root Author',
        email: 'root@example.com',
        role: null,
        avatarUrl: null,
      },
      children: [child],
    });

    const flattened = flattenMeetingCommentThread(root);

    expect(flattened).toEqual([
      {
        comment: root,
        depth: 0,
        parentAuthorLabel: null,
      },
      {
        comment: child,
        depth: 1,
        parentAuthorLabel: 'Root Author',
      },
      {
        comment: grandChild,
        depth: 2,
        parentAuthorLabel: 'Child Author',
      },
    ]);
  });

  it('builds per-root flattened buckets for sidebar thread rendering', () => {
    const rootOne = createComment({ id: 'root-1' });
    const rootTwo = createComment({ id: 'root-2' });

    const flattenedBuckets = flattenMeetingCommentThreads([rootOne, rootTwo]);

    expect(flattenedBuckets).toHaveLength(2);
    expect(flattenedBuckets[0]).toHaveLength(1);
    expect(flattenedBuckets[0][0]).toMatchObject({
      comment: rootOne,
      depth: 0,
      parentAuthorLabel: null,
    });
    expect(flattenedBuckets[1]).toHaveLength(1);
    expect(flattenedBuckets[1][0]).toMatchObject({
      comment: rootTwo,
      depth: 0,
      parentAuthorLabel: null,
    });
  });
});
