import { useEffect, useId, useState, type RefObject } from 'react';
import { useClickGuard } from '@/shared/hooks/useClickGuard';
import type { GraphEdge, GraphNode } from '../dependencyGraphModel';

import { nodeLabel } from '../nodeLabel';
import { columnsForWidth, layoutGraph, MAX_COLUMNS, NODE_HEIGHT, NODE_WIDTH } from './graphLayout';

function shorten(text: string, limit: number) {
  const characters = Array.from(text);

  return characters.length <= limit ? text : `${characters.slice(0, limit - 1).join('')}…`;
}

function useAvailableColumns(viewportRef: RefObject<HTMLDivElement | null>) {
  const [availableColumns, setAvailableColumns] = useState(MAX_COLUMNS);
  useEffect(() => {
    const viewport = viewportRef.current;

    if (!viewport || typeof ResizeObserver === 'undefined') {
      return;
    }

    const observer = new ResizeObserver(([entry]) => {
      setAvailableColumns(columnsForWidth(entry.contentRect.width));
    });
    observer.observe(viewport);

    return () => observer.disconnect();
  }, [viewportRef]);

  return availableColumns;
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
  const availableColumns = useAvailableColumns(viewportRef);
  const { width, height, positions, paths } = layoutGraph(nodes, edges, availableColumns);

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
        {paths.map((path) =>
          path ? (
            <path
              key={path.key}
              className="dependency-graph__edge"
              d={path.d}
              markerEnd={`url(#${arrowId})`}
            />
          ) : null,
        )}
        {nodes.map((node) => {
          const { id, name, detail } = node;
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
              <title>{nodeLabel(node)}</title>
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
