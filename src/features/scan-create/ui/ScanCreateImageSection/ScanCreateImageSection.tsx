import { Check, ChevronRight } from 'lucide-react';
import { OLDER_IMAGE_PRESETS } from '../../model/imageSelection';
import type { ScanCreateViewProps, ScanImageDiscoveryProps } from '../../model/viewTypes';
import { ScanImageDiscovery } from '../ScanImageDiscovery/ScanImageDiscovery';
import { pinnedExample } from '../../scanCreateSchema';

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
          <legend>Устаревшие версии — только для тестирования, не для рабочих приложений</legend>
          <p>Первый пример — устаревшая сборка Node.js сентября 2023 года для изучения уязвимостей. Число находок определяется проверкой.</p>
          <div className="scan-a1__targets">
            {OLDER_IMAGE_PRESETS.map(target => <button key={target.reference} type="button" className="scan-a1__target"
              aria-pressed={imageReference === target.reference} onClick={() => selectTarget({ ...target, scannable: false })}>
              <strong>{target.label}</strong><span>Выбрать и проверить доступность</span>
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
          aria-invalid={!!errors.imageReference} aria-describedby="image-reference-help image-reference-error" />
        <p id="image-reference-error" role={errors.imageReference ? 'alert' : undefined}>
          {errors.imageReference?.type === 'manual' ? errors.imageReference.message
            : errors.imageReference ? 'Укажите публичный образ Docker Hub с версией, например nginx:1.24. Ссылки на сайты и другие реестры не подходят.' : null}
        </p>
        <p id="image-reference-help">Например: nginx:1.24 или owner/name:Tag. Дополним адрес и сохраним регистр тега. Не вводите пароли, токены или ссылки на сайты.</p>
        <button type="button" disabled={busy} onClick={() => normalizeManualReference(true)}>Использовать адрес</button>
        <details>
          <summary>Полный адрес и точная сборка</summary>
          <p>Также принимаются docker.io/… и registry-1.docker.io/… с явным тегом или @sha256:… для точной сборки. Другие реестры не поддерживаются.</p>
        </details>
        <details><summary>Сохранённый пример для прежнего профиля</summary>
          <button type="button" disabled={busy} onClick={() => selectTarget(pinnedExample)}>Выбрать закреплённый nginx</button>
          <p>Совместимость с прежним профилем тоже требует актуального допуска сервера.</p>
        </details>
      </details>
    </section>
  );
}
