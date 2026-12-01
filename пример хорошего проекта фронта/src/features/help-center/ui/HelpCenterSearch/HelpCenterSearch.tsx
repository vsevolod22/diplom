import { InputGroup, InputGroupAddon, InputGroupInput } from '@/shared/ui';
import { SearchIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

interface HelpCenterSearchProps {
  value: string;
  onValueChange: (value: string) => void;
}

/**
 * Поле поиска по вопросам Help Center.
 * @param value Текущее значение поискового запроса.
 * @param onValueChange Обработчик изменения строки поиска.
 * Возвращает обёртку с input для поиска и визуальным индикатором.
 */
export const HelpCenterSearch = ({ value, onValueChange }: HelpCenterSearchProps) => {
  const { t } = useTranslation('help-center');

  return (
    <InputGroup className="h-10">
      <InputGroupAddon>
        <SearchIcon className="size-5 text-text-secondary" />
      </InputGroupAddon>
      <InputGroupInput
        placeholder={t('search.placeholder')}
        value={value}
        onChange={(event) => onValueChange(event.target.value)}
      />
    </InputGroup>
  );
};
