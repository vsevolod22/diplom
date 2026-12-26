import { useLayoutEffect, useRef, useState } from 'react';
import { BookmarkCheck, BookmarkPlus, Trash2 } from 'lucide-react';
import { PreferenceSaveWarning } from '@/shared/ui/feedback/PreferenceSaveWarning';
import type { ScanCreateViewProps } from '../../../model/viewTypes';
import { CheckPresets } from '../CheckPresets/CheckPresets';
import { CheckTemplateDialog, type TemplateConfirmation } from '../CheckTemplateDialog/CheckTemplateDialog';
import { sameChecks } from '../checkSets';

type Props = Pick<
  ScanCreateViewProps,
  | 'busy'
  | 'localSelected'
  | 'localCheckSets'
  | 'canonicalSelected'
  | 'savedCheckTemplate'
  | 'savedCheckTemplateFailed'
  | 'onRetrySaveCheckTemplate'
  | 'onSaveCheckTemplate'
  | 'onClearCheckTemplate'
  | 'onCheckSetChange'
> & { demo?: boolean };

export function CheckTemplates({
  demo,
  busy,
  canonicalSelected,
  savedCheckTemplate,
  savedCheckTemplateFailed,
  onRetrySaveCheckTemplate,
  onSaveCheckTemplate,
  onClearCheckTemplate,
  ...presets
}: Props) {
  const savedActive = savedCheckTemplate !== null && sameChecks(canonicalSelected, savedCheckTemplate);
  const saveLabel = demo ? 'Сохранить только в демо' : 'Сохранить как мой';
  const savedLabel = demo ? 'Сохранено только в демо' : 'Набор сохранён';
  const SaveIcon = savedActive && !savedCheckTemplateFailed ? BookmarkCheck : BookmarkPlus;
  const saveButton = useRef<HTMLButtonElement>(null);
  const removeButton = useRef<HTMLButtonElement>(null);
  const focusAfterSave = useRef(false);
  const [confirmation, setConfirmation] = useState<TemplateConfirmation | null>(null);
  const removing = confirmation?.action === 'remove';

  useLayoutEffect(() => {
    if (focusAfterSave.current) {
      focusAfterSave.current = false;

      if (savedActive) {
        removeButton.current?.focus();
      }
    }

    // A confirmation applies only to the pair of sets shown when it opened.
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

  function requestChange(action: TemplateConfirmation['action']) {
    if (savedCheckTemplate) {
      setConfirmation({ action, saved: savedCheckTemplate, selected: canonicalSelected });
    } else if (action === 'replace') {
      focusAfterSave.current = true;
      onSaveCheckTemplate();
    }
  }

  function restoreFocus() {
    const preferred = removing ? removeButton.current : saveButton.current;
    const fallback = removing ? saveButton.current : removeButton.current;
    (preferred && !preferred.disabled ? preferred : fallback)?.focus();
  }

  return (
    <>
      <div className="scan-checks__presets">
        <CheckPresets
          {...presets}
          demo={demo}
          canonicalSelected={canonicalSelected}
          savedCheckTemplate={savedCheckTemplate}
          savedActive={savedActive}
        />
        <div className="scan-checks__preset-tools">
          <button
            ref={saveButton}
            type="button"
            className="scan-checks__preset-action"
            disabled={!canonicalSelected.length || savedActive}
            onClick={() => requestChange('replace')}
          >
            <SaveIcon size={12} strokeWidth={2} aria-hidden="true" />
            {!savedActive ? saveLabel : savedCheckTemplateFailed ? 'Не сохранено' : savedLabel}
          </button>
          {savedCheckTemplate !== null ? (
            <button
              ref={removeButton}
              type="button"
              className="scan-checks__preset-clear"
              onClick={() => requestChange('remove')}
            >
              <Trash2 size={12} strokeWidth={2} aria-hidden="true" />
              Удалить
            </button>
          ) : null}
        </div>
      </div>

      {confirmation ? (
        <CheckTemplateDialog
          confirmation={confirmation}
          onClose={() => setConfirmation(null)}
          onConfirm={removing ? onClearCheckTemplate : onSaveCheckTemplate}
          restoreFocus={restoreFocus}
        />
      ) : null}

      {savedCheckTemplateFailed ? (
        <div className="mb-3">
          <PreferenceSaveWarning
            message="Не удалось сохранить набор в браузере."
            onRetry={onRetrySaveCheckTemplate}
          />
        </div>
      ) : null}
    </>
  );
}
