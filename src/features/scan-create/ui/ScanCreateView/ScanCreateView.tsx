import { useRef, type ReactNode } from 'react';
import { ArrowLeft } from 'lucide-react';
import '@/shared/ui/loading/create-layout.css';

import { scanWorkspacePaths } from '@/features/scans/navigation';
import { publicImageReference } from '@/shared/api/scans/publicImageProfile';
import { WorkbenchLink } from '@/shared/ui/actions/WorkbenchLink';

import { focusScanCreateStep } from '../../focusScanCreateStep';
import type { ScanCreateViewProps } from '../../model/viewTypes';
import { ScanCreateChecksSection } from '../ScanCreateChecksSection/ScanCreateChecksSection';
import { ScanCreateConfirmationSection } from '../ScanCreateConfirmationSection/ScanCreateConfirmationSection';
import { ScanCreateImageSection } from '../ScanCreateImageSection/ScanCreateImageSection';

export function ScanCreateView({
  sourceNavigation,
  repeatNotice,
  previousReport,
  rememberFormReturn,
  validateManualSelection,
  demo,
  live,
  busy,
  imageReference,
  errors,
  manualReference,
  clearTarget,
  checkRegistrations,
  localSelected,
  localCheckSets,
  savedCheckTemplate,
  savedCheckTemplateFailed,
  onRetrySaveCheckTemplate,
  onSaveCheckTemplate,
  onClearCheckTemplate,
  canonicalSelected,
  checks,
  eligibilityAccessError,
  eligibilityBusy,
  eligibilityPending,
  submissionPhase,
  admissionWaiting,
  eligibilityWaiting,
  localEligibility,
  eligibilityError,
  creationError,
  preflightStatus,
  preflightReady,
  restoredAttempt,
  wait,
  waitLabel,
  waitSeconds,
  onSubmit,
  onPrimaryAction,
  selectTarget,
  normalizeManualReference,
  onManualKeyDown,
  onCheckSetChange,
  manualOpen,
  onManualOpenChange,
  ...discovery
}: ScanCreateViewProps & { sourceNavigation?: ReactNode }) {
  const confirmationTitle = useRef<HTMLHeadingElement>(null);
  const composingInput = useRef<HTMLInputElement | null>(null);
  const launchWaiting = admissionWaiting || eligibilityWaiting;
  const selectedReference = publicImageReference.safeParse(imageReference).data ?? '';
  const waitingForCheck = !preflightReady && preflightStatus !== 'failed' && !restoredAttempt;
  const actionBlocked =
    demo ||
    !live ||
    !selectedReference ||
    !checks.length ||
    busy ||
    eligibilityBusy ||
    eligibilityPending ||
    eligibilityAccessError === 401 ||
    launchWaiting ||
    waitingForCheck ||
    (preflightStatus === 'failed' && localEligibility?.reason === 'UNSUPPORTED_SCAN');

  return (
    <section className="workbench-v2 workbench-v2--create scan-create-page" aria-labelledby="new-scan">
      <header className="workbench-v2__heading">
        <div>
          <h1 id="new-scan">Новая проверка</h1>
          {repeatNotice ? <p>{repeatNotice}</p> : null}
          {demo ? (
            <p>
              В демо можно выбрать тестовый образ и настроить проверки. Поиск и запуск доступны в аккаунте.
            </p>
          ) : null}
        </div>
      </header>
      {sourceNavigation}

      <div className="workbench-v2__create-layout">
        <form
          className="workbench-v2__form"
          aria-label="Параметры скана"
          onKeyDownCapture={({ key, keyCode, nativeEvent, target }) => {
            composingInput.current =
              target instanceof HTMLInputElement &&
              target.type === 'text' &&
              (keyCode === 229 || (key === 'Enter' && nativeEvent.isComposing))
                ? target
                : null;
          }}
          onPointerDownCapture={() => {
            composingInput.current = null;
          }}
          onSubmit={(event) => {
            // Cancel implicit submission, not the key event that commits the IME candidate.
            if (
              composingInput.current &&
              composingInput.current === event.currentTarget.ownerDocument.activeElement
            ) {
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
            clearTarget={clearTarget}
            selectTarget={selectTarget}
            normalizeManualReference={normalizeManualReference}
            onManualKeyDown={onManualKeyDown}
            preflightReady={preflightReady}
            manualOpen={manualOpen}
            onManualOpenChange={onManualOpenChange}
          />
          <ScanCreateChecksSection
            demo={demo}
            busy={busy}
            errors={errors}
            localSelected={localSelected}
            localCheckSets={localCheckSets}
            savedCheckTemplate={savedCheckTemplate}
            savedCheckTemplateFailed={savedCheckTemplateFailed}
            onRetrySaveCheckTemplate={onRetrySaveCheckTemplate}
            onSaveCheckTemplate={onSaveCheckTemplate}
            onClearCheckTemplate={onClearCheckTemplate}
            canonicalSelected={canonicalSelected}
            checkRegistrations={checkRegistrations}
            onCheckSetChange={onCheckSetChange}
            onNext={() => {
              if (validateManualSelection()) {
                focusScanCreateStep(confirmationTitle.current, 'start');
              }
            }}
          />
          <ScanCreateConfirmationSection
            previousReport={previousReport}
            rememberFormReturn={rememberFormReturn}
            demo={demo}
            live={live}
            busy={busy}
            imageReference={selectedReference}
            errors={errors}
            canonicalSelected={canonicalSelected}
            eligibilityAccessError={eligibilityAccessError}
            eligibilityPending={eligibilityPending || eligibilityBusy}
            submissionPhase={submissionPhase}
            localEligibility={localEligibility}
            eligibilityError={eligibilityError}
            creationError={creationError}
            preflightStatus={preflightStatus}
            restoredAttempt={restoredAttempt}
            wait={wait}
            waitLabel={waitLabel}
            waitSeconds={waitSeconds}
            onPrimaryAction={onPrimaryAction}
            confirmationTitle={confirmationTitle}
            launchWaiting={launchWaiting}
            actionBlocked={actionBlocked}
          />
        </form>
      </div>
      <WorkbenchLink to={scanWorkspacePaths(demo).list}>
        <ArrowLeft size={16} aria-hidden="true" /> К списку
      </WorkbenchLink>
    </section>
  );
}
