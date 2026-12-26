import type { ArchiveCheck } from '@/shared/api/scans/archiveTransport';
import { severity } from '../findings';

export function FindingList({ findings }: Pick<ArchiveCheck, 'findings'>) {
  return (
    <ul>
      {findings.map((row, index) => (
        <li key={index}>
          <span data-severity={row.severity}>{severity[row.severity]}</span>
          <div>
            {row.title}
            {row.detail ? <p>{row.detail}</p> : null}
          </div>
        </li>
      ))}
    </ul>
  );
}
