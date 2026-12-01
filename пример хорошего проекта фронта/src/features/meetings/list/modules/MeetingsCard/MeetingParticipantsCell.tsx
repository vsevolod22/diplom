import { ChevronDown } from 'lucide-react';

import {
  Avatar,
  AvatarFallback,
  AvatarImage,
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '@/shared/ui';
import { getInitials } from '@/shared/utils';

import type { TFunction } from 'i18next';
import type { MeetingParticipant } from './MeetingsCard';

interface MeetingParticipantsCellProps {
  participants: MeetingParticipant[];
  t: TFunction<'meetings'>;
}

/**
 * Показывает compact-превью участников встречи и полный список в dropdown.
 * @param participants Список участников для аватаров и раскрывающегося меню.
 * @returns JSX кнопки с аватарами и списка участников встречи.
 */
export const MeetingParticipantsCell = ({ participants, t }: MeetingParticipantsCellProps) => {
  const visibleParticipants = participants.slice(0, 3);
  const hiddenCount = Math.max(participants.length - visibleParticipants.length, 0);
  const hasParticipants = participants.length > 0;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          className="items-center gap-2.5 bg-transparent p-0 text-base hover:bg-transparent hover:text-text-primary active:bg-transparent"
          onClick={(event) => {
            event.stopPropagation();
          }}
        >
          <div className="flex items-center gap-2">
            {hasParticipants ? (
              <>
                <div className="-space-x-2 flex *:data-[slot=avatar]:ring-2 *:data-[slot=avatar]:ring-background">
                  {visibleParticipants.map((participant) => {
                    const initials =
                      getInitials(participant.name ?? participant.email ?? participant.id) || '??';
                    const alt = participant.name ?? participant.email ?? t('card.participant_fallback');

                    return (
                      <Avatar key={participant.id} size="sm" className="size-8 rounded-full">
                        {participant.avatar ? <AvatarImage src={participant.avatar} alt={alt} /> : null}
                        <AvatarFallback className="rounded-full bg-fill-quaternary font-semibold text-text-secondary text-xs uppercase">
                          {initials}
                        </AvatarFallback>
                      </Avatar>
                    );
                  })}
                </div>
                {hiddenCount > 0 ? (
                  <div className="rounded-full bg-fill-tertiary px-2 py-0.5 font-semibold text-text-tertiary text-xs">
                    +{hiddenCount}
                  </div>
                ) : null}
              </>
            ) : (
              <span className="font-medium text-sm text-text-secondary">{t('card.no_participants')}</span>
            )}
          </div>
          <ChevronDown />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        onClick={(event) => {
          event.stopPropagation();
        }}
      >
        {hasParticipants ? (
          participants.map((participant) => {
            const initials = getInitials(participant.name ?? participant.email ?? participant.id) || '??';
            const displayName = participant.name ?? participant.email ?? t('card.participant_fallback');

            return (
              <DropdownMenuItem key={participant.id} className="cursor-default gap-2">
                <Avatar size="sm" className="size-8 rounded-full">
                  {participant.avatar ? <AvatarImage src={participant.avatar} alt={displayName} /> : null}
                  <AvatarFallback className="rounded-full bg-fill-quaternary font-semibold text-text-secondary text-xs uppercase">
                    {initials}
                  </AvatarFallback>
                </Avatar>
                <div className="flex min-w-0 flex-col">
                  <span className="truncate font-medium text-sm text-text-quaternary">{displayName}</span>
                  {participant.email && participant.email !== displayName ? (
                    <span className="truncate text-text-secondary text-xs">{participant.email}</span>
                  ) : null}
                </div>
              </DropdownMenuItem>
            );
          })
        ) : (
          <DropdownMenuLabel className="text-sm text-text-secondary">
            {t('card.no_participants')}
          </DropdownMenuLabel>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
};
