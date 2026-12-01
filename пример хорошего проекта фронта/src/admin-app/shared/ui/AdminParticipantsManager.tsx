import SearchIcon from '@/assets/icons/Search.svg?react';
import { normalizeParticipantRoleKey } from '@/features/participants/model/utils/participants';
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
  Button,
  InfoAlert,
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  Loader,
  Scroller,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/shared/ui';
import { cn, getInitials } from '@/shared/utils';
import { LoaderCircle, Trash } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { AdminParticipant, AdminParticipantSuggestion } from './admin-participants.types';

interface AdminParticipantsManagerProps<TParticipant extends AdminParticipant = AdminParticipant> {
  badge?: {
    text: string;
  };
  className?: string;
  currentUserId?: string | null;
  description?: string;
  hideToolbar?: boolean;
  isAddingParticipant?: boolean;
  isLoading?: boolean;
  isRemoveDisabled?: (participant: TParticipant) => boolean;
  isToolbarLoading?: boolean;
  onAddParticipant: (candidate: AdminParticipantSuggestion) => Promise<void> | void;
  onRemoveParticipant: (participantId: string) => Promise<void> | void;
  onSearch: (query: string) => Promise<AdminParticipantSuggestion[]> | AdminParticipantSuggestion[];
  participants: TParticipant[];
  pendingRemoveParticipantId?: string | null;
  searchPlaceholder?: string;
  showRemoveAction?: boolean;
  title?: string;
}

const PARTICIPANT_ROLE_TRANSLATION_KEYS = {
  super_admin: 'role_values.super_admin',
  admin: 'role_values.admin',
  user: 'role_values.user',
} as const;

const resolveParticipantName = (participant: AdminParticipant) =>
  participant.name ?? participant.email ?? 'Без имени';

export const AdminParticipantsManager = <TParticipant extends AdminParticipant = AdminParticipant>({
  badge,
  className,
  currentUserId = null,
  description,
  hideToolbar = false,
  isAddingParticipant = false,
  isLoading = false,
  isRemoveDisabled,
  isToolbarLoading = false,
  onAddParticipant,
  onRemoveParticipant,
  onSearch,
  participants,
  pendingRemoveParticipantId = null,
  searchPlaceholder = 'Введите email или имя участника',
  showRemoveAction = true,
  title,
}: AdminParticipantsManagerProps<TParticipant>) => {
  const { t } = useTranslation('participants');
  const [query, setQuery] = useState('');

  const resolveParticipantRoleLabel = (participant: AdminParticipant): string => {
    const roleKey =
      normalizeParticipantRoleKey(participant.roleKey) ?? normalizeParticipantRoleKey(participant.role);

    if (roleKey) {
      return t(PARTICIPANT_ROLE_TRANSLATION_KEYS[roleKey]);
    }

    return participant.role ?? t('columns.role_empty');
  };
  const normalizedQuery = query.trim().toLowerCase();
  const filteredParticipants = useMemo(() => {
    if (!normalizedQuery) {
      return participants;
    }

    return participants.filter((participant) => {
      const name = participant.name?.toLowerCase() ?? '';
      const email = participant.email?.toLowerCase() ?? '';

      return name.includes(normalizedQuery) || email.includes(normalizedQuery);
    });
  }, [normalizedQuery, participants]);
  const resolvedSearchPlaceholder = searchPlaceholder || 'Поиск по email или имени участника';

  return (
    <article className={cn('flex flex-col gap-6', className)}>
      {title || description || badge ? (
        <div className="flex flex-col gap-2">
          {title ? (
            <div className="font-semibold text-sm tracking-wide text-text-tertiary">{title}</div>
          ) : null}
          {description ? (
            <p className="font-medium text-sm leading-5 text-text-secondary">{description}</p>
          ) : null}
          {badge ? <InfoAlert text={badge.text} className="mt-2 outline-primary" /> : null}
        </div>
      ) : null}

      <div className="flex h-100 flex-col gap-5 overflow-y-auto">
        {isToolbarLoading ? (
          <Skeleton className="h-9 w-full rounded-lg" />
        ) : !hideToolbar ? (
          <div className="relative">
            <InputGroup className="overflow-hidden border border-fill-quaternary has-[[data-slot=input-group-control]:focus-visible]:border-primary has-[[data-slot=input-group-control]:focus-visible]:ring-0">
              <InputGroupAddon>
                <SearchIcon className="size-5 text-text-secondary" />
              </InputGroupAddon>
              <InputGroupInput
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                }}
                placeholder={resolvedSearchPlaceholder}
                disabled={false}
              />
              {isAddingParticipant ? (
                <InputGroupAddon align="inline-end" className="pr-4">
                  <Loader theme="twin" size="small" classNameIcon="size-4" />
                </InputGroupAddon>
              ) : null}
            </InputGroup>
          </div>
        ) : null}

        <div className="min-h-0 flex-1 rounded-2xl">
          <Scroller className="h-full">
            <Table className="min-w-full text-text-secondary">
              <TableHeader>
                <TableRow className="border-fill-quaternary">
                  <TableHead className="px-0 py-0 font-medium text-sm tracking-wide text-text-secondary">
                    {t('columns.name')}
                  </TableHead>
                  <TableHead className="px-0 py-0 font-medium text-sm tracking-wide text-text-secondary">
                    {t('columns.position')}
                  </TableHead>
                  <TableHead className="px-0 py-0 pr-5 text-right font-medium text-sm tracking-wide text-text-secondary sm:pr-6">
                    {t('columns.role')}
                  </TableHead>
                </TableRow>
              </TableHeader>

              <TableBody className="h-full">
                {isLoading ? (
                  Array.from({ length: 4 }).map((_, rowIndex) => (
                    <TableRow key={`admin-participants-skeleton-${rowIndex}`} className="border-transparent">
                      <TableCell className="py-3">
                        <div className="flex items-center gap-2.5">
                          <Skeleton className="size-8 rounded-lg" />
                          <div className="flex flex-col gap-1">
                            <Skeleton className="h-4 w-32 rounded" />
                            <Skeleton className="h-3 w-20 rounded" />
                          </div>
                        </div>
                      </TableCell>
                      <TableCell className="py-3">
                        <Skeleton className="h-4 w-24 rounded" />
                      </TableCell>
                      <TableCell className="py-3 pr-5 text-right sm:pr-6">
                        <Skeleton className="ml-auto h-4 w-24 rounded" />
                      </TableCell>
                    </TableRow>
                  ))
                ) : filteredParticipants.length > 0 ? (
                  filteredParticipants.map((participant) => {
                    const isPendingRemove = pendingRemoveParticipantId === participant.id;
                    const isDisabled = isRemoveDisabled?.(participant) ?? false;
                    const displayName = resolveParticipantName(participant);

                    return (
                      <TableRow key={participant.id} className="border-transparent">
                        <TableCell className="py-3 pr-4 pl-0 align-middle text-sm">
                          <div
                            className={cn(
                              'flex min-w-0 items-center gap-2.5 transition-opacity duration-200',
                              isPendingRemove && 'opacity-50',
                            )}
                          >
                            <Avatar className="size-8 rounded-lg bg-fill-tertiary">
                              {participant.avatar ? (
                                <AvatarImage
                                  src={participant.avatar}
                                  alt={displayName}
                                  className="rounded-lg"
                                />
                              ) : null}
                              <AvatarFallback className="rounded-lg bg-fill-quaternary font-semibold text-text-secondary text-xs uppercase">
                                {getInitials(displayName)}
                              </AvatarFallback>
                            </Avatar>
                            <div className="min-w-0">
                              <div className="truncate font-medium text-sm text-text-quaternary leading-[1.4]">
                                {displayName}
                              </div>
                              <div className="truncate text-xs text-text-secondary">
                                {participant.email ?? ''}
                              </div>
                            </div>
                          </div>
                        </TableCell>

                        <TableCell className="py-3 pr-4 pl-0 align-middle text-sm">
                          <span
                            className={cn(
                              'font-medium text-sm text-text-secondary leading-[1.4] transition-opacity duration-200',
                              isPendingRemove && 'opacity-50',
                            )}
                          >
                            {participant.position ?? t('columns.position_empty')}
                          </span>
                        </TableCell>

                        <TableCell className="py-3 pr-5 pl-0 text-right align-middle text-sm sm:pr-6">
                          <div
                            className={cn(
                              'flex items-center justify-end transition-opacity duration-200 md:gap-2',
                              isPendingRemove && 'opacity-50',
                            )}
                          >
                            <span className="font-medium text-sm text-text-secondary leading-[1.4]">
                              {resolveParticipantRoleLabel(participant)}
                            </span>
                            {showRemoveAction ? (
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon-sm"
                                className="size-6 text-text-secondary hover:text-danger"
                                disabled={isDisabled || isPendingRemove}
                                onClick={() => {
                                  if (!isDisabled) {
                                    void onRemoveParticipant(participant.id);
                                  }
                                }}
                                aria-label={t('actions.remove')}
                              >
                                {isPendingRemove ? (
                                  <LoaderCircle className="size-4 animate-spin" />
                                ) : (
                                  <Trash className="size-4" />
                                )}
                              </Button>
                            ) : null}
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })
                ) : (
                  <TableRow className="h-full md:h-60">
                    <TableCell colSpan={3} className="h-full text-center text-sm text-text-secondary">
                      Здесь пока пусто.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </Scroller>
        </div>
      </div>
    </article>
  );
};
