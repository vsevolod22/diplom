import { Check, ChevronRight } from 'lucide-react';
import { OLDER_IMAGE_PRESETS } from '../../model/imageSelection';
import type { ScanCreateViewProps, ScanImageDiscoveryProps } from '../../model/viewTypes';
import { ScanImageDiscovery } from '../ScanImageDiscovery/ScanImageDiscovery';
import { imageReferenceError, pinnedExample } from '../../scanCreateSchema';

type ScanCreateImageSectionProps = ScanImageDiscoveryProps &
  Pick<ScanCreateViewProps, 'errors' | 'manualReference' | 'normalizeManualReference' | 'onManualKeyDown'>;

export function ScanCreateImageSection({
  demo, busy, imageReference, errors, manualReference, selectTarget, normalizeManualReference, onManualKeyDown,
  ...discovery
}: ScanCreateImageSectionProps) {
  const { repository } = discovery;

  return (
    <section className="workbench-v2__section workbench-v2__image scan-image-selection" aria-labelledby="image-section-title">
      <h2 id="image-section-title"><span className="workbench-v2__step">1</span> Образ</h2>
      <ScanImageDiscovery key={repository} {...discovery} demo={demo} busy={busy}
        imageReference={imageReference} selectTarget={selectTarget} />
      <details className="scan-image-selection__examples">
        <summary>Тестовые образы</summary>
        <fieldset className="scan-image-selection__presets" disabled={busy}>
          <legend className="sr-only">Примеры образов</legend>
          <div className="scan-a1__targets">
            {OLDER_IMAGE_PRESETS.map(target => <button key={target.reference} type="button" className="scan-a1__target"
              aria-pressed={imageReference === target.reference} onClick={() => selectTarget({ ...target, scannable: false })}>
              <strong>{target.label}</strong>
              {imageReference === target.reference ? <Check size={18} aria-hidden="true" /> : <ChevronRight size={18} aria-hidden="true" />}
            </button>)}
          </div>
        </fieldset>
      </details>
      <details className="scan-image-selection__manual">
        <summary>Указать адрес вручную</summary>
        <label htmlFor="image-reference">Адрес образа в Docker Hub</label>
        <input id="image-reference" disabled={busy} {...manualReference} autoComplete="off" spellCheck={false}
          onKeyDown={onManualKeyDown}
          aria-invalid={!!errors.imageReference}
          aria-describedby={errors.imageReference ? 'image-reference-error' : 'image-reference-help'} />
        <p id="image-reference-error" role={errors.imageReference ? 'alert' : undefined}>
          {errors.imageReference?.type === 'manual' ? errors.imageReference.message
            : errors.imageReference ? imageReferenceError : null}
        </p>
        <p id="image-reference-help">Например, <code>nginx:1.24</code> или <code>owner/name:Tag</code>.</p>
        <button type="button" disabled={busy} onClick={() => normalizeManualReference(true)}>Использовать адрес</button>
        <details>
          <summary>Полный адрес и точная сборка</summary>
          <p><code>docker.io/owner/name:Tag</code> или <code>registry-1.docker.io/owner/name:Tag</code>. Для точной сборки замените тег на <code>@sha256:…</code>.</p>
        </details>
        <details><summary>Сохранённый пример для прежнего профиля</summary>
          <button type="button" disabled={busy} onClick={() => selectTarget(pinnedExample)}>Выбрать закреплённый nginx</button>
        </details>
      </details>
    </section>
  );
}
