import type { ReactNode } from 'react';
import type { Side } from '../packageEvidence';

type EvidenceProps<Row> = {
  before: Row;
  after: Row;
  render: (row: Row, side: Side) => ReactNode;
};

export function EvidenceSides<Row>({ before, after, render }: EvidenceProps<Row>) {
  return (
    <dl className="scan-compare-packages__sides">
      <div>
        <dt>A</dt>
        <dd>{render(before, 'A')}</dd>
      </div>
      <div>
        <dt>B</dt>
        <dd>{render(after, 'B')}</dd>
      </div>
    </dl>
  );
}
