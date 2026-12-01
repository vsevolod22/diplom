import i18n from '@/shared/config/i18n/i18n';

const FALLBACK_TRANSLATIONS = {
  ru: {
    required_full: 'Это поле обязательно для заполнения',
    name_required: 'Введите название проекта',
    description_required: 'Введите краткое описание',
  },
  en: {
    required_full: 'This field is required',
    name_required: 'Enter the project name',
    description_required: 'Enter a short description',
  },
} as const;

const getFallbackLocale = () => (i18n.language?.startsWith('ru') ? 'ru' : 'en');
const fallback = FALLBACK_TRANSLATIONS[getFallbackLocale()];

export const VALIDATION_MESSAGES = {
  required: i18n.t('project:validation.required_full', { defaultValue: fallback.required_full }),
  project_name_required: i18n.t('project:validation.name_required', { defaultValue: fallback.name_required }),
  project_description_required: i18n.t('project:validation.description_required', {
    defaultValue: fallback.description_required,
  }),
} as const;
