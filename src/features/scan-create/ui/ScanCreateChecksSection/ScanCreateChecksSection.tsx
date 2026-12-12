import { ArrowRight, Bug, Check, KeyRound, Layers, Package, SlidersHorizontal } from 'lucide-react';
import { scanCheckLabels } from '@/features/scans/scanProgressPresentation';
import type { ScanCreateViewProps } from '../../model/viewTypes';
import './ScanCreateChecksSection.css';

type ScanCreateChecksSectionProps = Pick<
  ScanCreateViewProps,
  'busy' | 'errors' | 'localSelected' | 'localCheckSets' | 'canonicalSelected' | 'checkRegistrations' | 'onCheckSetChange'
> & { onNext: () => void };

const checkCards = [
  { check: 'secret', title: 'Возможные секреты', description: 'Поиск ключей и паролей', Icon: KeyRound },
  { check: 'sbom', title: 'Состав образа', description: 'Список пакетов и версий', Icon: Package },
  { check: 'vuln', title: 'Уязвимости', description: 'Проверка по базе CVE', Icon: Bug },
  { check: 'config', title: 'Настройки', description: 'Пользователь образа (USER)', Icon: SlidersHorizontal },
] as const;

export function ScanCreateChecksSection({
  busy, errors, localSelected, localCheckSets, canonicalSelected, checkRegistrations, onCheckSetChange, onNext,
}: ScanCreateChecksSectionProps) {
  return (
    <fieldset id="scan-checks" className="workbench-v2__section workbench-v2__checks scan-checks" disabled={busy} aria-invalid={!!errors.checks}
      aria-describedby={errors.checks ? 'scan-checks-error' : undefined}
      aria-errormessage={errors.checks ? 'scan-checks-error' : undefined}>
      <legend><span className="workbench-v2__step">2</span> Проверки</legend>
      {localSelected ? <div role="group" aria-label="Доступные наборы проверок" className="scan-checks__grid">
        {localCheckSets.map(set => <label key={set.join(',')} className="scan-checks__card">
          <input className="scan-checks__input" type="radio" name="local-check-set"
            checked={JSON.stringify(canonicalSelected) === JSON.stringify(set)} onChange={() => onCheckSetChange(set)} />
          <span className="scan-checks__icon" aria-hidden="true"><Layers size={16} strokeWidth={1.8} /></span>
          <span className="scan-checks__copy">
            <strong>{set.map(check => scanCheckLabels[check]).join(' + ')}</strong>
          </span>
          <span className="scan-checks__mark" aria-hidden="true"><Check size={12} strokeWidth={3} /></span>
        </label>)}
      </div> : <div className="scan-checks__grid">
        {checkCards.map(({ check, title, description, Icon }) => <label key={check} className="scan-checks__card">
          <input className="scan-checks__input" type="checkbox" value={check} {...checkRegistrations![check]} />
          <span className="scan-checks__icon" aria-hidden="true"><Icon size={16} strokeWidth={1.8} /></span>
          <span className="scan-checks__copy">
            <strong>{title}</strong>
            <small>{description}</small>
          </span>
          <span className="scan-checks__mark" aria-hidden="true"><Check size={12} strokeWidth={3} /></span>
        </label>)}
      </div>}

      {errors.checks ? <p id="scan-checks-error" role="alert">{errors.checks.message}</p> : null}
      <button type="button" className="scan-create-page__next scan-checks__next"
        onClick={onNext}>
        К подтверждению <ArrowRight size={16} aria-hidden="true" />
      </button>
    </fieldset>
  );
}
