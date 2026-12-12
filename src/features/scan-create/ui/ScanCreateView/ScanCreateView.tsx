import { useRef, type ReactNode } from 'react';
import { ArrowLeft } from 'lucide-react';
import '@/shared/ui/loading/create-layout.css';

import { scanWorkspacePaths } from '@/features/scans/navigation';
import { WorkbenchLink } from '@/shared/ui/actions/WorkbenchLink';

import { focusScanCreateStep } from '../../focusScanCreateStep';
import type { ScanCreateViewProps } from '../../model/viewTypes';
import { ScanCreateChecksSection } from '../ScanCreateChecksSection/ScanCreateChecksSection';
import { ScanCreateConfirmationSection } from '../ScanCreateConfirmationSection/ScanCreateConfirmationSection';
import { ScanCreateImageSection } from '../ScanCreateImageSection/ScanCreateImageSection';

export function ScanCreateView({
  sourceNavigation,
  demo, live, busy, imageReference, errors, manualReference, checkRegistrations,
  localSelected, localCheckSets, savedCheckTemplate, onSaveCheckTemplate, onClearCheckTemplate,
  canonicalSelected, checks, eligibilityAccessError, eligibilityBusy,
  eligibilityPending, submissionPhase, admissionWaiting, eligibilityWaiting, localEligibility,
  eligibilityError, confirmed, wait, waitLabel, waitSeconds, onSubmit, onLaunch,
  selectTarget, normalizeManualReference, onManualKeyDown, onCheckSetChange, onConsentChange,
  ...discovery
}: ScanCreateViewProps & { sourceNavigation?: ReactNode }) {
  const confirmationTitle = useRef<HTMLHeadingElement>(null);
  const composingInput = useRef<HTMLInputElement | null>(null);
  const launchWaiting = admissionWaiting || eligibilityWaiting;
  const submitBlocked = demo || !live || !confirmed || !imageReference || !checks.length || busy ||
    eligibilityBusy || eligibilityAccessError === 401 || launchWaiting;

  return (
    <section className="workbench-v2 workbench-v2--create scan-create-page" aria-labelledby="new-scan">
      <header className="workbench-v2__heading">
        <div>
          <h1 id="new-scan">Новая проверка</h1>
        </div>
      </header>
      {sourceNavigation}

      <div className="workbench-v2__create-layout">
        <form
          className="workbench-v2__form"
          aria-label="Параметры скана"
          onKeyDownCapture={({ key, keyCode, nativeEvent, target }) => {
            composingInput.current = target instanceof HTMLInputElement && target.type === 'text' &&
              (keyCode === 229 || (key === 'Enter' && nativeEvent.isComposing)) ? target : null;
          }}
          onPointerDownCapture={() => { composingInput.current = null; }}
          onSubmit={event => {
            // Cancel implicit submission, not the key event that commits the IME candidate.
            if (composingInput.current && composingInput.current === event.currentTarget.ownerDocument.activeElement) {
              event.preventDefault();
              return;
            }
            onSubmit(event);
          }}
        >
          <ScanCreateImageSection
            {...discovery}
            demo={demo}
            busy={busy}
            imageReference={imageReference}
            errors={errors}
            manualReference={manualReference}
            selectTarget={selectTarget}
            normalizeManualReference={normalizeManualReference}
            onManualKeyDown={onManualKeyDown}
          />
          <ScanCreateChecksSection
            busy={busy}
            errors={errors}
            localSelected={localSelected}
            localCheckSets={localCheckSets}
            savedCheckTemplate={savedCheckTemplate}
            onSaveCheckTemplate={onSaveCheckTemplate}
            onClearCheckTemplate={onClearCheckTemplate}
            canonicalSelected={canonicalSelected}
            checkRegistrations={checkRegistrations}
            onCheckSetChange={onCheckSetChange}
            onNext={() => focusScanCreateStep(confirmationTitle.current, 'start')}
          />
          <ScanCreateConfirmationSection
            demo={demo}
            live={live}
            busy={busy}
            imageReference={imageReference}
            errors={errors}
            canonicalSelected={canonicalSelected}
            eligibilityAccessError={eligibilityAccessError}
            eligibilityPending={eligibilityPending}
            submissionPhase={submissionPhase}
            localEligibility={localEligibility}
            eligibilityError={eligibilityError}
            confirmed={confirmed}
            wait={wait}
            waitLabel={waitLabel}
            waitSeconds={waitSeconds}
            onConsentChange={onConsentChange}
            onLaunch={onLaunch}
            confirmationTitle={confirmationTitle}
            launchWaiting={launchWaiting}
            submitBlocked={submitBlocked}
          />
        </form>

      </div>
      <WorkbenchLink to={scanWorkspacePaths(demo).list}>
        <ArrowLeft size={16} aria-hidden="true" /> К списку
      </WorkbenchLink>
    </section>
  );
}
