import { useId, useState } from 'react';
import { REPORT_RULE_ID_PATTERN, type SecretReportQuery } from '@/shared/api/scans/reportView';
import { ScanSelect } from '@/shared/ui/fields/ScanSelect';
import { Controls } from '../Controls/Controls';

export function SecretReportControls({
  query,
  onChange,
  disabled,
}: {
  query: SecretReportQuery;
  onChange: (query: SecretReportQuery) => void;
  disabled: boolean;
}) {
  const [ruleId, setRuleId] = useState(query.ruleId ?? '');
  const [ruleError, setRuleError] = useState(false);
  const ruleIdPrefix = useId();
  // A typed code requires explicit submission. An empty field removes the old code on the next read.
  const activeQuery = !ruleId && query.ruleId ? { ...query, ruleId: null } : query;

  return (
    <Controls
      label="Возможные секреты"
      focusQueryKey={JSON.stringify(query)}
      limit={query.limit ?? 25}
      sort={query.sort ?? 'ruleId:asc'}
      sorts={['ruleId:asc', 'ruleId:desc', 'line:asc', 'line:desc']}
      disabled={disabled}
      onLimit={(limit) => onChange({ ...activeQuery, limit })}
      onSort={(sort) => onChange({ ...activeQuery, sort: sort as SecretReportQuery['sort'] })}
    >
      <label>
        Номер строки
        <ScanSelect
          value={query.linePresence ?? ''}
          onValueChange={(value) =>
            onChange({
              ...activeQuery,
              linePresence: value === 'known' || value === 'unknown' ? value : null,
            })
          }
          options={[
            { value: '', label: 'Все строки' },
            { value: 'known', label: 'Известен' },
            { value: 'unknown', label: 'Неизвестен' },
          ]}
        />
      </label>
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();

          if (disabled) {
            return;
          }

          if (ruleId && !REPORT_RULE_ID_PATTERN.test(ruleId)) {
            setRuleError(true);

            return;
          }

          setRuleError(false);
          onChange({ ...query, ruleId: ruleId || null });
        }}
      >
        <label>
          Код правила
          <input
            value={ruleId}
            maxLength={80}
            pattern={'[A-Za-z0-9._\\-]{1,80}'}
            aria-invalid={ruleError}
            aria-describedby={`${ruleIdPrefix}-help${ruleError ? ` ${ruleIdPrefix}-error` : ''}`}
            onChange={(event) => {
              setRuleId(event.target.value);
              setRuleError(false);
            }}
          />
        </label>
        {ruleError ? (
          <p id={`${ruleIdPrefix}-error`} role="alert">
            Код правила: от 1 до 80 символов — буквы, цифры, точка, подчёркивание или дефис.
          </p>
        ) : null}
        {query.ruleId && query.ruleId !== ruleId ? <p>Применено правило: {query.ruleId}</p> : null}
        <button type="submit">Найти по правилу</button>
        <button
          type="button"
          onClick={() => {
            setRuleId('');
            setRuleError(false);
            onChange({ ...query, ruleId: null });
          }}
        >
          Сбросить правило
        </button>
        <small id={`${ruleIdPrefix}-help`}>
          Поиск по точному коду правила. Значения секретов не показываются.
        </small>
      </form>
    </Controls>
  );
}
