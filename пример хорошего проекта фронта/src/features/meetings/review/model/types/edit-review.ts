import type { MeetingCommentQuote } from '@/features/meetings/comments';

export type TabValue = 'summary' | 'transcript' | 'todo';

type RequiredQuoteSource = NonNullable<MeetingCommentQuote['source']>;

export type SelectionQuotePayload = MeetingCommentQuote & {
  source: RequiredQuoteSource;
};
