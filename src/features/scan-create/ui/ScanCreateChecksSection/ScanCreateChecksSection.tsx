import * as AlertDialog from '@radix-ui/react-alert-dialog';
import { useLayoutEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Bookmark,
  BookmarkCheck,
  BookmarkPlus,
  Bug,
  Check,
  KeyRound,
  Layers,
  Package,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import { scanCheckLabels } from '@/features/scans/scanProgressPresentation';
import { scanChecks } from '@/shared/api/scans/scanTransport';
import { PreferenceSaveWarning } from '@/shared/ui/feedback/PreferenceSaveWarning';
import { Button } from '@/shared/ui/actions/Button';
import '@/shared/ui/dialogs/scan-info-dialog.css';
import type { FormValues } from '../../scanCreateSchema';
import type { ScanCreateViewProps } from '../../model/viewTypes';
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
  {
    id: 'sbom-vuln',
    label: 'Состав+CVE',
    description: 'Состав образа и уязвимости',
    checks: ['sbom', 'vuln'],
  },
  {
    id: 'secret-config',
    label: 'Секреты+USER',
    description: 'Возможные секреты и настройки образа',
    checks: ['secret', 'config'],
  },
];

function sameChecks(left: readonly string[], right: readonly string[]) {
  return left.length === right.length && left.every((check, index) => check === right[index]);
}

function allowsChecks(
  localSelected: boolean,
  localCheckSets: readonly (readonly string[])[],
  checks: readonly string[],
) {
  return !localSelected || localCheckSets.some((set) => sameChecks(set, checks));
}

function checkSetLabel(checks: readonly string[]) {
  return checks.map((check) => scanCheckLabels[check as keyof typeof scanCheckLabels]).join(' + ');
}

export function ScanCreateChecksSection({
  demo,
  busy,
  errors,
  localSelected,
  localCheckSets,
  canonicalSelected,
  checkRegistrations,
  savedCheckTemplate,
  savedCheckTemplateFailed,
  onRetrySaveCheckTemplate,
  onSaveCheckTemplate,
  onClearCheckTemplate,
  onCheckSetChange,
  onNext,
}: ScanCreateChecksSectionProps) {
  const availableTemplates = checkTemplates.filter((template) =>
    allowsChecks(localSelected, localCheckSets, template.checks),
  );
  const savedAvailable =
    savedCheckTemplate !== null && allowsChecks(localSelected, localCheckSets, savedCheckTemplate);
  const savedActive = savedCheckTemplate !== null && sameChecks(canonicalSelected, savedCheckTemplate);
  const saveDisabled = !canonicalSelected.length || savedActive;
  const saveLabel = demo ? 'Сохранить только в демо' : 'Сохранить как мой';
  const savedLabel = demo ? 'Сохранено только в демо' : 'Набор сохранён';
  const saveButton = useRef<HTMLButtonElement>(null);
  const removeButton = useRef<HTMLButtonElement>(null);
  const focusAfterSave = useRef(false);
  const [confirmation, setConfirmation] = useState<{
    action: 'replace' | 'remove';
    saved: readonly string[];
    selected: readonly string[];
  } | null>(null);
  const removing = confirmation?.action === 'remove';

  useLayoutEffect(() => {
    if (focusAfterSave.current) {
      focusAfterSave.current = false;

      if (savedActive) {
        removeButton.current?.focus();
      }
    }

    if (
      confirmation &&
      (busy ||
        !savedCheckTemplate ||
        !sameChecks(confirmation.saved, savedCheckTemplate) ||
        !sameChecks(confirmation.selected, canonicalSelected))
    ) {
      setConfirmation(null);
    }
  }, [busy, savedActive, savedCheckTemplate, canonicalSelected, confirmation]);

  function save() {
    if (savedCheckTemplate) {
      setConfirmation({ action: 'replace', saved: savedCheckTemplate, selected: canonicalSelected });

      return;
    }

    focusAfterSave.current = true;
    onSaveCheckTemplate();
  }

  function applyCheckSet(checks: CheckSet) {
    if (sameChecks(canonicalSelected, checks)) {
      return;
    }

    onCheckSetChange([...checks]);
  }

  return (
    <fieldset
      id="scan-checks"
      className="workbench-v2__section workbench-v2__checks scan-checks"
      disabled={busy}
      aria-invalid={!!errors.checks}
      aria-describedby={errors.checks ? 'scan-checks-error' : undefined}
      aria-errormessage={errors.checks ? 'scan-checks-error' : undefined}
    >
      <legend>
        <span className="workbench-v2__step">2</span> Проверки
      </legend>

      <p className="scan-checks__selection">
        Выбрано {canonicalSelected.length} из {scanChecks.length}
        {canonicalSelected.length ? ` · ${checkSetLabel(canonicalSelected)}` : ''}
      </p>
      <div className="scan-checks__presets">
        <div className="scan-checks__presets-group" role="group" aria-label="Готовые наборы проверок">
          {availableTemplates.map((template) => (
            <button
              key={template.id}
              type="button"
              className="scan-checks__preset"
              title={template.description}
              aria-pressed={sameChecks(canonicalSelected, template.checks)}
              onClick={() => applyCheckSet(template.checks)}
            >
              {template.label}
            </button>
          ))}
          {savedAvailable ? (
            <button
              type="button"
              className="scan-checks__preset scan-checks__preset--saved"
              title={`Мой набор: ${checkSetLabel(savedCheckTemplate)}`}
              aria-pressed={savedActive}
              onClick={() => applyCheckSet(savedCheckTemplate)}
            >
              <Bookmark size={12} strokeWidth={2} aria-hidden="true" />
              {demo ? 'Мой в демо' : 'Мой'}
              <span className="sr-only">: {checkSetLabel(savedCheckTemplate)}</span>
            </button>
          ) : null}
        </div>
        <div className="scan-checks__preset-tools">
          <button
            ref={saveButton}
            type="button"
            className="scan-checks__preset-action"
            disabled={saveDisabled}
            onClick={save}
          >
            {savedActive && !savedCheckTemplateFailed ? (
              <BookmarkCheck size={12} strokeWidth={2} aria-hidden="true" />
            ) : (
              <BookmarkPlus size={12} strokeWidth={2} aria-hidden="true" />
            )}
            {!savedActive ? saveLabel : savedCheckTemplateFailed ? 'Не сохранено' : savedLabel}
          </button>
          {savedCheckTemplate !== null ? (
            <button
              ref={removeButton}
              type="button"
              className="scan-checks__preset-clear"
              onClick={() =>
                setConfirmation({ action: 'remove', saved: savedCheckTemplate, selected: canonicalSelected })
              }
            >
              <Trash2 size={12} strokeWidth={2} aria-hidden="true" />
              Удалить
            </button>
          ) : null}
        </div>
      </div>

      {confirmation ? (
        <AlertDialog.Root
          open
          onOpenChange={(open) => {
            if (!open) {
              setConfirmation(null);
            }
          }}
        >
          <AlertDialog.Portal>
            <AlertDialog.Overlay className="scan-info-overlay" />
            <AlertDialog.Content
              className="scan-info-dialog preference-leave max-w-md"
              onCloseAutoFocus={(event) => {
                event.preventDefault();
                const preferred = removing ? removeButton.current : saveButton.current;
                const fallback = removing ? saveButton.current : removeButton.current;
                (preferred && !preferred.disabled ? preferred : fallback)?.focus();
              }}
            >
              <div className="scan-info-dialog__body grid gap-4">
                <AlertDialog.Title className="scan-info-dialog__title">
                  {removing ? 'Удалить сохранённый набор?' : 'Заменить сохранённый набор?'}
                </AlertDialog.Title>
                <AlertDialog.Description>
                  {removing ? 'Будет удалён' : 'Будет заменён'} набор: {checkSetLabel(confirmation.saved)}.
                  {!removing && ` Новый набор: ${checkSetLabel(confirmation.selected)}.`}
                </AlertDialog.Description>
                <div className="flex flex-col gap-3 sm:flex-row sm:justify-end">
                  <AlertDialog.Cancel asChild>
                    <Button type="button">Отмена</Button>
                  </AlertDialog.Cancel>
                  <AlertDialog.Action asChild>
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={removing ? onClearCheckTemplate : onSaveCheckTemplate}
                    >
                      {removing ? 'Удалить набор' : 'Заменить набор'}
                    </Button>
                  </AlertDialog.Action>
                </div>
              </div>
            </AlertDialog.Content>
          </AlertDialog.Portal>
        </AlertDialog.Root>
      ) : null}

      {savedCheckTemplateFailed ? (
        <div className="mb-3">
          <PreferenceSaveWarning
            message="Не удалось сохранить набор в браузере."
            onRetry={onRetrySaveCheckTemplate}
          />
        </div>
      ) : null}

      {localSelected ? (
        <div
          key="qualified"
          role="group"
          aria-label="Доступные наборы проверок"
          className="scan-checks__grid"
        >
          {localCheckSets.map((set) => (
            <label key={set.join(',')} className="scan-checks__card">
              <input
                className="scan-checks__input"
                type="radio"
                name="local-check-set"
                checked={sameChecks(canonicalSelected, set)}
                onChange={() => onCheckSetChange([...set])}
              />
              <span className="scan-checks__icon" aria-hidden="true">
                <Layers size={16} strokeWidth={1.8} />
              </span>
              <span className="scan-checks__copy">
                <strong>
                  {set.map((check) => scanCheckLabels[check as keyof typeof scanCheckLabels]).join(' + ')}
                </strong>
              </span>
              <span className="scan-checks__mark" aria-hidden="true">
                <Check size={12} strokeWidth={3} />
              </span>
            </label>
          ))}
        </div>
      ) : (
        <div className="scan-checks__grid">
          {checkCards.map(({ check, title, description, Icon }) => (
            <label key={check} className="scan-checks__card">
              <input
                className="scan-checks__input"
                type="checkbox"
                value={check}
                {...checkRegistrations![check]}
              />
              <span className="scan-checks__icon" aria-hidden="true">
                <Icon size={16} strokeWidth={1.8} />
              </span>
              <span className="scan-checks__copy">
                <strong>{title}</strong>
                <small>{description}</small>
              </span>
              <span className="scan-checks__mark" aria-hidden="true">
                <Check size={12} strokeWidth={3} />
              </span>
            </label>
          ))}
        </div>
      )}

      {errors.checks ? (
        <p id="scan-checks-error" role="alert">
          {errors.checks.message}
        </p>
      ) : null}
      <button type="button" className="scan-create-page__next scan-checks__next" onClick={onNext}>
        К подтверждению <ArrowRight size={16} aria-hidden="true" />
      </button>
    </fieldset>
  );
}
