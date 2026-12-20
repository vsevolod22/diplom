import { REPORT_ECOSYSTEMS } from '@/shared/api/scans/publicImageProfile';

export function EcosystemSelect({
  placeholder,
  value,
  onChange,
}: {
  placeholder: string;
  value?: string;
  onChange?: (value: string) => void;
}) {
  return (
    <select
      name="ecosystem"
      value={value}
      defaultValue={value === undefined ? '' : undefined}
      onChange={onChange ? (event) => onChange(event.currentTarget.value) : undefined}
      required
    >
      <option value="" disabled>
        {placeholder}
      </option>
      {REPORT_ECOSYSTEMS.map((ecosystem) => (
        <option key={ecosystem} value={ecosystem}>
          {ecosystem}
        </option>
      ))}
    </select>
  );
}
