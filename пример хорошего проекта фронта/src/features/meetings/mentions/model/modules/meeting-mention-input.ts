import type { MeetingMentionCandidate, MeetingMentionDirectory, MeetingMentionMatch } from '../types';

const WHITESPACE_REGEX = /\s/;

export const normalizeMeetingMentionIds = (mentionIds?: string[] | null): string[] => {
  if (!Array.isArray(mentionIds)) {
    return [];
  }

  const uniqueIds = new Set<string>();
  for (const mentionId of mentionIds) {
    if (typeof mentionId !== 'string') {
      continue;
    }

    const trimmed = mentionId.trim();
    if (!trimmed) {
      continue;
    }

    uniqueIds.add(trimmed);
  }

  return Array.from(uniqueIds);
};

const normalizeSearchValue = (value: string) => value.trim().toLocaleLowerCase('ru');

export const filterMeetingMentionCandidates = (
  candidates: MeetingMentionCandidate[],
  query: string,
): MeetingMentionCandidate[] => {
  const normalizedQuery = normalizeSearchValue(query);
  if (!normalizedQuery) {
    return candidates;
  }

  return candidates.filter((candidate) => {
    const byName = candidate.displayName.toLocaleLowerCase('ru').includes(normalizedQuery);
    const byEmail = candidate.email?.toLocaleLowerCase('ru').includes(normalizedQuery) ?? false;

    return byName || byEmail;
  });
};

export const findMeetingMentionMatch = (
  text: string,
  caretPosition: number,
): MeetingMentionMatch | null => {
  if (!text.length || caretPosition < 0 || caretPosition > text.length) {
    return null;
  }

  const beforeCaret = text.slice(0, caretPosition);
  const mentionStart = beforeCaret.lastIndexOf('@');

  if (mentionStart < 0) {
    return null;
  }

  const symbolBeforeMention = mentionStart === 0 ? null : beforeCaret[mentionStart - 1] ?? null;
  if (symbolBeforeMention && !WHITESPACE_REGEX.test(symbolBeforeMention)) {
    return null;
  }

  const rawQuery = beforeCaret.slice(mentionStart + 1);
  if (WHITESPACE_REGEX.test(rawQuery)) {
    return null;
  }

  return {
    start: mentionStart,
    end: caretPosition,
    query: rawQuery,
  };
};

export const syncMeetingMentionIdsWithText = (
  text: string,
  mentionIds: string[] | null | undefined,
  directory: MeetingMentionDirectory,
): string[] => {
  const normalizedIds = normalizeMeetingMentionIds(mentionIds);

  return normalizedIds.filter((mentionId) => {
    const candidate = directory.get(mentionId);
    if (!candidate) {
      return true;
    }

    return text.includes(`@${candidate.displayName}`);
  });
};

export const insertMeetingMentionToken = ({
  text,
  match,
  candidate,
}: {
  text: string;
  match: MeetingMentionMatch;
  candidate: MeetingMentionCandidate;
}): {
  nextText: string;
  nextCaretPosition: number;
} => {
  const token = `@${candidate.displayName}`;
  const suffix = text.slice(match.end);
  const shouldAppendSpace = suffix.length > 0 && WHITESPACE_REGEX.test(suffix[0] ?? '') ? '' : ' ';
  const nextText = `${text.slice(0, match.start)}${token}${shouldAppendSpace}${suffix}`;
  const nextCaretPosition = match.start + token.length + shouldAppendSpace.length;

  return {
    nextText,
    nextCaretPosition,
  };
};
