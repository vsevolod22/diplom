import {
  REPORT_AUTOMATION_REVISION,
  useReportPreferences,
  useReportPreferencesSyncStatus,
} from '@/shared/api/preferences/reportPreferences';
import { AgreementLink } from '@/shared/ui/navigation/AgreementLink';
import { Button } from '@/shared/ui/actions/Button';
import type { Choice } from './preferenceForm';
import { useReportPreferenceForm, type PreferenceFormOptions } from './useReportPreferenceForm';
import './ReportPreferencesPanel.css';

export type { ReportPreferencesEdit, ReportPreferencesSuspension } from './preferenceForm';

export function ReportPreferencesPreview() {
  const preferences = useReportPreferences();
  const status = useReportPreferencesSyncStatus();

  if (status !== 'ready' && status !== 'standalone') {
    return null;
  }

  return (
    <span className="demo-auth__disclosure-description">
      <span className="block">Язык описаний: {preferences.language === 'ru' ? 'Русский' : 'Оригинал'}</span>
      <span className="block">
        Автоматический ИИ-разбор: {preferences.autoSummary ? 'Включён' : 'Выключен'}
      </span>
    </span>
  );
}

export function ReportPreferencesPanel(props: PreferenceFormOptions) {
  const { form, status, panel, focus, visible, stale, select, confirm, save } =
    useReportPreferenceForm(props);
  const { selection, locked, currentDraft, saveMessage } = form;

  if (stale) {
    return (
      <section ref={panel} className="report-preferences" aria-label="Настройки отчётов" hidden={!visible}>
        <button type="button" className="demo-auth__text-link" onClick={() => window.location.reload()}>
          Обновить страницу
        </button>
      </section>
    );
  }

  return (
    <section ref={panel} className="report-preferences" aria-label="Настройки отчётов" hidden={!visible}>
      {form.standalone ? <p>Настройки для аккаунта в этом браузере.</p> : null}
      <p
        className="report-preferences__notice"
        ref={focus.loadNotice}
        tabIndex={-1}
        onBlur={focus.releaseFocus}
        role={status === 'loading' ? 'status' : undefined}
      >
        {status === 'loading' ? 'Загружаем настройки…' : null}
      </p>
      <form
        onSubmit={(event) => {
          void save(event);
        }}
        aria-busy={status === 'saving'}
      >
        <label htmlFor="report-preferences-language">Язык исходных описаний уязвимостей</label>
        <select
          ref={focus.languageField}
          id="report-preferences-language"
          value={selection.language}
          disabled={locked}
          onChange={(event) => select({ language: event.target.value as Choice['language'] })}
        >
          <option value="original">Оригинал</option>
          <option value="ru">Русский</option>
        </select>

        <label htmlFor="report-preferences-summary">Автоматический ИИ-разбор</label>
        <select
          id="report-preferences-summary"
          value={selection.autoSummary ? 'on' : 'off'}
          disabled={locked}
          onChange={(event) => select({ autoSummary: event.target.value === 'on' })}
        >
          <option value="off">Выключен</option>
          <option value="on">Включён</option>
        </select>

        <div
          id="report-preferences-disclosure"
          className="report-preferences__disclosure"
          data-automation-revision={REPORT_AUTOMATION_REVISION}
        >
          <div className="report-preferences__links">
            <AgreementLink hash="scans" label="Условия проверок" />
            <AgreementLink hash="translation" label="Условия перевода" />
            <AgreementLink hash="summary" label="Условия ИИ-разбора" />
          </div>
        </div>
        <p
          className="report-preferences__notice"
          ref={focus.saveNotice}
          tabIndex={-1}
          onBlur={focus.releaseFocus}
          role={saveMessage ? 'status' : undefined}
        >
          {saveMessage}
        </p>
        {form.needsConfirmation && currentDraft ? (
          <label className="demo-auth__confirmation">
            <input
              id="report-preferences-confirm"
              type="checkbox"
              checked={currentDraft.confirmed}
              onChange={(event) => confirm(event.target.checked)}
            />
            <span>{form.confirmationLabel}</span>
          </label>
        ) : null}
        <Button
          id="report-preferences-save"
          data-click-key={form.submitAction}
          ref={focus.saveButton}
          variant="account-primary"
          type="submit"
          disabled={form.submitDisabled}
        >
          {form.submitLabel}
        </Button>
      </form>
    </section>
  );
}
