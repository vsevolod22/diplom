import { useId, useState } from 'react';
import { hashKey, useQuery, useQueryClient, type QueryKey } from '@tanstack/react-query';
import { ChevronDown } from 'lucide-react';
import { ExpandRegion } from '@/shared/ui/ExpandRegion/ExpandRegion';
import type { ScanStatus, ScanTransport } from '@/shared/api/scans/scanTransport';
import {
  componentKey,
  findDependencyDetour,
  findDependencyPath,
  IMAGE_NODE,
  OS_NODE,
  prepareDependencyGraph,
  type AvailableGraph,
  type ComponentIdentity,
  type PreparedGraph,
} from '../../model/scanDependencyPathGraph';
import './scan-dependency-path.css';

export type ScanDependencyPathSource = {
  queryKey: QueryKey;
  status: ScanStatus;
  read: NonNullable<ScanTransport['dependencies']>;
  isCurrent: () => boolean;
};

const reasons = {
  NO_GRAPH: 'В сохранённом SBOM нет графа связей. Путь зависимости неизвестен.',
  SBOM_NOT_CHECKED: 'Нет подтверждённого SBOM для этой проверки. Путь зависимости неизвестен.',
  mismatch: 'Не удалось подтвердить, что граф относится к этому отчёту.',
  invalid: 'Граф зависимостей не удалось прочитать.',
  limit: 'Путь не удалось подтвердить в пределах поиска по графу.',
  missing: 'Граф не подтверждает точное совпадение по экосистеме, имени и установленной версии.',
  ambiguous: 'В графе несколько точных совпадений. Нельзя подтвердить путь для этой строки.',
  unrooted:
    'Граф не подтверждает путь от образа до этой версии пакета. Это не доказывает отсутствие зависимости и не устанавливает её происхождение.',
};

type Props = { source: ScanDependencyPathSource; target: ComponentIdentity; rowLabel?: string };
type DisclosureView = 'closed' | 'open' | 'cached';
type Detour = {
  graph: PreparedGraph;
  selected: number;
  result: ReturnType<typeof findDependencyDetour>;
};
type DetourProps = { detour: Detour | null; onDetour: (detour: Detour | null) => void };

export function ScanDependencyPath(props: Props) {
  // An open disclosure belongs to this exact report and row, never its replacement.
  return (
    <DependencyDisclosure
      key={hashKey([props.source.queryKey, componentKey(props.target), props.rowLabel])}
      {...props}
    />
  );
}

function DependencyDisclosure({ source, target, rowLabel }: Props) {
  const client = useQueryClient();
  const [view, setView] = useState<DisclosureView>('closed');
  // The animated region unmounts its contents. Keep the choice on the keyed report row.
  const [detour, setDetour] = useState<Detour | null>(null);
  const open = view === 'open';
  const panel = useId();
  const query = useDependencyGraph(source, view);

  return (
    <div className="scan-dependency-path">
      <button
        type="button"
        className="scan-a1__link scan-dependency-path__toggle"
        aria-label={`Путь зависимости: ${[rowLabel, `${target.ecosystem} / ${target.name} / ${target.version}`].filter(Boolean).join(' · ')}`}
        aria-controls={panel}
        aria-expanded={open}
        onClick={(event) => {
          // Unsubscribe this row only: other rows can share the same graph read.
          if (open) {
            setView(client.getQueryState(source.queryKey)?.status === 'success' ? 'cached' : 'closed');

            return;
          }

          if (
            !source.isCurrent() ||
            event.currentTarget.matches(':disabled') ||
            event.currentTarget.closest('[hidden], [inert]')
          ) {
            return;
          }

          setView('open');
        }}
      >
        <ChevronDown size={16} aria-hidden="true" />
        Путь зависимости
      </button>
      <ExpandRegion id={panel} open={open}>
        <DependencyResult target={target} query={query} detour={detour} onDetour={setDetour} />
      </ExpandRegion>
    </div>
  );
}

function useDependencyGraph(source: ScanDependencyPathSource, view: DisclosureView) {
  return useQuery({
    queryKey: source.queryKey,
    enabled: view === 'open',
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
}

type GraphQuery = ReturnType<typeof useDependencyGraph>;

function dependencyMessage(query: GraphQuery, path: ReturnType<typeof findDependencyPath> | null) {
  if (query.isPending) {
    return 'Загружаем граф зависимостей…';
  }

  if (query.isError) {
    return 'Не удалось загрузить граф. Закройте и снова откройте путь, чтобы повторить.';
  }

  if (typeof query.data === 'string') {
    return reasons[query.data];
  }

  if (typeof path === 'string') {
    return reasons[path];
  }

  return 'Один кратчайший путь по SBOM. Связи могут обозначать состав образа или зависимости пакетов.';
}

function DependencyResult({
  target,
  query,
  detour,
  onDetour,
}: Pick<Props, 'target'> & DetourProps & { query: GraphQuery }) {
  const graph = query.isSuccess && typeof query.data !== 'string' ? query.data : null;
  const path = graph ? findDependencyPath(graph, target) : null;
  const chain = Array.isArray(path) ? path : null;

  return (
    <div className="scan-dependency-path__result">
      <p role="status">{dependencyMessage(query, path)}</p>
      {graph && chain ? (
        <>
          <DependencyChain data={graph.data} chain={chain} label="Подтверждённый путь зависимостей" />
          {chain.length > 2 ? (
            <DetourSearch
              graph={graph}
              chain={chain}
              detour={detour?.graph === graph ? detour : null}
              onDetour={onDetour}
            />
          ) : (
            <p>Путь прямой: между образом и пакетом нет промежуточных узлов для обхода.</p>
          )}
        </>
      ) : null}
    </div>
  );
}

function nodeParts(data: AvailableGraph, id: number): [string, string] {
  if (id === IMAGE_NODE) {
    return ['Образ', data.image];
  }

  if (id === OS_NODE) {
    return ['ОС', `${data.os.name} ${data.os.version}`];
  }

  const { name, ecosystem, version } = data.components[id];

  return [name, `${ecosystem} / ${version}`];
}

function DependencyChain({ data, chain, label }: { data: AvailableGraph; chain: number[]; label: string }) {
  return (
    <ol className="scan-dependency-path__chain" aria-label={label}>
      {chain.map((node) => {
        const [name, detail] = nodeParts(data, node);

        return (
          <li key={node}>
            <strong>{name}</strong> · {detail}
          </li>
        );
      })}
    </ol>
  );
}

function DetourSearch({
  graph,
  chain,
  detour,
  onDetour,
}: DetourProps & { graph: PreparedGraph; chain: number[] }) {
  const selectId = useId();
  const noteId = useId();
  const selected = detour?.selected ?? null;
  const result = detour?.result;
  const candidates = chain.slice(1, -1);
  const nodeLabel = selected === null ? '' : nodeParts(graph.data, selected).join(' · ');

  return (
    <div className="scan-dependency-path__detour">
      <label htmlFor={selectId}>Промежуточный узел для обхода</label>
      <select
        id={selectId}
        aria-describedby={noteId}
        value={selected ?? ''}
        onChange={(event) => {
          const node = candidates.find((id) => String(id) === event.target.value);
          onDetour(node === undefined ? null : { graph, selected: node, result: null });
        }}
      >
        <option value="">Выберите узел показанного пути</option>
        {candidates.map((id, index) => (
          <option value={id} key={id}>
            Шаг {index + 2}: {nodeParts(graph.data, id).join(' · ')}
          </option>
        ))}
      </select>
      <button
        type="button"
        className="scan-a1__link"
        disabled={selected === null}
        onClick={() => {
          if (selected !== null) {
            onDetour({ graph, selected, result: findDependencyDetour(graph, chain, selected) });
          }
        }}
      >
        Найти путь в обход
      </button>
      <p id={noteId} className="scan-dependency-path__note">
        Поиск использует только сохранённый SBOM. Результат не показывает, исчезнет ли уязвимость после
        изменения сборки.
      </p>
      <p role="status">
        {result === 'limit'
          ? `Достигнут предел глубины поиска. Неизвестно, есть ли в сохранённом графе путь без узла «${nodeLabel}».`
          : result === 'unrooted'
            ? `В сохранённом графе путь без узла «${nodeLabel}» не найден. Это не доказывает отсутствие зависимости.`
            : result &&
              `В сохранённом графе найден путь от того же образа к той же версии пакета без узла «${nodeLabel}».`}
      </p>
      {Array.isArray(result) ? (
        <DependencyChain data={graph.data} chain={result} label="Путь в обход выбранного узла" />
      ) : null}
    </div>
  );
}
