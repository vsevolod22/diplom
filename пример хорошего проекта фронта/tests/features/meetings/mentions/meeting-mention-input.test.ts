import {
  findMeetingMentionMatch,
  insertMeetingMentionToken,
  syncMeetingMentionIdsWithText,
} from '../../../../src/features/meetings/mentions/model/modules/meeting-mention-input';
import { buildMeetingMentionTextFragments } from '../../../../src/features/meetings/mentions/model/modules/meeting-mention-text';

describe('meeting mention helpers', () => {
  const directory = new Map([
    [
      'user-1',
      {
        id: 'user-1',
        displayName: 'Иван Петров',
        email: 'ivan@example.com',
        avatarUrl: null,
      },
    ],
  ]);

  it('detects active mention near caret and inserts the selected token', () => {
    const text = 'Привет @ив';
    const match = findMeetingMentionMatch(text, text.length);

    expect(match).toEqual({
      start: 7,
      end: 10,
      query: 'ив',
    });

    const inserted = insertMeetingMentionToken({
      text,
      match: match!,
      candidate: directory.get('user-1')!,
    });

    expect(inserted).toEqual({
      nextText: 'Привет @Иван Петров ',
      nextCaretPosition: 20,
    });
  });

  it('drops resolved mention ids removed from text but preserves unresolved ids', () => {
    expect(
      syncMeetingMentionIdsWithText('Только текст', ['user-1', 'legacy-user'], directory),
    ).toEqual(['legacy-user']);
  });

  it('builds highlight fragments only for resolvable mention ids', () => {
    const fragments = buildMeetingMentionTextFragments({
      text: 'Привет @Иван Петров и @Кто-то ещё',
      mentionIds: ['user-1', 'legacy-user'],
      directory,
      keyPrefix: 'comment-1',
    });

    expect(fragments).toEqual([
      {
        key: 'comment-1-text-0',
        type: 'text',
        value: 'Привет ',
      },
      {
        key: 'comment-1-mention-1',
        type: 'mention',
        value: '@Иван Петров',
        candidate: directory.get('user-1'),
      },
      {
        key: 'comment-1-text-2',
        type: 'text',
        value: ' и @Кто-то ещё',
      },
    ]);
  });
});
