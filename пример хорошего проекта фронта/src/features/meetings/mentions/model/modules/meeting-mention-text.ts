import type {
  MeetingMentionDirectory,
  MeetingMentionTextFragment,
} from '../types';

const compareMentionTokens = (left: string, right: string) => {
  if (left.length !== right.length) {
    return right.length - left.length;
  }

  return left.localeCompare(right, 'ru');
};

export const buildMeetingMentionTextFragments = ({
  text,
  mentionIds,
  directory,
  keyPrefix,
}: {
  text: string;
  mentionIds: string[];
  directory: MeetingMentionDirectory;
  keyPrefix: string;
}): MeetingMentionTextFragment[] => {
  const tokens = Array.from(
    new Set(
      mentionIds
        .map((mentionId) => directory.get(mentionId))
        .filter((candidate): candidate is NonNullable<typeof candidate> => Boolean(candidate))
        .map((candidate) => `@${candidate.displayName}`)
        .sort(compareMentionTokens),
    ),
  );

  if (!tokens.length) {
    return [{ key: `${keyPrefix}-text-0`, type: 'text', value: text }];
  }

  const fragments: MeetingMentionTextFragment[] = [];
  let cursor = 0;
  let fragmentIndex = 0;

  while (cursor < text.length) {
    let nextMatchIndex = -1;
    let matchedToken: string | null = null;

    for (const token of tokens) {
      const tokenIndex = text.indexOf(token, cursor);
      if (tokenIndex < 0) {
        continue;
      }

      if (
        nextMatchIndex < 0 ||
        tokenIndex < nextMatchIndex ||
        (tokenIndex === nextMatchIndex && matchedToken && token.length > matchedToken.length)
      ) {
        nextMatchIndex = tokenIndex;
        matchedToken = token;
      }
    }

    if (nextMatchIndex < 0 || !matchedToken) {
      fragments.push({
        key: `${keyPrefix}-text-${fragmentIndex}`,
        type: 'text',
        value: text.slice(cursor),
      });
      break;
    }

    if (nextMatchIndex > cursor) {
      fragments.push({
        key: `${keyPrefix}-text-${fragmentIndex}`,
        type: 'text',
        value: text.slice(cursor, nextMatchIndex),
      });
      fragmentIndex += 1;
    }

    const candidate = Array.from(directory.values()).find(
      (item) => `@${item.displayName}` === matchedToken,
    );

    fragments.push({
      key: `${keyPrefix}-mention-${fragmentIndex}`,
      type: 'mention',
      value: matchedToken,
      candidate,
    });
    fragmentIndex += 1;
    cursor = nextMatchIndex + matchedToken.length;
  }

  return fragments.length > 0
    ? fragments
    : [{ key: `${keyPrefix}-text-0`, type: 'text', value: text }];
};
