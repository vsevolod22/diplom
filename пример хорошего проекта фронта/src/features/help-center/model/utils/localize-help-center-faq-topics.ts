import type { TFunction } from 'i18next';

import type { HelpCenterFaqTopicGroup } from '../types/help-center';

/**
 * Локализует FAQ-группы help-center на уровне model boundary.
 * @param topics Группы FAQ с translation keys.
 * @returns Новый массив FAQ-групп с локализованными title/question/answer.
 */
export const localizeHelpCenterFaqTopics = (
  topics: readonly HelpCenterFaqTopicGroup[],
  translate: TFunction<'help-center'>,
): HelpCenterFaqTopicGroup[] => {
  return topics.map((topic) => ({
    ...topic,
    title: translate(topic.title),
    items: topic.items.map((item) => ({
      ...item,
      question: translate(item.question),
      answer: translate(item.answer),
    })),
  }));
};
