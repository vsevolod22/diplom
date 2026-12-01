import { normalizeSearchQuery } from '@/shared/utils';

import type { HelpCenterFaqTopicGroup } from '../types/help-center';

/**
 * Фильтрует FAQ-группы по строке поиска без изменения исходного массива.
 * @param topics Локализованные группы FAQ.
 * @param searchValue Значение поиска из UI.
 * @returns Только те группы, где после фильтрации остались элементы.
 */
export const filterHelpCenterFaqTopics = (
  topics: readonly HelpCenterFaqTopicGroup[],
  searchValue: string,
): HelpCenterFaqTopicGroup[] => {
  // Нормализуем поисковый запрос один раз перед фильтрацией.
  const normalizedQuery = normalizeSearchQuery(searchValue);

  if (!normalizedQuery) {
    // При пустом запросе возвращаем копию исходного массива.
    return [...topics];
  }

  return topics.reduce<HelpCenterFaqTopicGroup[]>((filteredTopics, topic) => {
    // Поиск идёт по объединённому тексту вопроса и ответа.
    const items = topic.items.filter((item) =>
      `${item.question} ${item.answer}`.toLowerCase().includes(normalizedQuery),
    );

    if (items.length > 0) {
      // В результат попадают только группы с оставшимися пунктами.
      filteredTopics.push({
        ...topic,
        items,
      });
    }

    return filteredTopics;
  }, []);
};
