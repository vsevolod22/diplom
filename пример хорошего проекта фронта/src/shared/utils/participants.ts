import i18n from '@/shared/config/i18n/i18n';

export const formatParticipantsText = (count: number): string => {
  return i18n.t('global:participants.count', {
    count,
    defaultValue: '{{count}}',
  });
};
