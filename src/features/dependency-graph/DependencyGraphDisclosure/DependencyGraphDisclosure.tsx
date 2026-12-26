import { useId } from 'react';
import { ChevronDown, Network } from 'lucide-react';
import type { ScanDependencyPathSource } from '@/features/scans/report/ui/ScanDependencyPath/ScanDependencyPath';
import { DependencyGraphExplorer } from '../DependencyGraphExplorer/DependencyGraphExplorer';
import { useGraphDisclosure } from './useGraphDisclosure';
import '../dependency-graph.css';

const GRAPH_MESSAGES = {
  NO_GRAPH: 'В сохранённом SBOM нет графа связей.',
  SBOM_NOT_CHECKED: 'Для этой проверки нет подтверждённого SBOM.',
  mismatch: 'Не удалось подтвердить, что граф относится к этому отчёту.',
  invalid: 'Граф зависимостей не удалось прочитать.',
  limit: 'Граф превышает допустимый размер.',
};

export function DependencyGraphDisclosure({ source }: { source: ScanDependencyPathSource }) {
  const panel = useId();
  const hint = useId();
  const { open, subscribed, query, toggle, retry } = useGraphDisclosure(source);

  return (
    <section className="dependency-graph">
      <button
        type="button"
        className="dependency-graph__summary"
        aria-controls={panel}
        aria-describedby={open ? undefined : hint}
        aria-expanded={open}
        onClick={toggle}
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
            <button type="button" onClick={retry}>
              Повторить загрузку
            </button>
          </div>
        ) : null}
        {open && query.isSuccess && typeof query.data === 'string' ? (
          <p role="status">{GRAPH_MESSAGES[query.data]}</p>
        ) : null}
        {subscribed && query.isSuccess && typeof query.data !== 'string' ? (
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
