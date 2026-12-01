import { useTranslation } from 'react-i18next';
import { RadioGroup, RadioGroupItem } from '@/shared/ui';
import { type Language } from '@/shared/constants/language';

interface LanguageOption {
  value: Language;
  labelKey: string;
}

interface LanguageRadioGroupProps {
  value: Language;
  onChange?: (value: Language) => void;
}

const LANGUAGE_OPTIONS: LanguageOption[] = [
  { value: 'ru', labelKey: 'sections.language.options.ru' },
  { value: 'en', labelKey: 'sections.language.options.en' },
];

/**
 * Группа радио-кнопок для выбора языка
 * Использует shadcn RadioGroup с кастомной стилизацией
 */
export const LanguageRadioGroup = ({ value, onChange }: LanguageRadioGroupProps) => {
  const { t } = useTranslation('settings');

  return (
    <RadioGroup value={value} onValueChange={onChange} className="flex gap-6">
      {LANGUAGE_OPTIONS.map((lang) => (
        <label key={lang.value} className="flex cursor-pointer items-center gap-3">
          <RadioGroupItem value={lang.value} />
          <span className="font-medium text-sm text-text-tertiary leading-tight lg:text-base lg:leading-normal">
            {t(lang.labelKey)}
          </span>
        </label>
      ))}
    </RadioGroup>
  );
};
