import i18n from '@/shared/config/i18n/i18n';

export const getParticipantsBadgeText = () =>
  i18n.t('meetings:meeting_dialogs.participants.badge_text', {
    defaultValue:
      'Добавленные участники будут иметь доступ только к данной встрече. Остальные встречи проекта им будут не доступны.',
  });
