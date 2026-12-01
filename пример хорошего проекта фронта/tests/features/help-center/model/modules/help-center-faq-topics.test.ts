import {
  filterHelpCenterFaqTopics,
  localizeHelpCenterFaqTopics,
} from '@/features/help-center/model/modules/help-center-faq-topics';
import type { HelpCenterFaqTopicGroup } from '@/features/help-center/model/types/help-center';

const createFaqTopics = (): HelpCenterFaqTopicGroup[] => [
  {
    id: 'topic-a',
    title: 'faq.topic_a.title',
    items: [
      { id: 'a1', question: 'faq.a1.question', answer: 'faq.a1.answer' },
      { id: 'a2', question: 'faq.a2.question', answer: 'faq.a2.answer' },
    ],
  },
  {
    id: 'topic-b',
    title: 'faq.topic_b.title',
    items: [{ id: 'b1', question: 'faq.b1.question', answer: 'faq.b1.answer' }],
  },
];

describe('help-center faq topics modules', () => {
  it('localizes topic titles and faq items via provided translator', () => {
    const topics = createFaqTopics();
    const translate = (key: string): string => `localized:${key}`;

    const localizedTopics = localizeHelpCenterFaqTopics(topics, translate);

    expect(localizedTopics).toEqual([
      {
        id: 'topic-a',
        title: 'localized:faq.topic_a.title',
        items: [
          {
            id: 'a1',
            question: 'localized:faq.a1.question',
            answer: 'localized:faq.a1.answer',
          },
          {
            id: 'a2',
            question: 'localized:faq.a2.question',
            answer: 'localized:faq.a2.answer',
          },
        ],
      },
      {
        id: 'topic-b',
        title: 'localized:faq.topic_b.title',
        items: [
          {
            id: 'b1',
            question: 'localized:faq.b1.question',
            answer: 'localized:faq.b1.answer',
          },
        ],
      },
    ]);
  });

  it('returns original topics when search query is empty', () => {
    const topics = localizeHelpCenterFaqTopics(createFaqTopics(), (key) => key);

    expect(filterHelpCenterFaqTopics(topics, '   ')).toEqual(topics);
  });

  it('filters faq items by query and removes empty topic groups', () => {
    const topics = [
      {
        id: 'topic-a',
        title: 'A',
        items: [
          { id: 'a1', question: 'Как найти запись?', answer: 'Откройте встречи.' },
          { id: 'a2', question: 'Сколько занимает обработка?', answer: 'Обычно несколько минут.' },
        ],
      },
      {
        id: 'topic-b',
        title: 'B',
        items: [{ id: 'b1', question: 'Роли доступа', answer: 'Настраиваются в проекте.' }],
      },
    ] satisfies HelpCenterFaqTopicGroup[];

    expect(filterHelpCenterFaqTopics(topics, 'обработка')).toEqual([
      {
        id: 'topic-a',
        title: 'A',
        items: [{ id: 'a2', question: 'Сколько занимает обработка?', answer: 'Обычно несколько минут.' }],
      },
    ]);
  });

  it('returns a new array when search query is empty but preserves topic content', () => {
    const topics = localizeHelpCenterFaqTopics(createFaqTopics(), (key) => key);
    const filteredTopics = filterHelpCenterFaqTopics(topics, '');

    expect(filteredTopics).toEqual(topics);
    expect(filteredTopics).not.toBe(topics);
  });
});
