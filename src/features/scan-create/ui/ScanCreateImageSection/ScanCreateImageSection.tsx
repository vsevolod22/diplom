import { useEffect, useRef } from 'react';
import { Check, ChevronDown, ChevronRight, FlaskConical, PenLine } from 'lucide-react';
import { publicImageReference } from '@/shared/api/scans/publicImageProfile';
import { OLDER_IMAGE_PRESETS } from '../../model/imageSelection';
import type { ScanCreateViewProps, ScanImageDiscoveryProps } from '../../model/viewTypes';
import { ScanImageDiscovery } from '../ScanImageDiscovery/ScanImageDiscovery';
import { imageReferenceError, pinnedExample } from '../../scanCreateSchema';
import './ScanCreateImageSection.css';

type ScanCreateImageSectionProps = Omit<ScanImageDiscoveryProps, 'selectTarget'> &
  Pick<
    ScanCreateViewProps,
    | 'errors'
    | 'manualReference'
    | 'clearTarget'
    | 'normalizeManualReference'
    | 'onManualKeyDown'
    | 'selectTarget'
    | 'preflightReady'
    | 'manualOpen'
    | 'onManualOpenChange'
  >;

export function ScanCreateImageSection({
  demo,
  busy,
  imageReference,
  errors,
  manualReference,
  clearTarget,
  selectTarget,
  normalizeManualReference,
  onManualKeyDown,
  preflightReady,
  manualOpen,
  onManualOpenChange,
  ...discovery
}: ScanCreateImageSectionProps) {
  const { repository } = discovery;
  const manualDetails = useRef<HTMLDetailsElement>(null);
  const manualInput = useRef<HTMLInputElement>(null);
  const selectedReference = publicImageReference.safeParse(imageReference).data;

  function openManual() {
    if (!manualDetails.current) {
      return;
    }

    manualDetails.current.open = true;
    onManualOpenChange(true);
    manualInput.current?.focus();
  }

  // A validation message must never stay folded away inside the manual branch.
  useEffect(() => {
    if (!errors.imageReference) {
      return;
    }

    const details = manualDetails.current;

    if (details && !details.open) {
      details.open = true;
      onManualOpenChange(true);
    }
  }, [errors.imageReference, onManualOpenChange]);

  return (
    <section
      className="workbench-v2__section workbench-v2__image scan-image-selection"
      aria-labelledby="image-section-title"
    >
      <h2 id="image-section-title">
        <span className="workbench-v2__step">1</span> Образ
      </h2>
      <ScanImageDiscovery
        key={repository}
        {...discovery}
        demo={demo}
        busy={busy}
        imageReference={imageReference}
        selectTarget={(target) => selectTarget(target, true)}
        onOpenManual={openManual}
      />
      {selectedReference ? (
        <div className="scan-image-selection__selected">
          <p>Выбранный адрес: {selectedReference}</p>
          {preflightReady ? (
            <p className="scan-image-selection__availability">Образ доступен для выбранных проверок.</p>
          ) : null}
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              clearTarget();
              (demo
                ? manualDetails.current?.querySelector('summary')
                : discovery.pickerInput.current
              )?.focus();
            }}
          >
            Сбросить выбор
          </button>
        </div>
      ) : null}
      <details className="scan-image-selection__examples">
        <summary>
          <FlaskConical className="scan-image-selection__summary-icon" size={18} aria-hidden="true" />
          Тестовые образы
          <ChevronDown className="scan-image-selection__disclosure" size={18} aria-hidden="true" />
        </summary>
        <fieldset className="scan-image-selection__presets" disabled={busy}>
          <legend className="sr-only">Примеры образов</legend>
          <p>
            {demo
              ? 'Примеры адресов для демо.'
              : 'Это примеры адресов. Доступность проверяется через Docker Hub.'}
          </p>
          <div className="scan-a1__targets">
            {OLDER_IMAGE_PRESETS.map((target) => (
              <button
                key={target.reference}
                type="button"
                className="scan-a1__target"
                aria-pressed={imageReference === target.reference}
                onClick={() => selectTarget({ ...target, scannable: false })}
              >
                <strong>{target.label}</strong>
                {imageReference === target.reference ? (
                  <Check size={18} aria-hidden="true" />
                ) : (
                  <ChevronRight size={18} aria-hidden="true" />
                )}
              </button>
            ))}
          </div>
        </fieldset>
      </details>
      <details
        className="scan-image-selection__manual"
        ref={manualDetails}
        open={manualOpen}
        onToggle={(event) => {
          if (event.currentTarget.open !== manualOpen) {
            onManualOpenChange(event.currentTarget.open);
          }
        }}
        data-filled={selectedReference ? 'true' : undefined}
      >
        <summary>
          <PenLine className="scan-image-selection__summary-icon" size={18} aria-hidden="true" />
          Указать адрес вручную
          <span className="scan-image-selection__manual-state" aria-hidden="true" />
          <ChevronDown className="scan-image-selection__disclosure" size={18} aria-hidden="true" />
        </summary>
        <label htmlFor="image-reference">Адрес образа в Docker Hub</label>
        <input
          id="image-reference"
          disabled={busy}
          {...manualReference}
          ref={(element) => {
            manualReference.ref(element);
            manualInput.current = element;
          }}
          autoComplete="off"
          spellCheck={false}
          onKeyDown={onManualKeyDown}
          aria-invalid={!!errors.imageReference}
          aria-describedby={errors.imageReference ? 'image-reference-error' : 'image-reference-help'}
        />
        <p id="image-reference-error" role={errors.imageReference ? 'alert' : undefined}>
          {errors.imageReference?.type === 'manual'
            ? errors.imageReference.message
            : errors.imageReference
              ? imageReferenceError
              : null}
        </p>
        <p id="image-reference-help">
          Например, <code>nginx:1.24</code> или <code>owner/name:Tag</code>.{' '}
          {demo
            ? 'В демо проверяется только формат адреса. Доступность образа можно проверить в аккаунте.'
            : 'Поиск в каталоге не нужен, но доступность образа всё равно проверяется через Docker Hub.'}
        </p>
        <button
          type="button"
          className="scan-image-selection__apply"
          disabled={busy}
          onClick={() => normalizeManualReference(true)}
        >
          Использовать адрес
        </button>
        <details>
          <summary>Полный адрес и точная сборка</summary>
          <p>
            <code>docker.io/owner/name:Tag</code> или <code>registry-1.docker.io/owner/name:Tag</code>. Для
            точной сборки замените тег на <code>@sha256:…</code>.
          </p>
        </details>
        <details>
          <summary>Общий пример адреса nginx</summary>
          <p>
            Фиксированная сборка для повторяемого выбора.
            {!demo && ' Доступность проверяется через Docker Hub.'}
          </p>
          <button type="button" disabled={busy} onClick={() => selectTarget(pinnedExample)}>
            Выбрать закреплённый nginx
          </button>
        </details>
      </details>
    </section>
  );
}
