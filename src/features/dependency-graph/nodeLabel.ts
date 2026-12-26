import type { GraphNode } from './dependencyGraphModel';

export const nodeLabel = ({ name, detail }: GraphNode) => `${name} · ${detail}`;
