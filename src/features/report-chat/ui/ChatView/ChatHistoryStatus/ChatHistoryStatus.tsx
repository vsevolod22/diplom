import type { ScanStatus } from '@/shared/api/scans/scanTransport';
import { Button } from '@/shared/ui/actions/Button';
import { Alert } from '@/shared/ui/feedback/Alert';
import type { ChatAction } from '../chatViewState';

type Props = {
  state: ScanStatus['state'];
  reading: boolean;
  hasSnapshot: boolean;
  message?: string;
  retry?: ChatAction;
};

export function ChatHistoryStatus({ state, reading, hasSnapshot, message, retry }: Props) {
  return (
    <>
      {['partial', 'failed', 'cancelled'].includes(state) ? (
        <p className="scan-chat-report-note">ИИ может ошибаться. Проверяйте ответы по источникам и отчёту.</p>
      ) : null}
      {reading && !hasSnapshot ? (
        <div className="scan-chat-skeleton" aria-hidden="true">
          {[0, 1, 2].map((index) => (
            <div key={index} className={`scan-chat-skeleton__bubble scan-chat-skeleton__bubble--${index}`}>
              <span />
              <span />
              <span />
            </div>
          ))}
        </div>
      ) : null}
      {reading && hasSnapshot ? (
        <Alert tone="warning">До конца проверки показана предыдущая история. Отправка приостановлена.</Alert>
      ) : null}
      {message ? (
        <p role="status" className="scan-chat-status">
          {message}
        </p>
      ) : null}
      {retry ? (
        <div className="scan-chat-feedback">
          <Button type="button" variant="secondary" disabled={retry.disabled} onClick={retry.onClick}>
            Повторить загрузку
          </Button>
        </div>
      ) : null}
    </>
  );
}
