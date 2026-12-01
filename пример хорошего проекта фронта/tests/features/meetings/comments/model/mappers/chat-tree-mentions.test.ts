import {
  mapCommentDtoToNode,
  mapCommentTree,
} from '../../../../../../src/features/meetings/comments/model/mappers/chat-tree';

describe('chat tree mention mapping', () => {
  it('normalizes mentions from comment dto', () => {
    const comment = mapCommentDtoToNode({
      id: 'comment-1',
      text: 'Привет @Иван',
      mentions: ['user-1', 'user-1', ''],
      children: [],
    });

    expect(comment.mentions).toEqual(['user-1']);
  });

  it('defaults mentions to an empty array when payload omits the field', () => {
    expect(
      mapCommentTree([
        {
          id: 'comment-1',
          text: 'Привет',
          children: [],
        },
      ]),
    ).toMatchObject([
      {
        id: 'comment-1',
        mentions: [],
      },
    ]);
  });
});
