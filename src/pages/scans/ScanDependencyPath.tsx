import { useId, useState } from 'react';
import { hashKey, useQuery, type QueryKey } from '@tanstack/react-query';
import { ChevronDown } from 'lucide-react';
import {
  MAX_DEPENDENCY_COMPONENTS,
  MAX_DEPENDENCY_EDGES,
  type ScanDependencies,
} from '@/shared/api/scans/scanDependencies';
import type { ScanStatus, ScanTransport } from '@/shared/api/scans/scanTransport';
import './scan-dependency-path.css';

type AvailableGraph = Extract<ScanDependencies, { outcome: 'available' }>;
type ComponentIdentity = AvailableGraph['components'][number];
export type ScanDependencyPathSource = {
  queryKey: QueryKey;
  status: ScanStatus;
  read: NonNullable<ScanTransport['dependencies']>;
  isCurrent: () => boolean;
};

const IMAGE = -1;
const OS = -2;

const MAX_DEPTH = 24;
const componentKey = ({ ecosystem, name, version }: ComponentIdentity) =>
  JSON.stringify([ecosystem, name, version]);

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

type PreparedGraph = {
  data: AvailableGraph;
  targets: Map<string, number | null>;
  parent: Map<number, number>;
  depthLimited: boolean;
};

function prepareGraph(data: ScanDependencies, status: ScanStatus): PreparedGraph | keyof typeof reasons {
  if (data.scanId !== status.scanId) return 'mismatch';
  if (data.outcome === 'unavailable') return data.reason;
  if (
    !status.digest ||
    !status.platform ||
    data.platform !== status.platform ||
    data.image !== status.imageReference ||
    !data.image.endsWith(`@${status.digest}`)
  )
    return 'mismatch';

  const {
    components,
    dependencyGraph: { version, edges },
  } = data;
  if (version !== 1) return 'invalid';
  if (components.length > MAX_DEPENDENCY_COMPONENTS || edges.length > MAX_DEPENDENCY_EDGES) return 'limit';

  const adjacent = new Map<number, number[]>();
  const validNode = (index: number) => Number.isInteger(index) && index >= OS && index < components.length;
  for (const [from, to] of edges) {
    if (!validNode(from) || !validNode(to)) return 'invalid';
    const outgoing = adjacent.get(from);
    if (outgoing) outgoing.push(to);
    else adjacent.set(from, [to]);
  }
  // Break equal-length ties by component index, independent of the order of the edges.
  for (const outgoing of adjacent.values()) outgoing.sort((a, b) => a - b);

  const targets = new Map<string, number | null>();
  components.forEach((component, index) => {
    const key = componentKey(component);
    targets.set(key, targets.has(key) ? null : index);
  });

  // One breadth-first tree per read. OS is reachable only through explicit edges, like any other node.
  const parent = new Map<number, number>([[IMAGE, IMAGE]]);
  const queue = [{ node: IMAGE, depth: 0 }];
  const frontier: number[] = [];
  for (let index = 0; index < queue.length; index++) {
    const { node, depth } = queue[index];
    for (const next of adjacent.get(node) ?? []) {
      if (parent.has(next)) continue;
      if (depth === MAX_DEPTH) {
        frontier.push(next);
        continue;
      }
      parent.set(next, node);
      queue.push({ node: next, depth: depth + 1 });
    }
  }
  return { data, targets, parent, depthLimited: frontier.some((node) => !parent.has(node)) };
}

function lookupPath(graph: PreparedGraph, target: ComponentIdentity): number[] | keyof typeof reasons {
  const index = graph.targets.get(componentKey(target));
  if (index === undefined) return 'missing';
  if (index === null) return 'ambiguous';
  if (!graph.parent.has(index)) return graph.depthLimited ? 'limit' : 'unrooted';
  const path = [index];
  while (path[path.length - 1] !== IMAGE) path.push(graph.parent.get(path[path.length - 1])!);
  return path.reverse();
}

type Props = { source: ScanDependencyPathSource; target: ComponentIdentity; rowLabel?: string };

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
  const [open, setOpen] = useState(false);
  const panel = useId();
  return (
    <div className="scan-dependency-path">
      <button
        type="button"
        className="scan-a1__link scan-dependency-path__toggle"
        aria-label={`Путь зависимости: ${[rowLabel, `${target.ecosystem} / ${target.name} / ${target.version}`].filter(Boolean).join(' · ')}`}
        aria-controls={panel}
        aria-expanded={open}
        onClick={(event) => {
          if (
            !open &&
            (!source.isCurrent() ||
              event.currentTarget.matches(':disabled') ||
              event.currentTarget.closest('[hidden], [inert]'))
          )
            return;
          setOpen(!open);
        }}
      >
        <ChevronDown size={16} aria-hidden="true" />
        Путь зависимости
      </button>
      <div id={panel} hidden={!open}>
        {open ? <DependencyResult source={source} target={target} /> : null}
      </div>
    </div>
  );
}

function DependencyResult({ source, target }: Pick<Props, 'source' | 'target'>) {
  const query = useQuery({
    queryKey: source.queryKey,
    queryFn: async ({ signal }) => {
      if (!source.isCurrent()) throw new Error('Unconfirmed scan status');
      const data = await source.read(source.status.scanId, signal);
      signal.throwIfAborted();
      if (!source.isCurrent()) throw new Error('Unconfirmed scan status');
      return prepareGraph(data, source.status);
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

  const graph = query.isSuccess && typeof query.data !== 'string' ? query.data : null;
  const path = graph ? lookupPath(graph, target) : null;
  const chain = Array.isArray(path) ? path : null;
  const message = query.isPending
    ? 'Загружаем граф зависимостей…'
    : query.isError
      ? 'Не удалось загрузить граф. Закройте и снова откройте путь, чтобы повторить.'
      : typeof query.data === 'string'
        ? reasons[query.data]
        : typeof path === 'string'
          ? reasons[path]
          : 'Один кратчайший путь по SBOM. Связи могут обозначать состав образа или зависимости пакетов.';

  return (
    <div className="scan-dependency-path__result">
      <p role="status">{message}</p>
      {graph && chain ? (
        <ol className="scan-dependency-path__chain" aria-label="Подтверждённый путь зависимостей">
          {chain.map((node) => {
            const component = graph.data.components[node];
            return (
              <li key={node}>
                {node === IMAGE ? (
                  <>
                    <strong>Образ</strong> · {graph.data.image}
                  </>
                ) : node === OS ? (
                  <>
                    <strong>ОС</strong> · {graph.data.os.name} {graph.data.os.version}
                  </>
                ) : (
                  <>
                    <strong>{component.name}</strong> · {component.ecosystem} / {component.version}
                  </>
                )}
              </li>
            );
          })}
        </ol>
      ) : null}
    </div>
  );
}
