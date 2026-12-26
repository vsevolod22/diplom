import type { Area } from '../../impactRequest';

type Props = {
  id: string;
  demo: boolean;
  area: Area | null;
  error: string | undefined;
  onChange: (area: Area) => void;
};

export function ImpactAreaFields({ id, demo, area, error, onChange }: Props) {
  const errorId = `${id}-error`;
  const historyLabel = demo ? 'Учебный набор' : 'Загруженная история';
  const options = [
    { value: 'release', title: 'Состав релиза', note: 'Проверить перечисленные образы и платформы' },
    {
      value: 'history',
      title: historyLabel,
      note: demo ? 'Две сборки example/compare-demo' : 'Проверить образы из сохранённых отчётов',
    },
  ] as const;

  return (
    <fieldset
      className="scan-package-impact__area"
      aria-invalid={error ? true : undefined}
      aria-describedby={`${id}-area-hint${error ? ` ${errorId}` : ''}`}
    >
      <legend>
        Область поиска <span className="scan-package-impact__required">(обязательно)</span>
      </legend>
      <p id={`${id}-area-hint`} className="sr-only">
        Выберите один из двух источников: «Состав релиза» или «{historyLabel}».
      </p>
      <div className="scan-package-impact__options">
        {options.map(({ value, title, note }) => {
          const labelId = `${id}-area-${value}`;
          const noteId = demo && value === 'history' ? `${id}-demo-images` : undefined;

          return (
            <label key={value} className="scan-package-impact__option">
              <input
                type="radio"
                name="area"
                value={value}
                required
                aria-labelledby={labelId}
                aria-describedby={noteId}
                checked={area === value}
                onChange={() => onChange(value)}
              />
              <span className="scan-package-impact__option-text">
                <strong id={labelId} className="scan-package-impact__option-title">
                  {title}
                </strong>
                <span className="scan-package-impact__option-note" id={noteId}>
                  {note}
                </span>
              </span>
            </label>
          );
        })}
      </div>
      {error ? (
        <p id={errorId} className="scan-package-impact__error" role="alert">
          {error}
        </p>
      ) : null}
    </fieldset>
  );
}
