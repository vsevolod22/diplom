import { useId, useRef, useState, type FormEvent } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { Upload, X } from 'lucide-react';
import type { LiveContext } from '@/features/scans/liveScanContext';
import { useScanSession } from '@/shared/api/auth/useScanSession';
import { Button } from '@/shared/ui/actions/Button';
import { CopyReportText } from '@/shared/ui/actions/CopyReportText';
import { InlineStatus } from '@/shared/ui/feedback/InlineStatus';
import '@/shared/ui/dialogs/scan-info-dialog.css';
import { saveImageCommand, type Attachment, type Selection } from '../../model/archiveInput';
import { useArchiveUpload } from '../../model/useArchiveUpload';
import { UploadField } from '../UploadField/UploadField';
import './archive-upload.css';

type Props = { scope: LiveContext['scope']; disabled: boolean };
const optional = ['dockerfile', 'signature'] as const;

export function ArchiveUpload({ scope, disabled }: Props) {
  const session = useScanSession();

  if (!session.subject || session.subject !== scope[2] || session.generation !== scope[1]) {
    return null;
  }

  return (
    <Dialog.Root key={session.generation}>
      <Dialog.Trigger asChild>
        <Button type="button" className="archive-upload-trigger" variant="secondary" disabled={disabled}>
          <Upload size={17} aria-hidden="true" />
          Загрузить образ
        </Button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="scan-info-overlay" />
        <ArchiveDialog scope={scope} />
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function ArchiveDialog({ scope }: Pick<Props, 'scope'>) {
  const id = useId();
  const nameInput = useRef<HTMLInputElement>(null);
  const extras = useRef<HTMLDetailsElement>(null);
  const launch = useRef<HTMLButtonElement>(null);
  const [name, setName] = useState('');
  const [validateName, setValidateName] = useState(false);
  const [files, setFiles] = useState<Record<Attachment, Selection>>({
    archive: {},
    dockerfile: {},
    signature: {},
  });
  const upload = useArchiveUpload(scope);
  const pending = upload.progress !== null;
  const command = saveImageCommand(name);
  const invalidName = validateName && !command;
  const count = optional.filter((kind) => files[kind].file).length;

  function field(kind: Attachment) {
    return (
      <UploadField
        key={kind}
        kind={kind}
        selection={files[kind]}
        disabled={pending}
        onChange={(selection) => {
          upload.clearFeedback();
          setFiles((previous) => ({ ...previous, [kind]: selection }));
        }}
      />
    );
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (pending) {
      return;
    }

    setValidateName(true);

    if (!command) {
      nameInput.current?.focus();

      return;
    }

    if (!files.archive.file) {
      if (!files.archive.error) {
        setFiles({ ...files, archive: { error: 'Выберите архив .tar.' } });
      }

      event.currentTarget.querySelector<HTMLButtonElement>('[name="archive"]')?.focus();

      return;
    }

    const invalid = optional.find((kind) => files[kind].error);

    if (invalid) {
      if (extras.current) {
        extras.current.open = true;
      }

      event.currentTarget.querySelector<HTMLButtonElement>(`[name="${invalid}"]`)?.focus();

      return;
    }

    void upload.submit({
      imageReference: name,
      archive: files.archive.file,
      dockerfile: files.dockerfile.file,
      signature: files.signature.file,
    });
  }

  return (
    <Dialog.Content
      className="scan-info-dialog archive-upload"
      aria-modal="true"
      onOpenAutoFocus={(event) => {
        event.preventDefault();
        nameInput.current?.focus();
      }}
      onPointerDownOutside={(event) => {
        if (pending) {
          event.preventDefault();
        }
      }}
    >
      <header className="scan-info-dialog__header">
        <Dialog.Title className="scan-info-dialog__title">Загрузить образ</Dialog.Title>
        <Dialog.Close className="archive-upload__icon" aria-label="Закрыть">
          <X size={20} aria-hidden="true" />
        </Dialog.Close>
      </header>
      <form className="scan-info-dialog__body" noValidate onSubmit={submit}>
        <div className="archive-upload__reference">
          <label htmlFor={id}>Имя образа</label>
          <input
            ref={nameInput}
            id={id}
            type="text"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            placeholder="my-app:latest"
            required
            readOnly={pending}
            value={name}
            aria-invalid={invalidName}
            aria-describedby={invalidName ? `${id}-error` : undefined}
            onBlur={() => {
              if (name) {
                setValidateName(true);
              }
            }}
            onChange={(event) => {
              upload.clearFeedback();
              setName(event.target.value);
            }}
          />
          {invalidName && (
            <p id={`${id}-error`} role="alert">
              Укажите имя образа, например my-app:latest.
            </p>
          )}
          {command && (
            <div className="archive-upload__command">
              <code>{command}</code>
              <CopyReportText key={command} label="Скопировать команду" getText={() => command} />
            </div>
          )}
        </div>
        {field('archive')}
        <details ref={extras}>
          <summary>Дополнительные файлы{count ? ` (${count})` : ''}</summary>
          {optional.map(field)}
        </details>
        <Dialog.Description className={pending ? 'sr-only' : undefined}>
          Файлы отправятся на сервер и будут удалены после анализа.
        </Dialog.Description>
        {pending && (
          <div className="archive-upload__progress">
            <InlineStatus>
              {upload.progress === 100 ? 'Ожидаем подтверждения…' : `Загрузка: ${upload.progress}%`}
            </InlineStatus>
            <Button
              type="button"
              variant="ghost"
              onClick={(event) => {
                if (event.currentTarget === document.activeElement) {
                  launch.current?.focus();
                }

                upload.cancel();
              }}
            >
              {upload.progress === 100 ? 'Прекратить ожидание' : 'Отменить загрузку'}
            </Button>
            <progress aria-label="Загрузка файлов" value={upload.progress ?? 0} max={100} />
          </div>
        )}
        {upload.sentWithoutConfirmation && (
          <InlineStatus>Файлы уже отправлены. Проверьте историю перед повторным запуском.</InlineStatus>
        )}
        {upload.error && <p role="alert">{upload.error}</p>}
        <Button ref={launch} type="submit" aria-disabled={pending || undefined}>
          Запустить проверку
        </Button>
      </form>
    </Dialog.Content>
  );
}
