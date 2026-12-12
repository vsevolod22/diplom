import {
  ArrowRight, Bookmark, BookmarkCheck, BookmarkPlus, Bug, Check, KeyRound, Layers, Package,
  SlidersHorizontal, Trash2,
} from 'lucide-react';
import { scanCheckLabels } from '@/features/scans/scanProgressPresentation';
import { scanChecks } from '@/shared/api/scans/scanTransport';
import type { FormValues } from '../../scanCreateSchema';
import type { ScanCreateViewProps } from '../../model/viewTypes';
import './ScanCreateChecksSection.css';

type ScanCreateChecksSectionProps = Pick<
  ScanCreateViewProps,
  | 'busy' | 'errors' | 'localSelected' | 'localCheckSets' | 'canonicalSelected' | 'checkRegistrations'
  | 'savedCheckTemplate' | 'onSaveCheckTemplate' | 'onClearCheckTemplate' | 'onCheckSetChange'
> & { onNext: () => void };

const checkCards = [
  { check: 'secret', title: 'Возможные секреты', description: 'Поиск ключей и паролей', Icon: KeyRound },
  { check: 'sbom', title: 'Состав образа', description: 'Список пакетов и версий', Icon: Package },
  { check: 'vuln', title: 'Уязвимости', description: 'Проверка по базе CVE', Icon: Bug },
  { check: 'config', title: 'Настройки', description: 'Пользователь образа (USER)', Icon: SlidersHorizontal },
] as const;

type CheckSet = FormValues['checks'];
type CheckTemplate = { id: string; label: string; description: string; checks: CheckSet };

const checkTemplates: readonly CheckTemplate[] = [
  { id: 'all', label: 'Всё', description: 'Полный набор: все проверки', checks: [...scanChecks] },
  { id: 'sbom-vuln', label: 'Состав+CVE', description: 'Состав образа и уязвимости', checks: ['sbom', 'vuln'] },
  { id: 'secret-config', label: 'Секреты+USER', description: 'Возможные секреты и настройки образа', checks: ['secret', 'config'] },
];

function sameChecks(left: readonly string[], right: readonly string[]) {
  return left.length === right.length && left.every((check, index) => check === right[index]);
}

function allowsChecks(localSelected: boolean, localCheckSets: readonly (readonly string[])[], checks: readonly string[]) {
  return !localSelected || localCheckSets.some(set => sameChecks(set, checks));
}

function checkSetLabel(checks: readonly string[]) {
  return checks.map(check => scanCheckLabels[check as keyof typeof scanCheckLabels]).join(' + ');
}

export function ScanCreateChecksSection({
  busy, errors, localSelected, localCheckSets, canonicalSelected, checkRegistrations,
  savedCheckTemplate, onSaveCheckTemplate, onClearCheckTemplate, onCheckSetChange, onNext,
}: ScanCreateChecksSectionProps) {
  const availableTemplates = checkTemplates.filter(template => allowsChecks(localSelected, localCheckSets, template.checks));
  const savedAvailable = savedCheckTemplate !== null && allowsChecks(localSelected, localCheckSets, savedCheckTemplate);
  const savedActive = savedCheckTemplate !== null && sameChecks(canonicalSelected, savedCheckTemplate);
  const saveDisabled = !canonicalSelected.length || savedActive;

  function applyCheckSet(checks: CheckSet) {
    if (sameChecks(canonicalSelected, checks)) return;
    onCheckSetChange([...checks]);
  }

  return (
    <fieldset id="scan-checks" className="workbench-v2__section workbench-v2__checks scan-checks" disabled={busy} aria-invalid={!!errors.checks}
      aria-describedby={errors.checks ? 'scan-checks-error' : undefined}
      aria-errormessage={errors.checks ? 'scan-checks-error' : undefined}>
      <legend><span className="workbench-v2__step">2</span> Проверки</legend>

      <div className="scan-checks__presets">
        <div className="scan-checks__presets-group" role="group" aria-label="Готовые наборы проверок">
          {availableTemplates.map(template => (
            <button key={template.id} type="button" className="scan-checks__preset" title={template.description}
              aria-pressed={sameChecks(canonicalSelected, template.checks)} onClick={() => applyCheckSet(template.checks)}>
              {template.label}
            </button>
          ))}
          {savedAvailable ? (
            <button type="button" className="scan-checks__preset scan-checks__preset--saved"
              title={`Мой набор: ${checkSetLabel(savedCheckTemplate)}`}
              aria-pressed={savedActive} onClick={() => applyCheckSet(savedCheckTemplate)}>
              <Bookmark size={12} strokeWidth={2} aria-hidden="true" />
              Мой
              <span className="sr-only">: {checkSetLabel(savedCheckTemplate)}</span>
            </button>
          ) : null}
        </div>
        <div className="scan-checks__preset-tools">
          <button type="button" className="scan-checks__preset-action" disabled={saveDisabled}
            onClick={onSaveCheckTemplate}>
            {savedActive ? <BookmarkCheck size={12} strokeWidth={2} aria-hidden="true" />
              : <BookmarkPlus size={12} strokeWidth={2} aria-hidden="true" />}
            {savedActive ? 'Набор сохранён' : 'Сохранить как мой'}
          </button>
          {savedCheckTemplate !== null ? (
            <button type="button" className="scan-checks__preset-clear" onClick={onClearCheckTemplate}>
              <Trash2 size={12} strokeWidth={2} aria-hidden="true" />
              Удалить
            </button>
          ) : null}
        </div>
      </div>

      {localSelected ? <div role="group" aria-label="Доступные наборы проверок" className="scan-checks__grid">
        {localCheckSets.map(set => <label key={set.join(',')} className="scan-checks__card">
          <input className="scan-checks__input" type="radio" name="local-check-set"
            checked={sameChecks(canonicalSelected, set)} onChange={() => onCheckSetChange([...set])} />
          <span className="scan-checks__icon" aria-hidden="true"><Layers size={16} strokeWidth={1.8} /></span>
          <span className="scan-checks__copy">
            <strong>{set.map(check => scanCheckLabels[check as keyof typeof scanCheckLabels]).join(' + ')}</strong>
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
