import { useId, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronDown, Network } from 'lucide-react';
import { prepareDependencyGraph } from '@/features/scans/report/model/scanDependencyPathGraph';
import type { ScanDependencyPathSource } from '@/features/scans/report/ui/ScanDependencyPath/ScanDependencyPath';
import { DependencyGraphExplorer } from '../DependencyGraphExplorer/DependencyGraphExplorer';
import '../dependency-graph.css';

const GRAPH_MESSAGES = {
  NO_GRAPH: 'В сохранённом SBOM нет графа связей.',
  SBOM_NOT_CHECKED: 'Для этой проверки нет подтверждённого SBOM.',
  mismatch: 'Не удалось подтвердить, что граф относится к этому отчёту.',
  invalid: 'Граф зависимостей не удалось прочитать.',
  limit: 'Граф превышает допустимый размер.',
};

export function DependencyGraphDisclosure({ source }: { source: ScanDependencyPathSource }) {
  const [view, setView] = useState<'closed' | 'open' | 'cached'>('closed');
  const client = useQueryClient();
  const panel = useId();
  const hint = useId();
  const open = view === 'open';
  // Observe the exact same prepared payload as the row disclosures. Closing one
  // observer must not cancel a request that another disclosure still needs.
  const query = useQuery({
    queryKey: source.queryKey,
    enabled: open,
    subscribed: view !== 'closed',
    queryFn: async ({ signal }) => {
      if (!source.isCurrent()) {
        throw new Error('Unconfirmed scan status');
      }

      const data = await source.read(source.status.scanId, signal);
      signal.throwIfAborted();

      if (!source.isCurrent()) {
        throw new Error('Unconfirmed scan status');
      }

      return prepareDependencyGraph(data, source.status);
    },
    gcTime: 0,
    staleTime: 'static',
    retry: false,
    refetchOnMount: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    refetchInterval: false,
    networkMode: 'always',
  });

  return (
    <section className="dependency-graph">
      <button
        type="button"
        className="dependency-graph__summary"
        aria-controls={panel}
        aria-describedby={open ? undefined : hint}
        aria-expanded={open}
        onClick={(event) => {
          if (open) {
            setView(client.getQueryState(source.queryKey)?.status === 'success' ? 'cached' : 'closed');
          } else if (source.isCurrent() && !event.currentTarget.closest('[hidden], [inert]')) {
            setView('open');
          }
        }}
      >
        <Network size={20} aria-hidden="true" />
        Граф зависимостей образа
        <ChevronDown className="dependency-graph__chevron" size={18} aria-hidden="true" />
      </button>
      {!open ? (
        <p id={hint} className="scan-a1__muted">
          Граф доступен, если в SBOM сохранены связи зависимостей.
        </p>
      ) : null}
      <div id={panel} className="dependency-graph__panel" hidden={!open}>
        {open && query.isFetching ? <p role="status">Загружаем связи из SBOM…</p> : null}
        {open && query.isError && !query.isFetching ? (
          <div className="dependency-graph__controls">
            <p role="status">Не удалось загрузить граф зависимостей.</p>
            <button
              type="button"
              onClick={(event) => {
                if (source.isCurrent() && !event.currentTarget.closest('[hidden], [inert]')) {
                  void query.refetch({ cancelRefetch: false });
                }
              }}
            >
              Повторить загрузку
            </button>
          </div>
        ) : null}
        {open && query.isSuccess && typeof query.data === 'string' ? (
          <p role="status">{GRAPH_MESSAGES[query.data]}</p>
        ) : null}
        {view !== 'closed' && query.isSuccess && typeof query.data !== 'string' ? (
          query.data.data.dependencyGraph.edges.length ? (
            <DependencyGraphExplorer graph={query.data} />
          ) : (
            <p role="status">{GRAPH_MESSAGES.NO_GRAPH}</p>
          )
        ) : null}
      </div>
    </section>
  );
}
