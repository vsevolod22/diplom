import type { ChangeEvent } from 'react';
import { REPORT_ECOSYSTEMS } from '@/shared/api/scans/publicImageProfile';
import { Button } from '@/shared/ui/actions/Button';
import { PackageEvidence } from '../PackageEvidence/PackageEvidence';
import type { ReleaseSummaryData } from '../releaseSummaryTypes';
import { useBulletinForm, type BulletinFieldName } from '../useBulletinForm';

type FieldProps = {
  id: string;
  name: BulletinFieldName;
  label: string;
  value: string;
  error?: string;
  change: (value: string) => void;
};

function BulletinField({ id, name, label, value, error, change }: FieldProps) {
  const inputId = `${id}-input`;
  const attributes = {
    id: inputId,
    'aria-invalid': error ? true : undefined,
    'aria-describedby': error ? id : undefined,
    name,
  };
  function onChange(event: ChangeEvent<HTMLInputElement | HTMLSelectElement>) {
    change(event.target.value);
  }

  return (
    <div>
      <label htmlFor={inputId}>{label}</label>
      {name === 'ecosystem' ? (
        <select {...attributes} value={value} onChange={onChange}>
          <option value="">Выберите</option>
          {REPORT_ECOSYSTEMS.map((ecosystem) => (
            <option key={ecosystem}>{ecosystem}</option>
          ))}
        </select>
      ) : (
        <input {...attributes} autoComplete="off" spellCheck={false} value={value} onChange={onChange} />
      )}
      {error ? (
        <span id={id} className="scan-compare__error" role="alert">
          {error}
        </span>
      ) : null}
    </div>
  );
}

export function BulletinPackage(props: ReleaseSummaryData) {
  const { open, setOpen, field, submit, query } = useBulletinForm();

  return (
    <details
      className="scan-release-summary__bulletin"
      open={open}
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary>Проверить версию пакета из бюллетеня</summary>
      <form onSubmit={submit}>
        <fieldset className="scan-release-summary__fields" aria-label="Координаты пакета">
          <BulletinField label="Экосистема" {...field('ecosystem')} />
          <BulletinField label="Имя пакета" {...field('name')} />
          <BulletinField label="Точная версия" {...field('version')} />
          <Button variant="secondary" type="submit">
            Сверить с SBOM
          </Button>
        </fieldset>
        <div className="scan-release-summary__package-result" aria-live="polite">
          {query ? <PackageEvidence {...props} query={query} /> : null}
        </div>
      </form>
    </details>
  );
}
