import type { scanSession } from '@/shared/api/auth/scanSession';
import type {
  ReportPreferences,
  ReportPreferencesInput,
  ReportPreferencesSyncStatus,
} from '@/shared/api/preferences/reportPreferences';

export type Choice = Pick<ReportPreferencesInput, 'language' | 'autoSummary'>;
type DraftChoice = Choice & { confirmed: boolean };
export type Draft = { source: ReportPreferences; choice: DraftChoice; generation: number };
export type Feedback = { source: ReportPreferences; failed: boolean };
export type ReportPreferencesEdit = {
  source: ReportPreferences;
  choice: Choice;
  generation: number;
  failed: boolean;
  conflict?: boolean;
} | null;
export type PreferencesView = {
  session: ReturnType<typeof scanSession>;
  source: ReportPreferences;
  choice: DraftChoice | null;
};
export type SuspendedView = PreferencesView & {
  focus: { id: string; guard: AbortController } | null;
};
export type ReportPreferencesSuspension = SuspendedView | 'stale' | null;
export type Revalidation = ReportPreferencesSuspension | 'checking' | 'unavailable';

type FormState = {
  preferences: ReportPreferences;
  status: ReportPreferencesSyncStatus;
  generation: number;
  disabled: boolean;
  draft: Draft | null;
  submitted: ReportPreferencesEdit;
  revalidation: Revalidation;
  feedback: Feedback | null;
};

function choicesDiffer(choice: Choice, preferences: ReportPreferences) {
  return choice.language !== preferences.language || choice.autoSummary !== preferences.autoSummary;
}

function reconcileDraft({ preferences, status, generation, draft, revalidation, submitted }: FormState) {
  // The account gate may have remounted this panel before the saving promise resolves.
  const conflict =
    submitted &&
    (submitted.conflict ||
      (!submitted.failed && status === 'ready' && choicesDiffer(submitted.choice, preferences)));
  let failedDraft: DraftChoice | null = null;

  if (submitted && (conflict || submitted.failed || status === 'error')) {
    // Keep only fields edited locally; untouched fields follow the latest account settings.
    const { choice, source } = submitted;
    failedDraft = {
      language: choice.language === source.language ? preferences.language : choice.language,
      autoSummary: choice.autoSummary === source.autoSummary ? preferences.autoSummary : choice.autoSummary,
      confirmed: false,
    };
  }

  const deviceChange =
    !submitted &&
    status === 'ready' &&
    draft?.generation === generation &&
    !choicesDiffer(draft.source, preferences) &&
    draft.source.revision === preferences.revision;
  const restoredDraft =
    typeof revalidation === 'object' && revalidation?.source === preferences ? revalidation.choice : null;
  let currentDraft = restoredDraft ?? failedDraft;

  if (draft?.source === preferences) {
    currentDraft = draft.choice;
  } else if (deviceChange) {
    // A device grant changed. Retain the local choice in this session only, never its confirmation.
    currentDraft = { ...draft.choice, confirmed: false };
  }

  return { conflict, failedDraft, currentDraft };
}

function confirmation(selection: Choice, preferences: ReportPreferences, locked: boolean) {
  const translation = selection.language === 'ru' && preferences.language === 'original';
  const summary = selection.autoSummary && !preferences.autoSummary;
  const needsConfirmation = !locked && (translation || summary);
  const confirmationLabel =
    translation && summary
      ? 'Разрешаю передачу данных для перевода и ИИ-разбора'
      : translation
        ? 'Разрешаю передачу данных для перевода'
        : 'Разрешаю передачу данных для автоматического ИИ-разбора';

  return { needsConfirmation, confirmationLabel };
}

function unsavedChanges(selection: Choice, preferences: ReportPreferences) {
  const current = [
    selection.language !== preferences.language
      ? `Язык: ${preferences.language === 'ru' ? 'русский' : 'оригинал'}.`
      : '',
    selection.autoSummary !== preferences.autoSummary
      ? `Авторазбор ${preferences.autoSummary ? 'включён' : 'выключен'}.`
      : '',
  ]
    .filter(Boolean)
    .join(' ');

  return `${current} Изменения не сохранены. Сохраните ещё раз.`;
}

function messages(
  { status, preferences, submitted, revalidation, feedback }: FormState,
  { failedDraft, conflict }: ReturnType<typeof reconcileDraft>,
  selection: Choice,
  dirty: boolean,
) {
  const currentFeedback = feedback?.source === preferences ? feedback : null;
  let saveMessage: string | null = null;
  let unsavedMessage: string | null = null;

  if (status === 'saving') {
    saveMessage = 'Сохраняем настройки…';
  } else if (
    status === 'ready' &&
    failedDraft &&
    revalidation !== 'checking' &&
    revalidation !== 'unavailable'
  ) {
    if (!dirty) {
      saveMessage = conflict ? 'Выбор совпадает с текущими настройками.' : 'Настройки сохранены.';
    } else if (conflict) {
      saveMessage = 'Настройки изменились в другом окне. Проверьте выбор и сохраните.';
    } else {
      unsavedMessage = unsavedChanges(selection, preferences);
    }
  } else if (currentFeedback?.failed === false) {
    saveMessage = 'Настройки сохранены.';
  }

  let errorMessage = '';

  if (revalidation === 'unavailable') {
    errorMessage = 'Не удалось обновить настройки.';
  } else if (revalidation === 'stale') {
    errorMessage = 'Не удалось подтвердить настройки отчётов.';
  } else if (status === 'error') {
    errorMessage =
      submitted || currentFeedback?.failed
        ? 'Не удалось проверить сохранение.'
        : 'Не удалось загрузить настройки.';
  } else if (currentFeedback?.failed && !failedDraft) {
    errorMessage = 'Не удалось сохранить настройки.';
  }

  return { saveMessage, toastMessage: errorMessage || unsavedMessage };
}

export function preferenceForm(state: FormState) {
  const { preferences, status, submitted, revalidation, disabled } = state;
  const standalone = status === 'standalone';
  const checking = revalidation === 'checking';
  const unavailable = revalidation === 'unavailable';
  const locked = disabled || checking || unavailable || (!standalone && status !== 'ready');
  const reconciled = reconcileDraft(state);
  const { currentDraft } = reconciled;
  // The store stays fail-closed; only this form shows a submitted choice while saving.
  const selection =
    submitted && status !== 'ready' && !standalone ? submitted.choice : (currentDraft ?? preferences);
  const dirty = choicesDiffer(selection, preferences);
  const leaveRisk =
    dirty || status === 'saving' || Boolean(submitted && (status === 'error' || status === 'loading'));
  const { needsConfirmation, confirmationLabel } = confirmation(selection, preferences, locked);
  const missingConfirmation = needsConfirmation && !currentDraft?.confirmed;
  const retry = unavailable || status === 'error';

  return {
    standalone,
    checking,
    unavailable,
    locked,
    currentDraft,
    selection,
    dirty,
    leaveRisk,
    needsConfirmation,
    confirmationLabel,
    missingConfirmation,
    submitDisabled: disabled || checking || (locked && !retry) || missingConfirmation,
    submitAction: retry || status === 'loading' ? 'read' : 'save',
    submitLabel: checking
      ? 'Проверяем настройки…'
      : retry
        ? 'Загрузить настройки'
        : 'Сохранить настройки отчётов',
    ...messages(state, reconciled, selection, dirty),
  };
}

export function preparePreferenceSubmission(
  selection: Choice,
  source: ReportPreferences,
  generation: number,
) {
  const choice = { language: selection.language, autoSummary: selection.autoSummary };
  const next = {
    ...choice,
    ...(choice.autoSummary && source.openAiSummaryConsent
      ? { openAiSummaryConsent: source.openAiSummaryConsent }
      : {}),
    ...(choice.autoSummary && source.moduleApiSummaryConsent
      ? { moduleApiSummaryConsent: source.moduleApiSummaryConsent }
      : {}),
  };
  const submission: NonNullable<ReportPreferencesEdit> = { generation, source, choice, failed: false };

  return { next, submission };
}
