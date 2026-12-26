import type { RuntimeFormFields } from '../useRuntimeForm';

type Props = {
  subject: string;
  busy: boolean;
  liveCapture: boolean;
  fields: RuntimeFormFields;
  onMode: (mode: RuntimeFormFields['mode']) => void;
  onTarget: (targetId: string) => void;
  onInput: (input: string) => void;
  onConfirm: () => void;
  onRevoke: () => void;
  onSubmit: () => void;
};

export function RuntimeCaptureForm({
  subject,
  busy,
  liveCapture,
  fields,
  onMode,
  onTarget,
  onInput,
  onConfirm,
  onRevoke,
  onSubmit,
}: Props) {
  const { targets, selected, targetId, mode, consent, input } = fields;
  const consentDisabled =
    busy ||
    !selected ||
    (mode === 'imported-historical' && !selected.importAllowed) ||
    (mode === 'broker-capture' && (!liveCapture || !selected.liveAllowed));
  const submitDisabled =
    busy ||
    !consent ||
    consent.expiresAt <= Date.now() ||
    (mode === 'imported-historical' && !input) ||
    (mode === 'broker-capture' && !liveCapture);

  return (
    <>
      <p role="status">
        Live capture:{' '}
        {liveCapture
          ? 'условно доступен для enrolled Linux-local цели'
          : 'недоступен: требуется квалификация TASK5 и отдельная application topology/protocol'}
        . Наличие Docker не даёт прав.
      </p>
      <label className="block">
        Режим{' '}
        <select
          value={mode}
          disabled={busy}
          onChange={(e) => onMode(e.target.value as RuntimeFormFields['mode'])}
        >
          <option value="imported-historical">Подписанный исторический импорт</option>
          <option value="broker-capture" disabled={!liveCapture}>
            Linux-local capture · qualified only
          </option>
        </select>
      </label>
      <label className="block">
        Зарегистрированная цель{' '}
        <select value={targetId} disabled={busy} onChange={(e) => onTarget(e.target.value)}>
          <option value="">Выберите enrolled target</option>
          {targets.map((t) => (
            <option key={t.targetId} value={t.targetId}>
              {t.context} / {t.containerId}
            </option>
          ))}
        </select>
      </label>
      {!targets.length ? (
        <p>
          Нет enrolled целей для вашей учётной записи. Оператор отдельно регистрирует полный container
          ID/context и публичный signer; Engine enumeration не выполняется.
        </p>
      ) : null}
      {selected ? (
        <p>
          Full ID: <code>{selected.containerId}</code> · context {selected.context} v{selected.contextVersion}
          ; enrollment v{selected.version}
        </p>
      ) : null}
      <button type="button" disabled={consentDisabled} onClick={onConfirm}>
        Подтверждаю только выбранный runtime scope / цель
      </button>
      {consent ? (
        <div>
          <p>
            Consent {consent.consentId} до {new Date(consent.expiresAt).toISOString()}; nonce для
            операторского пакета:
          </p>
          <code>{consent.nonce}</code>
          <p>
            Authority epoch {consent.epoch}; subject <code>{subject}</code>. Пакет подписывает отдельно
            enrolled оператор, приватный ключ не загружается сюда.
          </p>
          <button type="button" disabled={busy} onClick={onRevoke}>
            Отозвать это runtime согласие
          </button>
        </div>
      ) : null}
      {mode === 'imported-historical' ? (
        <label className="block">
          Очищенный signed JSON package (не raw inspect)
          <textarea
            className="block w-full min-w-0 rounded border p-2"
            rows={6}
            value={input}
            disabled={busy}
            onChange={(e) => onInput(e.target.value)}
            maxLength={65536}
          />
        </label>
      ) : null}
      <button type="button" disabled={submitDisabled} onClick={onSubmit}>
        {busy
          ? 'Обработка…'
          : mode === 'imported-historical'
            ? 'Принять исторический пакет'
            : 'Запросить qualified capture'}
      </button>
    </>
  );
}
