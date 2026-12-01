import { type ColumnDef } from '@tanstack/react-table';
import { type TFunction } from 'i18next';
import { LoaderCircle, Trash } from 'lucide-react';

import { Avatar, AvatarFallback, AvatarImage, Button } from '@/shared/ui';
import { cn } from '@/shared/utils';

import { buildParticipantDisplayMeta } from '../model/utils/participant-display';
import { normalizeParticipantRoleKey } from '../model/utils/participants';
import type {
  ColumnKey,
  Participant,
  ParticipantRoleKey,
  ParticipantsColumnsConfig,
} from '../model/types';

export type ParticipantsColumnHandlers = {
  onRemoveParticipant?: (id: string) => void;
  isRemoveDisabled?: (participant: Participant) => boolean;
  pendingRemoveParticipantId?: string | null;
};

const PARTICIPANT_ROLE_TRANSLATION_KEYS = {
  super_admin: 'role_values.super_admin',
  admin: 'role_values.admin',
  user: 'role_values.user',
} as const satisfies Record<ParticipantRoleKey, string>;

const resolveParticipantRoleLabel = (
  participant: Participant,
  value: string | null | undefined,
  t: TFunction<'participants'>,
): string => {
  const roleKey =
    normalizeParticipantRoleKey(participant.roleKey) ?? normalizeParticipantRoleKey(value);

  if (roleKey) {
    return t(PARTICIPANT_ROLE_TRANSLATION_KEYS[roleKey]);
  }

  return value ?? t('columns.role_empty');
};

// Строит колонку с именем, аватаром и fallback-инициалами.
const buildNameColumn = (
  label: string | undefined,
  handlers: ParticipantsColumnHandlers,
  t: TFunction<'participants'>,
): ColumnDef<Participant> => ({
  accessorKey: 'name',
  size: 300,
  header: label,
  cell: ({ row }) => {
    const participant = row.original;
    const isPendingRemove = handlers.pendingRemoveParticipantId === participant.id;
    const display = buildParticipantDisplayMeta({
      source: participant,
      fallbackName: t('fallback_name'),
    });
    const { displayName, initials } = display;

    return (
      <div className={cn('flex items-center gap-2.5 transition-opacity duration-200', isPendingRemove && 'opacity-50')}>
        <Avatar className="size-8 rounded-lg bg-fill-tertiary">
          {participant.avatar ? (
            <AvatarImage src={participant.avatar} alt={displayName} className="rounded-lg" />
          ) : null}
          <AvatarFallback className="rounded-lg bg-fill-quaternary font-semibold text-text-secondary text-xs uppercase">
            {initials}
          </AvatarFallback>
        </Avatar>
        <span className="font-medium text-sm text-text-quaternary leading-[1.4]">{displayName}</span>
      </div>
    );
  },
});

// Строит колонку с должностью участника.
const buildPositionColumn = (
  label: string | undefined,
  handlers: ParticipantsColumnHandlers,
  t: TFunction<'participants'>,
): ColumnDef<Participant> => ({
  accessorKey: 'position',
  header: label,
  cell: ({ row, getValue }) => {
    const value = getValue<string | null | undefined>();
    const participant = row.original;
    const isPendingRemove = handlers.pendingRemoveParticipantId === participant.id;
    return (
      <span
        className={cn(
          'font-medium text-sm text-text-secondary leading-[1.4] transition-opacity duration-200',
          isPendingRemove && 'opacity-50',
        )}
      >
        {value ?? t('columns.position_empty')}
      </span>
    );
  },
});

// Строит колонку с ролью и кнопкой удаления участника.
const buildRoleColumn = (
  label: string | undefined,
  handlers: ParticipantsColumnHandlers,
  t: TFunction<'participants'>,
): ColumnDef<Participant> => ({
  accessorKey: 'role',
  header: label,
  cell: ({ row, getValue }) => {
    const value = getValue<string | null | undefined>();
    const participant = row.original;
    const isPendingRemove = handlers.pendingRemoveParticipantId === participant.id;
    const isDisabled = handlers.isRemoveDisabled?.(participant) ?? false;
    const showRemove = Boolean(handlers.onRemoveParticipant);
    const displayRole = resolveParticipantRoleLabel(participant, value, t);

    return (
      <div
        className={cn(
          'flex items-center justify-end transition-opacity duration-200 md:gap-2',
          isPendingRemove && 'opacity-50',
        )}
      >
        <span className="font-medium text-sm text-text-secondary leading-[1.4]">{displayRole}</span>
        {showRemove ? (
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="size-6 text-text-secondary hover:text-danger"
            disabled={isDisabled || isPendingRemove}
            onClick={() => {
              if (!isDisabled) {
                handlers.onRemoveParticipant?.(participant.id);
              }
            }}
            aria-label={t('actions.remove')}
          >
            {isPendingRemove ? <LoaderCircle className="size-4 animate-spin" /> : <Trash className="size-4" />}
          </Button>
        ) : null}
      </div>
    );
  },
});

/**
 * Собирает набор колонок таблицы участников с учётом пользовательской конфигурации.
 * @param defaultColumns Базовый список колонок, которые нужно показать.
 * @param config Переопределение заголовков/опций колонок.
 * @param handlers Хендлеры для действий в колонках (например, удаление).
 * @returns Массив ColumnDef для tanstack-table.
 */
export const createColumns = (
  t: TFunction<'participants'>,
  defaultColumns: ColumnKey[],
  config: ParticipantsColumnsConfig | undefined,
  handlers: ParticipantsColumnHandlers,
): ColumnDef<Participant>[] => {
  const userConfig = config ?? {};
  const selectedKeys = new Set<ColumnKey>([...defaultColumns, ...(Object.keys(userConfig) as ColumnKey[])]);

  const columns: ColumnDef<Participant>[] = [];

  if (selectedKeys.has('name')) {
    columns.push(buildNameColumn(userConfig.name?.label ?? t('columns.name'), handlers, t));
  }

  if (selectedKeys.has('position')) {
    columns.push(buildPositionColumn(userConfig.position?.label ?? t('columns.position'), handlers, t));
  }

  if (selectedKeys.has('role')) {
    columns.push(buildRoleColumn(userConfig.role?.label ?? t('columns.role'), handlers, t));
  }

  return columns;
};
