import { useId, useRef, useState } from 'react';

import { Button } from '@/shared/ui/actions/Button';
import { ScanSelect } from '@/shared/ui/fields/ScanSelect';
import { WorkbenchLink } from '@/shared/ui/actions/WorkbenchLink';
import {
  manualBulletinTarget,
  type BulletinCandidate,
  type BulletinRow,
  type BulletinTarget,
} from '../../scanBulletinChecklistModel';
import type { PackageSource } from '@/features/saved-package-lookup';
import type { PackageQuery } from '@/features/saved-package-lookup/query';
import type { CheckedRow } from '../../model/bulletinRows';

export type { CheckedRow } from '../../model/bulletinRows';

const utcDate = new Intl.DateTimeFormat('ru-RU', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'UTC',
});
function formatDate(value?: string) {
  return value && Number.isFinite(Date.parse(value)) ? `${utcDate.format(new Date(value))} UTC` : null;
}

const unavailableDetails = {
  'not-found': 'Сохранённый отчёт недоступен.',
  'not-checked': 'В отчёте нет подтверждённого SBOM.',
  unconfirmed: 'Не удалось подтвердить цель или полноту SBOM.',
};

function BulletinResult({
  checked,
  query,
  index,
  demo,
}: {
  checked: CheckedRow;
  query: PackageQuery;
  index: number;
  demo: boolean;
}) {
  const { result, source } = checked;

  if (result.kind === 'unavailable') {
    return (
      <p>
        <strong>Повторно не проверено</strong>. {unavailableDetails[result.reason]}
      </p>
    );
  }

  const exact = result.versions.some((item) => item.version === query.version);
  const label = exact
    ? 'Версия найдена в новом образе'
    : result.versions.length
      ? 'Обнаружена другая версия'
      : 'Пакет не найден в проверенном SBOM';
  const date = formatDate(result.checkedAt);

  return (
    <div className="scan-bulletin__result">
      <p>
        <strong>{label}</strong>
      </p>
      {!exact && result.versions.length > 0 ? (
        <p>
          В SBOM: <code>{result.versions.map((item) => item.version).join(', ')}</code>
        </p>
      ) : null}
      {date ? (
        <p>
          SBOM проверен: <time dateTime={result.checkedAt}>{date}</time>
        </p>
      ) : null}
      <WorkbenchLink
        to={`${demo ? '/demo/scans' : '/scans'}/${encodeURIComponent(source.scanId)}`}
        aria-label={`Открыть отчёт нового образа, строка ${index + 1}`}
      >
        Открыть отчёт нового образа
      </WorkbenchLink>
    </div>
  );
}

export function BulletinRowEditor({
  row,
  index,
  candidates,
  source,
  checked,
  query,
  demo,
  pending,
  onTarget,
  onEdit,
}: {
  row: BulletinRow;
  index: number;
  candidates: readonly BulletinCandidate[];
  source: PackageSource | null;
  checked?: CheckedRow;
  query: PackageQuery;
  demo: boolean;
  pending: boolean;
  onTarget: (target: BulletinTarget | null) => void;
  onEdit: () => void;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [manual, setManual] = useState(row.target?.scanId === null);
  const [text, setText] = useState(row.target?.scanId === null ? row.target.image : '');
  const [invalid, setInvalid] = useState(false);
  const selected = candidates.find((candidate) => candidate.scanId === source?.scanId);
  const manualChanged = manual && text.trim() !== (row.target?.image ?? '');
  const selection = manual
    ? 'manual'
    : source
      ? `scan:${source.scanId}`
      : row.target?.scanId
        ? 'missing'
        : '';
  const options = [
    { value: '', label: 'Новый образ не назначен' },
    ...candidates.map((candidate) => ({
      value: `scan:${candidate.scanId}`,
      label: [candidate.image.split('@')[1], formatDate(candidate.date), `проверка ${candidate.scanId}`]
        .filter(Boolean)
        .join(' · '),
    })),
    ...(row.target?.scanId && !source
      ? [{ value: 'missing', label: `Выбранная проверка не видна: ${row.target.scanId}`, disabled: true }]
      : []),
    { value: 'manual', label: 'Ввести точный образ вручную' },
  ];

  function select(value: string) {
    if (value === selection) {
      return;
    }

    setManual(value === 'manual');
    setText(value === 'manual' ? (row.target?.image ?? '') : '');
    setInvalid(false);

    if (value === 'manual') {
      return;
    }

    const match = candidates.find((candidate) => value === `scan:${candidate.scanId}`);
    onTarget(match ? { image: match.image, scanId: match.scanId } : null);
  }

  function assign() {
    const target = manualBulletinTarget(row.original, text);
    setInvalid(!target);

    if (!target) {
      input.current?.focus();

      return;
    }

    setText(target.image);
    onTarget(target);
  }

  return (
    <li className="scan-bulletin__row">
      <div>
        <h4>Исходный образ {index + 1}</h4>
        <p>
          <code>{row.original.image}</code>{' '}
          <span className="scan-bulletin__hint">({row.original.platform})</span>
        </p>
      </div>
      <div className="scan-bulletin__fields">
        <label htmlFor={`${id}-select`}>Новый образ, строка {index + 1}</label>
        <ScanSelect
          id={`${id}-select`}
          value={selection}
          options={options}
          onValueChange={select}
          selectedLabel={
            !manual && selected
              ? [selected.image.split('@sha256:')[1].slice(0, 10) + '…', formatDate(selected.date)]
                  .filter(Boolean)
                  .join(' · ')
              : (options.find((option) => option.value === selection)?.label ?? 'Новый образ не назначен')
          }
        />
        {candidates.length === 0 ? (
          <p className="scan-bulletin__hint">В загруженной истории нет подходящих завершённых проверок.</p>
        ) : null}
        {manual ? (
          <>
            <label htmlFor={`${id}-image`}>Точная ссылка на новый образ, строка {index + 1}</label>
            <input
              id={`${id}-image`}
              ref={input}
              type="text"
              value={text}
              maxLength={513}
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              aria-invalid={invalid || undefined}
              aria-describedby={`${id}-image-hint`}
              onChange={(event) => {
                const value = event.currentTarget.value;
                setText(value);

                if (invalid) {
                  setInvalid(!manualBulletinTarget(row.original, value));
                }

                onEdit();
              }}
            />
            <p
              id={`${id}-image-hint`}
              className={invalid ? 'scan-bulletin__error' : 'scan-bulletin__hint'}
              role={invalid ? 'alert' : undefined}
            >
              {invalid ? (
                text.trim() === row.original.image ? (
                  'Выберите другую сборку: digest совпадает с исходным.'
                ) : (
                  <>
                    Укажите полную ссылку: <code>{row.original.image.split('@')[0]}@sha256:…</code> (64 знака
                    после двоеточия).
                  </>
                )
              ) : (
                `Укажите другую сборку для ${row.original.platform}.`
              )}
            </p>
            <div className="scan-bulletin__actions">
              <Button type="button" variant="secondary" onClick={assign}>
                Назначить образ
              </Button>
              {manualChanged && row.target ? (
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => {
                    setText(row.target?.image ?? '');
                    setInvalid(false);
                    input.current?.focus();
                  }}
                >
                  Вернуть назначение
                </Button>
              ) : null}
            </div>
          </>
        ) : null}
        {row.target ? (
          <details className="scan-bulletin__target">
            <summary>
              {manualChanged
                ? 'Действует прежнее назначение'
                : manual
                  ? `Назначен: ${row.target.image.split('@sha256:')[1].slice(0, 10)}…`
                  : 'Адрес и номер проверки'}
            </summary>
            <p>
              Назначен: <code>{row.target.image}</code>
              {source ? (
                <>
                  {' '}
                  · проверка <code>{source.scanId}</code>
                </>
              ) : null}
            </p>
          </details>
        ) : null}
      </div>
      {checked ? (
        <BulletinResult checked={checked} query={query} index={index} demo={demo} />
      ) : pending && source ? (
        <p>Читаем сохранённый SBOM…</p>
      ) : (
        <p>
          <strong>Повторно не проверено</strong>.{' '}
          {!row.target
            ? 'Назначьте новый образ.'
            : !source
              ? 'Точный отчёт не виден в загруженной истории.'
              : null}
        </p>
      )}
    </li>
  );
}
