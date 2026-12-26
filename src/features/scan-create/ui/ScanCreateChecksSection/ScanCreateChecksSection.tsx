import { ArrowRight } from 'lucide-react';
import { scanChecks } from '@/shared/api/scans/scanTransport';
import '@/shared/ui/dialogs/scan-info-dialog.css';
import type { ScanCreateViewProps } from '../../model/viewTypes';
import { CheckGrid } from './CheckGrid/CheckGrid';
import { CheckTemplates } from './CheckTemplates/CheckTemplates';
import { checkSetLabel } from './checkSets';
import './ScanCreateChecksSection.css';

type ScanCreateChecksSectionProps = Pick<
  ScanCreateViewProps,
  | 'busy'
  | 'errors'
  | 'localSelected'
  | 'localCheckSets'
  | 'canonicalSelected'
  | 'checkRegistrations'
  | 'savedCheckTemplate'
  | 'savedCheckTemplateFailed'
  | 'onRetrySaveCheckTemplate'
  | 'onSaveCheckTemplate'
  | 'onClearCheckTemplate'
  | 'onCheckSetChange'
> & { demo?: boolean; onNext: () => void };

export function ScanCreateChecksSection({
  errors,
  checkRegistrations,
  onNext,
  ...templates
}: ScanCreateChecksSectionProps) {
  const { busy, canonicalSelected, localSelected, localCheckSets, onCheckSetChange } = templates;
  const errorId = errors.checks ? 'scan-checks-error' : undefined;

  return (
    <fieldset
      id="scan-checks"
      className="workbench-v2__section workbench-v2__checks scan-checks"
      disabled={busy}
      aria-invalid={!!errors.checks}
      aria-describedby={errorId}
      aria-errormessage={errorId}
    >
      <legend>
        <span className="workbench-v2__step">2</span> Проверки
      </legend>

      <p className="scan-checks__selection">
        Выбрано {canonicalSelected.length} из {scanChecks.length}
        {canonicalSelected.length ? ` · ${checkSetLabel(canonicalSelected)}` : ''}
      </p>
      <CheckTemplates {...templates} />
      <CheckGrid
        localSelected={localSelected}
        localCheckSets={localCheckSets}
        canonicalSelected={canonicalSelected}
        checkRegistrations={checkRegistrations}
        onCheckSetChange={onCheckSetChange}
      />

      {errors.checks ? (
        <p id={errorId} role="alert">
          {errors.checks.message}
        </p>
      ) : null}
      <button type="button" className="scan-create-page__next scan-checks__next" onClick={onNext}>
        К подтверждению <ArrowRight size={16} aria-hidden="true" />
      </button>
    </fieldset>
  );
}
