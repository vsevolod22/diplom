import { ArrowRight } from 'lucide-react';
import { scanCheckLabels } from '@/features/scans/scanProgressPresentation';
import type { ScanCreateViewProps } from '../../model/viewTypes';

type ScanCreateChecksSectionProps = Pick<
  ScanCreateViewProps,
  'busy' | 'errors' | 'localSelected' | 'localCheckSets' | 'canonicalSelected' | 'checkRegistrations' | 'onCheckSetChange'
> & { onNext: () => void };

export function ScanCreateChecksSection({
  busy, errors, localSelected, localCheckSets, canonicalSelected, checkRegistrations, onCheckSetChange, onNext,
}: ScanCreateChecksSectionProps) {
  return (
    <fieldset id="scan-checks" className="workbench-v2__section workbench-v2__checks" disabled={busy} aria-invalid={!!errors.checks}
      aria-describedby={errors.checks ? 'scan-checks-error' : undefined}
      aria-errormessage={errors.checks ? 'scan-checks-error' : undefined}>
      <legend><span className="workbench-v2__step">2</span> Проверки</legend>
      {localSelected ? <div role="group" aria-label="Доказанные наборы локального профиля">
        {localCheckSets.map(set => <label key={set.join(',')}><input type="radio" name="local-check-set"
          checked={JSON.stringify(canonicalSelected) === JSON.stringify(set)} onChange={() => onCheckSetChange(set)} />
          <span>{set.map(check => scanCheckLabels[check]).join(' + ')}</span></label>)}
        <p>Для этого образа доступны только показанные наборы проверок. Проверка настроек образа недоступна.</p>
      </div> : <div className="workbench-v2__check-options">
        <label>
          <input type="checkbox" value="secret" {...checkRegistrations!.secret} />
          <span><strong>Возможные секреты</strong><small>Поиск ключей и паролей</small></span>
        </label>
        <label>
          <input type="checkbox" value="sbom" {...checkRegistrations!.sbom} />
          <span><strong>Состав образа</strong><small>Список пакетов и версий</small></span>
        </label>
        <label>
          <input type="checkbox" value="vuln" {...checkRegistrations!.vuln} />
          <span><strong>Уязвимости</strong><small>Сравнение пакетов с базой известных проблем</small></span>
        </label>
        <label>
          <input type="checkbox" value="config" {...checkRegistrations!.config} />
          <span><strong>Настройки</strong><small>От какого пользователя запускается образ</small></span>
        </label>
      </div>}

      {errors.checks ? <p id="scan-checks-error" role="alert">{errors.checks.message}</p> : null}
      <button type="button" className="scan-create-page__next"
        onClick={onNext}>
        К подтверждению <ArrowRight size={16} aria-hidden="true" />
      </button>
    </fieldset>
  );
}
