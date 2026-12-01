import { InfoAlert, Skeleton } from '@/shared/ui';
import { cn } from '@/shared/utils';
import { getCoreRowModel, useReactTable } from '@tanstack/react-table';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import {
  isParticipantsRemovalEnabled,
  isParticipantsToolbarVisible,
  selectParticipantsIsToolbarLoading,
} from '../model/store/selectors';
import {
  ParticipantsManagerStoreProvider,
  useParticipantsManagerStore,
} from '../model/store/store';
import type { ColumnKey } from '../model/types';
import type { ParticipantsManagerProps } from '../model/ui-types';
import { ParticipantsList } from '../ui/ParticipantsList';
import { ParticipantsToolbar } from '../ui/ParticipantsToolbar';
import { createColumns, type ParticipantsColumnHandlers } from '../ui/participantColumns';

const DEFAULT_COLUMNS: ColumnKey[] = ['name', 'position', 'role'];

/**
 * Отображает таблицу участников с поиском, подсказками и действиями удаления/добавления.
 * @param title Заголовок блока.
 * @param description Дополнительное описание под заголовком.
 * @param badge Текстовый бейдж поверх описания.
 * @param participants Текущий список участников для таблицы.
 * @param isLoading Показывает скелетон вместо списка.
 * @param columnsConfig Конфигурация колонок (подписи, порядок).
 * @param columns Пользовательские колонки tanstack-table.
 * @param searchPlaceholder Плейсхолдер строки поиска.
 * @param onSearch Хук внешнего поиска участников.
 * @param onAddParticipant Добавление участника из подсказки.
 * @param onRemoveParticipant Удаление участника из списка.
 * @param isRemoveDisabled Отключение кнопки удаления для конкретной строки.
 * @param className Дополнительные классы контейнера.
 * @returns Контейнер управления участниками с тулбаром и таблицей.
 */
export const ParticipantsManager = ({
  title,
  description,
  badge,
  participants,
  isLoading = false,
  columnsConfig,
  columns,
  withBorder = false,
  className,
  toolbar,
  removal = { kind: 'disabled' },
}: ParticipantsManagerProps) => {
  return (
    <ParticipantsManagerStoreProvider
      uiConfig={{
        currentUserId: isParticipantsToolbarVisible(toolbar) ? (toolbar.currentUserId ?? null) : null,
        isAddingParticipant: isParticipantsToolbarVisible(toolbar) ? (toolbar.isAdding ?? false) : false,
        isToolbarLoading: isParticipantsToolbarVisible(toolbar) ? (toolbar.isLoading ?? false) : false,
      }}
    >
      <ParticipantsManagerContent
        title={title}
        description={description}
        badge={badge}
        participants={participants}
        isLoading={isLoading}
        columnsConfig={columnsConfig}
        columns={columns}
        withBorder={withBorder}
        className={className}
        toolbar={toolbar}
        removal={removal}
      />
    </ParticipantsManagerStoreProvider>
  );
};

type ParticipantsManagerContentProps = Omit<ParticipantsManagerProps, 'toolbar' | 'removal'> & {
  toolbar: ParticipantsManagerProps['toolbar'];
  removal: NonNullable<ParticipantsManagerProps['removal']>;
};

const ParticipantsManagerContent = ({
  title,
  description,
  badge,
  participants,
  isLoading = false,
  columnsConfig,
  columns,
  withBorder = false,
  className,
  toolbar,
  removal,
}: ParticipantsManagerContentProps) => {
  const { t } = useTranslation('participants');
  const isToolbarLoading = useParticipantsManagerStore(selectParticipantsIsToolbarLoading);
  const removalEnabled = isParticipantsRemovalEnabled(removal);

  // Коллбеки колонок таблицы (удаление и запрет удаления).
  const columnHandlers = useMemo<ParticipantsColumnHandlers>(
    () => ({
      onRemoveParticipant: removalEnabled
        ? (id) => {
            void removal.onRemoveParticipant(id);
          }
        : undefined,
      isRemoveDisabled: removalEnabled ? removal.isRemoveDisabled : undefined,
      pendingRemoveParticipantId: removalEnabled ? (removal.pendingParticipantId ?? null) : null,
    }),
    [removal, removalEnabled],
  );

  // Конфигурирует список колонок таблицы (кастомные или по умолчанию).
  const tableColumns = useMemo(() => {
    if (columns) {
      return columns;
    }
    return createColumns(t, DEFAULT_COLUMNS, columnsConfig, columnHandlers);
  }, [columns, columnsConfig, columnHandlers, t]);

  // Инициализирует таблицу участников.
  const table = useReactTable({
    data: participants,
    columns: tableColumns,
    getCoreRowModel: getCoreRowModel(),
  });

  return (
    <article className={cn('flex flex-col gap-6', className)}>
      <div className="flex flex-col gap-2">
        {title && <div className="font-semibold text-sm text-text-tertiary tracking-wide">{title}</div>}
        {description && (
          <p className="font-inter font-medium text-sm text-text-secondary leading-5">{description}</p>
        )}
        {badge && <InfoAlert text={badge.text} className="mt-2 outline-primary" />}
      </div>
      <div
        className={cn(
          'flex h-100 flex-col gap-5 overflow-y-auto',
          withBorder && 'rounded-2xl border border-fill-quaternary p-4',
        )}
      >
        {isToolbarLoading ? (
          <Skeleton className="h-9 w-full rounded-lg" />
        ) : isParticipantsToolbarVisible(toolbar) ? (
          <ParticipantsToolbar
            onSearch={toolbar.onSearch}
            onAddParticipant={toolbar.onAddParticipant}
            placeholder={toolbar.searchPlaceholder ?? t('search_placeholder')}
            selectedParticipantIds={participants.map((participant) => participant.id)}
          />
        ) : null}
        <ParticipantsList table={table} tableColumnsLength={tableColumns.length} isLoading={isLoading} />
      </div>
    </article>
  );
};

export type { ParticipantsManagerProps } from '../model/ui-types';
