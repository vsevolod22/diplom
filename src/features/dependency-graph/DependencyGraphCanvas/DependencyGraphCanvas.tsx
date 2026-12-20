import { useEffect, useId, useState, type RefObject } from 'react';
import { useClickGuard } from '@/shared/hooks/useClickGuard';
import type { GraphEdge, GraphNode } from '../dependencyGraphModel';

const NODE_WIDTH = 174;
const NODE_HEIGHT = 54;
const COLUMN_GAP = 40;
const ROW_GAP = 42;
const PADDING = 24;
type Position = { col: number; x: number; y: number };

function shorten(text: string, limit: number) {
  const characters = Array.from(text);

  return characters.length <= limit ? text : `${characters.slice(0, limit - 1).join('')}…`;
}

// A single column leaves no gaps between columns for routing. Keep overlapping
// spans on separate rails, reusing a rail once its previous link has ended.
function singleColumnPath(from: Position, to: Position, rails: [number, number][][]) {
  const top = Math.min(from.y, to.y);
  const bottom = Math.max(from.y, to.y);
  const free = rails.findIndex((spans) => spans.every(([a, b]) => bottom <= a || top >= b));
  const lane = free < 0 ? rails.length - 1 : free;
  rails[lane].push([top, bottom]);
  const right = lane % 2 === 0;
  const x = from.x + (right ? NODE_WIDTH : 0);
  const offset = Math.floor(lane / 2);
  const rail = x + (right ? 1 : -1) * (13 + offset * 4);
  const dy = (from.y < to.y ? 1 : -1) * (6 + offset * 6);

  return `M ${x} ${from.y + NODE_HEIGHT / 2 + dy} H ${rail} V ${to.y + NODE_HEIGHT / 2 - dy} H ${x}`;
}

function edgePath(from: Position, to: Position) {
  const centerX = (position: Position) => position.x + NODE_WIDTH / 2;

  if (from.y === to.y) {
    if (Math.abs(to.col - from.col) === 1) {
      const right = from.x < to.x;
      const y = from.y + NODE_HEIGHT / 2 + (right ? -6 : 6);

      return `M ${from.x + (right ? NODE_WIDTH : 0)} ${y} H ${to.x + (right ? 0 : NODE_WIDTH)}`;
    }

    // Route past the middle node for longer links in a row.
    const down = from.y === PADDING ? from.x > to.x : from.x < to.x;
    const y = from.y + (down ? NODE_HEIGHT : 0);

    return `M ${centerX(from)} ${y} V ${y + (down ? 16 : -16)} H ${centerX(to)} V ${y}`;
  }

  const down = from.y < to.y;
  const startX = centerX(from) + (down ? 7 : -7);
  const endX = centerX(to) + (down ? 7 : -7);
  const startY = from.y + (down ? NODE_HEIGHT : 0);
  const endY = to.y + (down ? 0 : NODE_HEIGHT);

  if (Math.abs(from.y - to.y) === NODE_HEIGHT + ROW_GAP) {
    // Offset the ports and curve each diagonal independently. A shared
    // horizontal rail makes two parallel diagonals look like a vertical edge.
    const shift = Math.sign(to.x - from.x) * 40;
    const x1 = startX + shift;
    const x2 = endX - shift;
    const mid = (startY + endY) / 2;

    return `M ${x1} ${startY} C ${x1} ${mid} ${x2} ${mid} ${x2} ${endY}`;
  }

  const startLane = startY + (down ? 12 : -12);
  const endLane = endY + (down ? -12 : 12);
  const rail = from.x + (down ? NODE_WIDTH + 12 : -12);

  return `M ${startX} ${startY} V ${startLane} H ${rail} V ${endLane} H ${endX} V ${endY}`;
}

export function DependencyGraphCanvas({
  nodes,
  edges,
  selected,
  zoom,
  onSelect,
  viewportRef,
}: {
  nodes: GraphNode[];
  edges: GraphEdge[];
  selected: number;
  zoom: number;
  onSelect: (id: number) => void;
  viewportRef: RefObject<HTMLDivElement | null>;
}) {
  const arrowId = useId();
  const guard = useClickGuard();
  const labelClipId = useId();
  const [availableColumns, setAvailableColumns] = useState(3);
  useEffect(() => {
    const viewport = viewportRef.current;

    if (!viewport || typeof ResizeObserver === 'undefined') {
      return;
    }

    const observer = new ResizeObserver(([entry]) => {
      const fitting = Math.floor(
        (entry.contentRect.width - PADDING * 2 + COLUMN_GAP) / (NODE_WIDTH + COLUMN_GAP),
      );
      setAvailableColumns(Math.max(1, Math.min(3, fitting)));
    });
    observer.observe(viewport);

    return () => observer.disconnect();
  }, [viewportRef]);
  const columns = Math.min(availableColumns, nodes.length);
  const rails = Array.from({ length: 6 }, (): [number, number][] => []);
  const rows = Math.ceil(nodes.length / columns);
  const width = columns * NODE_WIDTH + (columns - 1) * COLUMN_GAP + PADDING * 2;
  const height = rows * NODE_HEIGHT + (rows - 1) * ROW_GAP + PADDING * 2;
  const positions = new Map(
    nodes.map(({ id }, index) => {
      const col = index % columns;

      return [
        id,
        {
          col,
          x: PADDING + col * (NODE_WIDTH + COLUMN_GAP),
          y: PADDING + Math.floor(index / columns) * (NODE_HEIGHT + ROW_GAP),
        },
      ];
    }),
  );

  return (
    <div
      className="dependency-graph__viewport"
      role="region"
      aria-label="Область прокрутки графа"
      tabIndex={0}
      ref={viewportRef}
      onClickCapture={guard}
    >
      <svg
        className="dependency-graph__canvas"
        aria-hidden="true"
        focusable="false"
        viewBox={`0 0 ${width} ${height}`}
        width={Math.round((width * zoom) / 100)}
        height={Math.round((height * zoom) / 100)}
      >
        <defs>
          <marker
            id={arrowId}
            viewBox="0 0 10 10"
            refX="10"
            refY="5"
            markerWidth="7"
            markerHeight="7"
            orient="auto"
          >
            <path d="M 0 0 L 10 5 L 0 10 Z" className="dependency-graph__arrow" />
          </marker>
          <clipPath id={labelClipId}>
            <rect x="12" width={NODE_WIDTH - 24} height={NODE_HEIGHT} />
          </clipPath>
        </defs>
        {edges.map(([from, to]) => {
          const start = positions.get(from);
          const end = positions.get(to);

          if (!start || !end) {
            return null;
          }

          return (
            <path
              key={`${from}:${to}`}
              className="dependency-graph__edge"
              d={
                columns === 1 && Math.abs(start.y - end.y) > NODE_HEIGHT + ROW_GAP
                  ? singleColumnPath(start, end, rails)
                  : edgePath(start, end)
              }
              markerEnd={`url(#${arrowId})`}
            />
          );
        })}
        {nodes.map(({ id, name, detail }) => {
          const position = positions.get(id);

          if (!position) {
            return null;
          }

          return (
            <g
              key={id}
              className="dependency-graph__node"
              data-selected={id === selected}
              data-click-key={`graph-node-${id}`}
              transform={`translate(${position.x} ${position.y})`}
              onClick={() => onSelect(id)}
            >
              <title>{`${name} · ${detail}`}</title>
              <rect width={NODE_WIDTH} height={NODE_HEIGHT} rx="8" />
              <g clipPath={`url(#${labelClipId})`}>
                <text x="12" y="23" className="dependency-graph__node-name">
                  {shorten(name, 19)}
                </text>
                <text x="12" y="40" className="dependency-graph__node-detail">
                  {shorten(detail, 23)}
                </text>
              </g>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
