import type { FormEventHandler, ReactNode } from 'react';
import { ArrowRightLeft } from 'lucide-react';
import type { Pair } from '@/features/scans/comparison/navigation';
import { stateLabels } from '@/features/scans/scanStateLabels';
import type { ScanSummary } from '@/shared/api/scans/scanTransport';
import { ScanSelect } from '@/shared/ui/fields/ScanSelect';

function scanChoices(scans: ScanSummary[], committed: Pair, selection: Pair) {
  const labels = new Map([['', 'Выберите проверку']]);
  const historyIds = new Set(scans.map(({ scanId }) => scanId));
  for (const id of [committed.a, committed.b, selection.a, selection.b]) {
    if (id && !historyIds.has(id)) labels.set(id, `Проверка из ссылки · ${id}`);
  }
  for (const scan of scans) {
    const target = scan.targetLabel
      .replace(/^registry-1\.docker\.io\//, '')
      .replace(/@sha256:[a-f0-9]{64}$/, '');
    const digest = scan.digest?.slice(7, 15) ?? 'без digest';
    labels.set(scan.scanId, `${digest} · ${target} · ${stateLabels[scan.state]} · ${scan.scanId}`);
  }
  return Array.from(labels, ([value, label]) => ({ value, label }));
}

function ScanChoice({
  id,
  side,
  label,
  value,
  options,
  errorId,
  onSelect,
}: {
  id: string;
  side: 'A' | 'B';
  label: string;
  value: string;
  options: ReturnType<typeof scanChoices>;
  errorId?: string;
  onSelect: (id: string) => void;
}) {
  return (
    <div className="scan-compare__choice">
      <label htmlFor={id}>
        <b>{side}</b> {label}
      </label>
      <ScanSelect
        id={id}
        value={value}
        options={options}
        onValueChange={onSelect}
        aria-required="true"
        aria-invalid={errorId ? true : undefined}
        aria-describedby={errorId}
      />
    </div>
  );
}

type ComparePairFormProps = {
  formId: string;
  scans: ScanSummary[];
  committed: Pair;
  selection: Pair;
  invalidA: boolean;
  invalidB: boolean;
  pending: boolean;
  sameSelection: boolean;
  valid: boolean;
  onSelect: (pair: Pair) => void;
  onSubmit: FormEventHandler<HTMLFormElement>;
  historyAction: ReactNode;
};

export function ComparePairForm({
  formId,
  scans,
  committed,
  selection,
  invalidA,
  invalidB,
  pending,
  sameSelection,
  valid,
  onSelect,
  onSubmit,
  historyAction,
}: ComparePairFormProps) {
  const aControlId = `${formId}-a`;
  const bControlId = `${formId}-b`;
  const errorId = `${formId}-error`;
  const options = scanChoices(scans, committed, selection);

  return (
    <form onSubmit={onSubmit}>
      <div className="scan-compare__columns">
        <ScanChoice
          id={aControlId}
          side="A"
          label="Исходная проверка"
          value={selection.a}
          options={options}
          errorId={invalidA ? errorId : undefined}
          onSelect={(a) => onSelect({ ...selection, a })}
        />
        <ScanChoice
          id={bControlId}
          side="B"
          label="Повторная проверка"
          value={selection.b}
          options={options}
          errorId={invalidB ? errorId : undefined}
          onSelect={(b) => onSelect({ ...selection, b })}
        />
      </div>
      {invalidA || invalidB ? (
        <p id={errorId} className="scan-compare__error" role="alert">
          {invalidA && invalidB
            ? 'Выберите проверки A и B.'
            : invalidA
              ? 'Выберите исходную проверку A.'
              : 'Выберите повторную проверку B.'}
        </p>
      ) : null}
      <div className="scan-compare__actions">
        <button
          type="submit"
          className="workbench-v2__primary"
          aria-disabled={(pending && sameSelection) || undefined}
        >
          {pending && sameSelection
            ? 'Сравниваем…'
            : sameSelection && valid
              ? 'Повторить сравнение'
              : 'Сравнить'}
        </button>
        <button
          type="button"
          className="scan-button scan-compare__swap"
          disabled={!selection.a || !selection.b || selection.a === selection.b}
          onClick={() => onSelect({ a: selection.b, b: selection.a })}
        >
          <ArrowRightLeft size={16} aria-hidden="true" /> Поменять A и B
        </button>
        {historyAction}
      </div>
    </form>
  );
}
