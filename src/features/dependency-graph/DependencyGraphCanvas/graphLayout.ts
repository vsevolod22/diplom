import type { GraphEdge, GraphNode } from '../dependencyGraphModel';

export const NODE_WIDTH = 174;
export const NODE_HEIGHT = 54;
const COLUMN_GAP = 40;
const ROW_GAP = 42;
const PADDING = 24;
export const MAX_COLUMNS = 3;
type Position = { col: number; x: number; y: number };

export function columnsForWidth(width: number) {
  const fitting = Math.floor((width - PADDING * 2 + COLUMN_GAP) / (NODE_WIDTH + COLUMN_GAP));

  return Math.max(1, Math.min(MAX_COLUMNS, fitting));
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

const centerX = (position: Position) => position.x + NODE_WIDTH / 2;

function sameRowPath(from: Position, to: Position) {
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

function edgePath(from: Position, to: Position) {
  if (from.y === to.y) {
    return sameRowPath(from, to);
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

export function layoutGraph(nodes: GraphNode[], edges: GraphEdge[], availableColumns: number) {
  const columns = Math.min(availableColumns, nodes.length);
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
  const rails = Array.from({ length: 6 }, (): [number, number][] => []);
  const paths = edges.map(([from, to]) => {
    const start = positions.get(from);
    const end = positions.get(to);

    if (!start || !end) {
      return null;
    }

    const d =
      columns === 1 && Math.abs(start.y - end.y) > NODE_HEIGHT + ROW_GAP
        ? singleColumnPath(start, end, rails)
        : edgePath(start, end);

    return { key: `${from}:${to}`, d };
  });

  return { width, height, positions, paths };
}
