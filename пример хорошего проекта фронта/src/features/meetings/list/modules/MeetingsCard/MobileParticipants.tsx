import { useTranslation } from 'react-i18next';
import { Avatar, AvatarFallback, AvatarImage } from '@/shared/ui';
import { getInitials } from '@/shared/utils';
import type { MeetingParticipant } from './MeetingsCard';

interface MobileParticipantsProps {
  participants: MeetingParticipant[];
}

/**
 * Показывает компактную mobile-группу аватаров участников встречи.
 * @param participants Участники встречи для отображения первых аватаров и счётчика остатка.
 * @returns JSX группы аватаров либо `null`, если участников нет.
 */
export const MobileParticipants = ({ participants }: MobileParticipantsProps) => {
  const { t } = useTranslation('meetings');
  const visibleParticipants = participants.slice(0, 4);
  const hiddenCount = Math.max(participants.length - visibleParticipants.length, 0);

  if (participants.length === 0) {
    return null;
  }

  return (
    <div className="flex items-center justify-start gap-1">
      <div className="-space-x-2 flex items-center justify-start">
        {visibleParticipants.map((participant, index) => {
          const initials = getInitials(participant.name ?? participant.email ?? participant.id) || '??';
          const alt = participant.name ?? participant.email ?? t('card.participant_fallback');

          return (
            <Avatar key={`${participant.id}-${index}`}>
              {participant.avatar ? <AvatarImage src={participant.avatar} alt={alt} /> : null}
              <AvatarFallback className="rounded-full bg-fill-quaternary font-semibold text-[10px] text-text-secondary">
                {initials}
              </AvatarFallback>
            </Avatar>
          );
        })}
      </div>
      {hiddenCount > 0 && <div className="font-bold text-[10px] text-text-tertiary">+{hiddenCount}</div>}
    </div>
  );
};
