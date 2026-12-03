import { REPORT_ECOSYSTEMS } from '@/shared/api/scans/publicImageProfile';

export function EcosystemSelect({ placeholder }: { placeholder: string }) {
  return (
    <select name="ecosystem" defaultValue="" required>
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
