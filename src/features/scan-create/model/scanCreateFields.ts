import type { RefObject } from 'react';
import type { UseFormReturn } from 'react-hook-form';
import { publicImageReference } from '@/shared/api/scans/publicImageProfile';
import { useWorkspacePreference } from '@/shared/hooks/useWorkspacePreference';
import {
  deriveScanCreateSelection,
  imageReferenceError,
  pinnedExample,
  type FormValues,
  type ImageEligibility,
  type ImageSuggestion,
} from '../scanCreateSchema';
import { lookupExampleDigest, normalizeDockerHubReference, OLDER_IMAGE_PRESETS } from './imageSelection';
import { canonicalChecks, parseCheckTemplate, type ScanFormSelection } from './scanFormSelection';
import type { ScanCreateViewProps } from './viewTypes';

const manualExamples = [...OLDER_IMAGE_PRESETS, pinnedExample];

export function useScanCheckTemplate(demo: boolean, busy: boolean, selected: FormValues['checks']) {
  const [savedCheckTemplate, save, persistence] = useWorkspacePreference<FormValues['checks'] | null>(
    'check-template',
    demo,
    null,
    parseCheckTemplate,
  );

  return {
    savedCheckTemplate,
    savedCheckTemplateFailed: persistence.failed,
    onRetrySaveCheckTemplate: persistence.retry,
    onSaveCheckTemplate() {
      if (!busy && selected.length) {
        save([...selected]);
      }
    },
    onClearCheckTemplate: () => save(null),
  };
}

type SelectionEdits = {
  isLocked: () => boolean;
  selectedFromDiscovery: RefObject<boolean>;
  saveTarget: (reference: string | null) => void;
  invalidateSelection: (selectedTarget?: string) => void;
  clearAttemptSelection: () => void;
};

export function bindImageReference(
  { getValues, setValue, register, clearErrors, setError, formState: { errors } }: UseFormReturn<FormValues>,
  { isLocked, selectedFromDiscovery, saveTarget, invalidateSelection, clearAttemptSelection }: SelectionEdits,
) {
  function clearTarget() {
    if (isLocked() || !getValues('imageReference')) {
      return;
    }

    invalidateSelection();
    selectedFromDiscovery.current = false;
    clearAttemptSelection();
    saveTarget(null);
    setValue('imageReference', '');
    clearErrors('imageReference');
  }

  function onChangeQuery(navigating: boolean) {
    // Navigating away detaches the picker. Editing a picked tag clears it.
    if (navigating) {
      selectedFromDiscovery.current = false;
    } else if (selectedFromDiscovery.current) {
      clearTarget();
    }
  }

  function selectTarget(target: ImageSuggestion, fromDiscovery = false) {
    if (isLocked() || !publicImageReference.safeParse(target.reference).success) {
      return;
    }

    selectedFromDiscovery.current = fromDiscovery;

    if (getValues('imageReference') === target.reference) {
      return;
    }

    invalidateSelection(target.reference);
    clearAttemptSelection();
    setValue('imageReference', target.reference, { shouldValidate: true });
  }

  function manualError(message: string) {
    setError('imageReference', { type: 'manual', message }, { shouldFocus: true });
  }

  function normalizeManualReference(explicit: boolean) {
    if (isLocked()) {
      return;
    }

    const raw = getValues('imageReference');
    const digest = lookupExampleDigest(raw, manualExamples);

    if (digest) {
      if (!explicit) {
        return;
      }

      if ('target' in digest) {
        selectTarget({ ...digest.target, scannable: false });
      } else {
        manualError(digest.message);
      }

      return;
    }

    const normalized = normalizeDockerHubReference(raw);

    if (normalized && normalized !== raw) {
      selectTarget({ label: 'Введённый адрес', reference: normalized, scannable: false });
    } else if (explicit && !normalized) {
      manualError(imageReferenceError);
    } else if (explicit) {
      selectedFromDiscovery.current = false;
      clearErrors('imageReference');
    }
  }

  function validateManualSelection() {
    const raw = getValues('imageReference');

    if (!raw || publicImageReference.safeParse(raw).success) {
      return true;
    }

    normalizeManualReference(true);

    return publicImageReference.safeParse(getValues('imageReference')).success;
  }

  const onManualKeyDown: ScanCreateViewProps['onManualKeyDown'] = (event) => {
    if (event.key !== 'Enter' || event.nativeEvent.isComposing || event.keyCode === 229) {
      return;
    }

    event.preventDefault();
    normalizeManualReference(true);
  };
  const manualReference = register('imageReference', {
    onChange: () => {
      invalidateSelection();
      selectedFromDiscovery.current = false;
      saveTarget(null);
      clearAttemptSelection();

      if (errors.imageReference) {
        clearErrors('imageReference');
      }
    },
    onBlur: () => normalizeManualReference(false),
  });

  return {
    onChangeQuery,
    clearTarget,
    selectTarget,
    manualReference,
    onManualKeyDown,
    normalizeManualReference,
    validateManualSelection,
  };
}

export function bindScanChecks(
  { register, getValues, setValue, setError, clearErrors }: UseFormReturn<FormValues>,
  { imageReference, checkIdentity }: ScanFormSelection,
  localEligibility: ImageEligibility | null,
  onEdit: () => void,
) {
  const { localSelected, localCheckSets } = deriveScanCreateSelection({ localEligibility, imageReference });

  function changeChecks() {
    onEdit();

    if (!getValues('checks').length) {
      setError('checks', { type: 'required', message: 'Выберите хотя бы одну проверку' });
    } else {
      clearErrors('checks');
    }
  }

  function onCheckSetChange(set: FormValues['checks']) {
    const canonical = canonicalChecks(set);
    const identity = canonical.join(',');

    if (
      !identity ||
      identity === checkIdentity ||
      (localSelected && !localCheckSets.some((allowed) => allowed.join(',') === identity))
    ) {
      return;
    }

    changeChecks();
    setValue('checks', canonical, { shouldValidate: true });
  }

  const registerCheck = () => register('checks', { onChange: changeChecks });

  return {
    localSelected,
    localCheckSets,
    onCheckSetChange,
    checkRegistrations: localSelected
      ? null
      : { secret: registerCheck(), sbom: registerCheck(), vuln: registerCheck(), config: registerCheck() },
  };
}
