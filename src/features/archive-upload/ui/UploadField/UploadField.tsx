import { useId, useRef, useState } from 'react';
import { FileCheck2, Paperclip, Upload, X } from 'lucide-react';
import { attachments, selectFile, type Attachment, type Selection } from '../../model/archiveInput';

type Props = {
  kind: Attachment;
  selection: Selection;
  disabled: boolean;
  onChange: (selection: Selection) => void;
};

export function UploadField({ kind, selection, disabled, onChange }: Props) {
  const id = useId();
  const picker = useRef<HTMLInputElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const [dragging, setDragging] = useState(false);
  const { label, extension, limit } = attachments[kind];
  const { file, error } = selection;
  const archive = kind === 'archive';
  const Icon = file ? FileCheck2 : archive ? Upload : Paperclip;

  return (
    <div className="archive-field" data-kind={kind}>
      <input
        ref={picker}
        type="file"
        hidden
        aria-label={label}
        accept={extension || undefined}
        disabled={disabled}
        onChange={({ currentTarget }) => {
          if (currentTarget.files?.length) {
            onChange(selectFile(kind, currentTarget.files));
            currentTarget.value = '';
          }
        }}
      />
      <button
        ref={button}
        type="button"
        name={kind}
        className="archive-field__picker"
        aria-label={`${file ? 'Заменить' : 'Выбрать'}: ${label}`}
        aria-describedby={id}
        aria-invalid={!!error}
        disabled={disabled}
        data-dragging={dragging || undefined}
        onClick={() => picker.current?.click()}
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(!disabled);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);

          if (!disabled) {
            onChange(selectFile(kind, event.dataTransfer.files));
          }
        }}
      >
        <Icon size={archive ? 22 : 17} aria-hidden="true" />
        <span id={id}>
          {file ? <bdi>{file.name}</bdi> : archive ? 'Выберите или перетащите архив' : label}
          <small>
            {extension || (file ? label : '')} до {limit}
          </small>
          {error && <span role="alert">{error}</span>}
        </span>
      </button>
      {(file || error) && (
        <button
          type="button"
          className="archive-upload__icon"
          aria-label={`Убрать: ${label}`}
          disabled={disabled}
          onClick={() => {
            onChange({});
            button.current?.focus();
          }}
        >
          <X size={17} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
