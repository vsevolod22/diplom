import * as Tabs from '@radix-ui/react-tabs';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { ArchiveCheck } from '@/shared/api/scans/archiveTransport';
import { GuardedButton } from '@/shared/ui/actions/GuardedButton';
import { FindingList } from '../FindingList/FindingList';
import { groupVulnerabilities, vulnerabilityPage } from '../findings';
import { names } from '../reportView';
import { useReportSearch } from '../useReportSearch';

type VulnerabilityPageProps = {
  findings: ArchiveCheck['findings'];
  query: string;
  page: number;
  onPageChange: (page: number) => void;
};

function VulnerabilityPage({ findings, query, page, onPageChange }: VulnerabilityPageProps) {
  const { rows, start, end, total, paginated } = vulnerabilityPage(findings, query, page);

  return (
    <>
      {total ? <FindingList findings={rows} /> : null}
      <div className="archive-vulns__pages">
        <span role="status">{total ? `${start + 1}–${end} из ${total}` : 'Совпадений нет.'}</span>
        {paginated ? (
          <>
            <GuardedButton
              variant="ghost"
              aria-label="Предыдущая страница"
              aria-disabled={!page}
              onClick={() => onPageChange(page - 1)}
            >
              <ChevronLeft size={18} aria-hidden />
            </GuardedButton>
            <GuardedButton
              variant="ghost"
              aria-label="Следующая страница"
              aria-disabled={end === total}
              onClick={() => onPageChange(page + 1)}
            >
              <ChevronRight size={18} aria-hidden />
            </GuardedButton>
          </>
        ) : null}
      </div>
    </>
  );
}

export function Vulnerabilities({ check }: { check: ArchiveCheck }) {
  const { search, query, onSearch, position: page, setPosition: setPage, resetPosition } = useReportSearch(0);
  const groups = groupVulnerabilities(check.findings);

  return (
    <Tabs.Root defaultValue="all" onValueChange={resetPosition} className="archive-vulns">
      <Tabs.List aria-label={`Опасность уязвимостей · ${names[check.id]}`}>
        {groups.map(({ key, label, rows }) => (
          <Tabs.Trigger key={key} value={key}>
            {label} · {rows.length}
          </Tabs.Trigger>
        ))}
      </Tabs.List>
      <input
        type="search"
        aria-label={`Поиск уязвимостей · ${names[check.id]}`}
        placeholder="CVE, пакет или версия"
        value={search}
        onChange={onSearch}
      />
      {groups.map(({ key, rows }) => (
        <Tabs.Content key={key} value={key}>
          <VulnerabilityPage findings={rows} query={query} page={page} onPageChange={setPage} />
        </Tabs.Content>
      ))}
    </Tabs.Root>
  );
}
