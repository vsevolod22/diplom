import { Button } from '@/shared/ui';
import { useTranslation } from 'react-i18next';
import { MeetingHeaderSectionSkeleton } from '../modules/MeetingHeaderSectionSkeleton';
import { MeetingRecordingSectionSkeleton } from '../modules/MeetingRecordingSectionSkeleton';

interface MeetingPageStateProps {
  onBack: () => void;
  errorMessage?: string | null;
  isError?: boolean;
}

const MeetingPageNotFoundBase = ({ onBack, errorMessage, isError }: MeetingPageStateProps) => {
  const { t } = useTranslation('meetings');

  return (
    <div className="flex min-h-full flex-1 flex-col items-center justify-center gap-4 px-4 py-6 text-center lg:px-11 lg:py-10">
      <h2 className="font-semibold text-2xl text-text-tertiary lg:text-3xl">{t('view.not_found.title')}</h2>
      {isError && (
        <p className="max-w-md font-medium text-sm text-text-secondary lg:text-base">
          {errorMessage ?? t('view.not_found.error')}
        </p>
      )}
      <Button variant="primary" size="md" className="px-4 py-2 font-semibold text-on-primary text-sm" onClick={onBack}>
        {t('view.not_found.back')}
      </Button>
    </div>
  );
};

/**
 * Показывает состояние отсутствующей встречи с кнопкой возврата.
 * Принимает callback возврата и текст ошибки, возвращает JSX not-found состояния.
 */
export const MeetingPageNotFoundState = ({ onBack, errorMessage, isError = false }: MeetingPageStateProps) => (
  <MeetingPageNotFoundBase onBack={onBack} errorMessage={errorMessage} isError={isError} />
);

/**
 * Показывает состояние запрета доступа к встрече.
 * Принимает callback возврата и возвращает JSX forbidden-состояния.
 */
export const MeetingPageForbiddenState = ({ onBack }: MeetingPageStateProps) => (
  <MeetingPageNotFoundBase onBack={onBack} isError={true} />
);

/**
 * Показывает skeleton страницы встречи во время загрузки.
 * Возвращает JSX состояния загрузки встречи.
 */
export const MeetingPageLoadingState = () => (
  <div className="flex flex-1 flex-col gap-8 px-4 py-6 lg:px-11 lg:py-10 xl:max-w-280 mx-auto">
    <MeetingHeaderSectionSkeleton />
    <MeetingRecordingSectionSkeleton />
  </div>
);
