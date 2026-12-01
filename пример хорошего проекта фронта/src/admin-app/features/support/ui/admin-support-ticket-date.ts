import { basicFormatDate, parseRussianDate } from '@/shared/utils';

export const formatAdminSupportTicketDateParts = (iso?: string | null) => {
  if (!iso) {
    return { dateLabel: '', timeLabel: '' };
  }

  const formatted = basicFormatDate(iso);
  const parsed = parseRussianDate(formatted);
  const parts = parsed.split(' ');
  const timeCandidate = parts.pop();
  const hasTime = Boolean(timeCandidate && /\d{2}:\d{2}/.test(timeCandidate));

  return {
    dateLabel: hasTime ? parts.join(' ') : parsed,
    timeLabel: hasTime ? (timeCandidate ?? '') : '',
  };
};
