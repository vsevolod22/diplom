const MINUTE_IN_MS = 60_000;
const HOUR_IN_MINUTES = 60;
const DAY_IN_HOURS = 24;

import i18n from '@/shared/config/i18n/i18n';

export const formatRelativeTime = (value?: string | null) => {
  if (!value) {
    return i18n.t('global:relative.just_now');
  }

  const parsedDate = new Date(value);
  if (Number.isNaN(parsedDate.getTime())) {
    return i18n.t('global:relative.just_now');
  }

  const diffMs = Date.now() - parsedDate.getTime();
  const diffMinutes = Math.max(0, Math.floor(diffMs / MINUTE_IN_MS));

  if (diffMinutes === 0) {
    return i18n.t('global:relative.just_now');
  }

  if (diffMinutes < HOUR_IN_MINUTES) {
    return i18n.t('global:relative.minutes', { count: diffMinutes });
  }

  const diffHours = Math.floor(diffMinutes / HOUR_IN_MINUTES);
  if (diffHours < DAY_IN_HOURS) {
    return i18n.t('global:relative.hours', { count: diffHours });
  }

  const diffDays = Math.floor(diffHours / DAY_IN_HOURS);
  return i18n.t('global:relative.days', { count: diffDays });
};
