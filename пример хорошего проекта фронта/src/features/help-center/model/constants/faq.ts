import type { HelpCenterFaqTopicGroup } from '../types/help-center';

type HelpCenterTopicOption = {
  // Значение темы обращения для UI и transport boundary.
  value: string;
  // Ключ перевода подписи темы.
  labelKey: string;
};

export const HELP_CENTER_TOPIC_OPTIONS: readonly HelpCenterTopicOption[] = [
  {
    // Значение темы обращения для UI и transport boundary.
    value: 'interface-question',
    // Ключ перевода подписи темы.
    labelKey: 'topics.interface_question',
  },
  {
    // Значение темы обращения для UI и transport boundary.
    value: 'recording-issue',
    // Ключ перевода подписи темы.
    labelKey: 'topics.recording_issue',
  },
  {
    // Значение темы обращения для UI и transport boundary.
    value: 'transcription-ai-issue',
    // Ключ перевода подписи темы.
    labelKey: 'topics.transcription_ai_issue',
  },
  {
    // Значение темы обращения для UI и transport boundary.
    value: 'access-rights',
    // Ключ перевода подписи темы.
    labelKey: 'topics.access_rights',
  },
  {
    // Значение темы обращения для UI и transport boundary.
    value: 'technical-issue',
    // Ключ перевода подписи темы.
    labelKey: 'topics.technical_issue',
  },
  {
    // Значение темы обращения для UI и transport boundary.
    value: 'suggestion',
    // Ключ перевода подписи темы.
    labelKey: 'topics.suggestion',
  },
  {
    // Значение темы обращения для UI и transport boundary.
    value: 'product-question',
    // Ключ перевода подписи темы.
    labelKey: 'topics.product_question',
  },
  {
    // Значение темы обращения для UI и transport boundary.
    value: 'other',
    // Ключ перевода подписи темы.
    labelKey: 'topics.other',
  },
];

export const HELP_CENTER_FAQ_TOPICS: readonly HelpCenterFaqTopicGroup[] = [
  {
    // Стабильный id группы FAQ.
    id: 'meetings-recordings',
    // Ключ перевода заголовка группы.
    title: 'faq.meetings_recordings.title',
    // FAQ-пункты внутри группы.
    items: [
      {
        // Стабильный id FAQ-пункта.
        id: 'faq-find-fragment',
        // Ключ перевода вопроса.
        question: 'faq.meetings_recordings.items.find_fragment.question',
        // Ключ перевода ответа.
        answer: 'faq.meetings_recordings.items.find_fragment.answer',
      },
      {
        // Стабильный id FAQ-пункта.
        id: 'faq-where-recording',
        // Ключ перевода вопроса.
        question: 'faq.meetings_recordings.items.where_recording.question',
        // Ключ перевода ответа.
        answer: 'faq.meetings_recordings.items.where_recording.answer',
      },
      {
        // Стабильный id FAQ-пункта.
        id: 'faq-processing-delay',
        // Ключ перевода вопроса.
        question: 'faq.meetings_recordings.items.processing_delay.question',
        // Ключ перевода ответа.
        answer: 'faq.meetings_recordings.items.processing_delay.answer',
      },
      {
        // Стабильный id FAQ-пункта.
        id: 'faq-upload-own-audio',
        // Ключ перевода вопроса.
        question: 'faq.meetings_recordings.items.upload_own_audio.question',
        // Ключ перевода ответа.
        answer: 'faq.meetings_recordings.items.upload_own_audio.answer',
      },
    ],
  },
  {
    // Стабильный id группы FAQ.
    id: 'projects-access',
    // Ключ перевода заголовка группы.
    title: 'faq.projects_access.title',
    // FAQ-пункты внутри группы.
    items: [
      {
        // Стабильный id FAQ-пункта.
        id: 'faq-add-colleague',
        // Ключ перевода вопроса.
        question: 'faq.projects_access.items.add_colleague.question',
        // Ключ перевода ответа.
        answer: 'faq.projects_access.items.add_colleague.answer',
      },
      {
        // Стабильный id FAQ-пункта.
        id: 'faq-roles',
        // Ключ перевода вопроса.
        question: 'faq.projects_access.items.roles.question',
        // Ключ перевода ответа.
        answer: 'faq.projects_access.items.roles.answer',
      },
      {
        // Стабильный id FAQ-пункта.
        id: 'faq-limit-access',
        // Ключ перевода вопроса.
        question: 'faq.projects_access.items.limit_access.question',
        // Ключ перевода ответа.
        answer: 'faq.projects_access.items.limit_access.answer',
      },
    ],
  },
  {
    // Стабильный id группы FAQ.
    id: 'transcription-ai',
    // Ключ перевода заголовка группы.
    title: 'faq.transcription_ai.title',
    // FAQ-пункты внутри группы.
    items: [
      {
        // Стабильный id FAQ-пункта.
        id: 'faq-transcription-flow',
        // Ключ перевода вопроса.
        question: 'faq.transcription_ai.items.transcription_flow.question',
        // Ключ перевода ответа.
        answer: 'faq.transcription_ai.items.transcription_flow.answer',
      },
      {
        // Стабильный id FAQ-пункта.
        id: 'faq-transcription-time',
        // Ключ перевода вопроса.
        question: 'faq.transcription_ai.items.transcription_time.question',
        // Ключ перевода ответа.
        answer: 'faq.transcription_ai.items.transcription_time.answer',
      },
      {
        // Стабильный id FAQ-пункта.
        id: 'faq-edit-transcript',
        // Ключ перевода вопроса.
        question: 'faq.transcription_ai.items.edit_transcript.question',
        // Ключ перевода ответа.
        answer: 'faq.transcription_ai.items.edit_transcript.answer',
      },
    ],
  },
  {
    // Стабильный id группы FAQ.
    id: 'technical',
    // Ключ перевода заголовка группы.
    title: 'faq.technical.title',
    // FAQ-пункты внутри группы.
    items: [
      {
        // Стабильный id FAQ-пункта.
        id: 'faq-supported-formats',
        // Ключ перевода вопроса.
        question: 'faq.technical.items.supported_formats.question',
        // Ключ перевода ответа.
        answer: 'faq.technical.items.supported_formats.answer',
      },
      {
        // Стабильный id FAQ-пункта.
        id: 'faq-ui-issues',
        // Ключ перевода вопроса.
        question: 'faq.technical.items.ui_issues.question',
        // Ключ перевода ответа.
        answer: 'faq.technical.items.ui_issues.answer',
      },
    ],
  },
];
