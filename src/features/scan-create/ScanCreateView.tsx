import { useRef, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { Link } from 'react-router-dom';
import { ScanShell } from '@/features/scans/ScanShell';
import type { ScanWait } from '@/shared/api/scans/eligibilityClient';

import { focusScanCreateStep } from './focusScanCreateStep';
import type { ScanCreateViewProps } from './model/viewTypes';
import { ScanCreateChecksSection } from './ScanCreateChecksSection';
import { ScanCreateConfirmationSection } from './ScanCreateConfirmationSection';
import { ScanCreateImageSection } from './ScanCreateImageSection';

export function ScanCreateView({
  demo, live, busy, restoredAttempt, imageReference, errors, manualReference, checkRegistrations,
  localSelected, localCheckSets, canonicalSelected, checks, eligibilityAccessError, eligibilityBusy,
  eligibilityPending, submissionPhase, admissionWaiting, eligibilityWaiting, recoveryEligible, selectionEligible, localEligibility,
  eligibilityError, confirmed, wait, waitLabel, waitSeconds, samePendingAttempt, error, onSubmit,
  selectTarget, normalizeManualReference, onManualKeyDown, onCheckSetChange, onConsentChange,
  onRefreshEligibility, ...discovery
}: ScanCreateViewProps) {
  const confirmationTitle = useRef<HTMLHeadingElement>(null);
  // A new attempt replaces the outcome associated with an expired cooldown.
  const [waitAtSubmit, setWaitAtSubmit] = useState<ScanWait | null>(null);
  const launchWaiting = admissionWaiting || (eligibilityWaiting && !samePendingAttempt);
  const submitBlocked = demo || !live || !confirmed || !checks.length || busy || eligibilityAccessError !== null || !recoveryEligible ||
    launchWaiting || (!samePendingAttempt && !selectionEligible);

  return (
    <ScanShell demo={demo} compact>
      <section className="workbench-v2 workbench-v2--create scan-create-page" aria-labelledby="new-scan">
        <header className="workbench-v2__heading">
          <div>
            <h1 id="new-scan">Новая проверка</h1>
            <p>Выберите публичный образ Docker Hub и нужные проверки.</p>
          </div>
        </header>

        <div className="workbench-v2__create-layout">
          <form className="workbench-v2__form" aria-label="Параметры скана" onSubmit={event => {
            if (!submitBlocked) setWaitAtSubmit(wait);
            onSubmit(event);
          }}>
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
              canonicalSelected={canonicalSelected}
              checkRegistrations={checkRegistrations}
              onCheckSetChange={onCheckSetChange}
              onNext={() => focusScanCreateStep(confirmationTitle.current, 'start')}
            />
            <ScanCreateConfirmationSection
              demo={demo}
              live={live}
              busy={busy}
              restoredAttempt={restoredAttempt}
              imageReference={imageReference}
              errors={errors}
              canonicalSelected={canonicalSelected}
              checks={checks}
              eligibilityAccessError={eligibilityAccessError}
              eligibilityBusy={eligibilityBusy}
              eligibilityPending={eligibilityPending}
              submissionPhase={submissionPhase}
              admissionWaiting={admissionWaiting}
              eligibilityWaiting={eligibilityWaiting}
              recoveryEligible={recoveryEligible}
              selectionEligible={selectionEligible}
              localEligibility={localEligibility}
              eligibilityError={eligibilityError}
              confirmed={confirmed}
              wait={wait}
              waitLabel={waitLabel}
              waitSeconds={waitSeconds}
              samePendingAttempt={samePendingAttempt}
              error={error}
              onConsentChange={onConsentChange}
              onRefreshEligibility={onRefreshEligibility}
              confirmationTitle={confirmationTitle}
              waitAtSubmit={waitAtSubmit}
              launchWaiting={launchWaiting}
              submitBlocked={submitBlocked}
            />
          </form>

        </div>
        <Link className="workbench-v2__text-link" to={demo ? '/demo/scans' : '/scans'}>
          <ArrowLeft size={16} aria-hidden="true" /> К списку
        </Link>
      </section>
    </ScanShell>
  );
}
