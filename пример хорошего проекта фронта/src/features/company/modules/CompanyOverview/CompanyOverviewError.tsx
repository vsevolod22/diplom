import { Button } from '@/shared/ui';
import { useTranslation } from 'react-i18next';


export interface CompanyOverviewErrorProps {
  message?: string;
  onRetry?: () => void;
}
/**
 * Показывает состояние ошибки обзора компании с сообщением и повторной попыткой.
 * @param message Текст ошибки под заголовком.
 * @param onRetry Коллбек повторной загрузки обзора.
 * @returns Экран ошибки обзора компании.
 */
export const CompanyOverviewError = ({ message, onRetry }: CompanyOverviewErrorProps) =>
  (() => {
    const { t } = useTranslation('company');
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-4 px-4 py-16 text-center">
        <div className="flex flex-col gap-2">
          <h2 className="font-semibold text-2xl text-text-tertiary">{t('overview.error.title')}</h2>
          {message ? <p className="text-sm text-text-secondary">{message}</p> : null}
        </div>
        {onRetry ? (
          <Button variant="primary" onClick={onRetry}>
            {t('overview.error.retry')}
          </Button>
        ) : null}
      </div>
    );
  })();

export default CompanyOverviewError;
