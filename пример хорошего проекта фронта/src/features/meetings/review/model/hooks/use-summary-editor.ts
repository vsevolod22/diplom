import { ru } from '@blocknote/core/locales';
import { useCreateBlockNote } from '@blocknote/react';

import type { MeetingSummaryResponse } from '@/features/meetings/core';

import { blocksFromSummary } from '../form/edit-review-form.control';

// Берем ru и обнуляем все subtext в slash_menu
const dictionary: typeof ru = {
  ...ru,
  slash_menu: Object.fromEntries(
    Object.entries(ru.slash_menu).map(([key, item]) => {
      if (item && typeof item === 'object' && 'subtext' in item) {
        return [key, { ...(item as any), subtext: '' }];
      }
      return [key, item];
    }),
  ) as typeof ru.slash_menu,
};

/**
 * Инициализирует редактор BlockNote для сводки.
 * Принимает начальный снапшот summary только для первого рендера.
 * Возвращает экземпляр editor, готовый к использованию.
 */
export const useSummaryEditor = (summary?: MeetingSummaryResponse | null) =>
  useCreateBlockNote({
    initialContent: blocksFromSummary(summary ?? null),
    dictionary,
  });
