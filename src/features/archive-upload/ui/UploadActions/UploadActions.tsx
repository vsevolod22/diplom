import { useRef } from 'react';
import { Button } from '@/shared/ui/actions/Button';
import { InlineStatus } from '@/shared/ui/feedback/InlineStatus';

type Props = {
  progress: number | null;
  cancel: () => void;
  sentWithoutConfirmation: boolean;
  error: string | null;
};

export function UploadActions({ progress, cancel, sentWithoutConfirmation, error }: Props) {
  const launch = useRef<HTMLButtonElement>(null);
  const pending = progress !== null;
  const waiting = progress === 100;

  return (
    <>
      {pending && (
        <div className="archive-upload__progress">
          <InlineStatus>{waiting ? 'Ожидаем подтверждения…' : `Загрузка: ${progress}%`}</InlineStatus>
          <Button
            type="button"
            variant="ghost"
            onClick={(event) => {
              if (event.currentTarget === document.activeElement) {
                launch.current?.focus();
              }

              cancel();
            }}
          >
            {waiting ? 'Прекратить ожидание' : 'Отменить загрузку'}
          </Button>
          <progress aria-label="Загрузка файлов" value={progress} max={100} />
        </div>
      )}
      {sentWithoutConfirmation && (
        <InlineStatus>Файлы уже отправлены. Проверьте историю перед повторным запуском.</InlineStatus>
      )}
      {error && <p role="alert">{error}</p>}
      <Button ref={launch} type="submit" aria-disabled={pending || undefined}>
        Запустить проверку
      </Button>
    </>
  );
}
