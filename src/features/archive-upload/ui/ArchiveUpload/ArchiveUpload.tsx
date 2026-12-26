import { useId, useRef, type FormEvent } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { Upload, X } from 'lucide-react';
import type { LiveContext } from '@/features/scans/liveScanContext';
import { useScanSession } from '@/shared/api/auth/useScanSession';
import { Button } from '@/shared/ui/actions/Button';
import { CopyReportText } from '@/shared/ui/actions/CopyReportText';
import '@/shared/ui/dialogs/scan-info-dialog.css';
import type { Attachment } from '../../model/archiveInput';
import { optionalAttachments } from '../../model/archiveSubmission';
import { useArchiveForm } from '../../model/useArchiveForm';
import { UploadActions } from '../UploadActions/UploadActions';
import { UploadField } from '../UploadField/UploadField';
import './archive-upload.css';

type Props = { scope: LiveContext['scope']; disabled: boolean };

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
  const form = useArchiveForm(scope);
  const { name, command, invalidName, files, count, pending, upload } = form;

  function field(kind: Attachment) {
    return (
      <UploadField
        key={kind}
        kind={kind}
        selection={files[kind]}
        disabled={pending}
        onChange={(selection) => form.changeFile(kind, selection)}
      />
    );
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const invalid = form.submit();

    if (!invalid) {
      return;
    }

    if (invalid === 'name') {
      nameInput.current?.focus();

      return;
    }

    if (invalid !== 'archive' && extras.current) {
      extras.current.open = true;
    }

    event.currentTarget.querySelector<HTMLButtonElement>(`[name="${invalid}"]`)?.focus();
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
            onBlur={form.blurName}
            onChange={form.changeName}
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
          {optionalAttachments.map(field)}
        </details>
        <Dialog.Description className={pending ? 'sr-only' : undefined}>
          Файлы отправятся на сервер и будут удалены после анализа.
        </Dialog.Description>
        <UploadActions
          progress={upload.progress}
          cancel={upload.cancel}
          sentWithoutConfirmation={upload.sentWithoutConfirmation}
          error={upload.error}
        />
      </form>
    </Dialog.Content>
  );
}
