import { useId, useState } from 'react';
import './HomeImageWorkspace.css';

const views = [
  {
    id: 'target',
    label: 'Что проверяли',
    fields: [
      { label: 'Образ', value: 'alpine:latest' },
      { label: 'Сборка', value: 'только тег' },
    ],
  },
  {
    id: 'findings',
    label: 'Что нашли',
    fields: [
      { label: 'Секреты', value: '1 совпадение' },
      { label: 'Значение', value: 'скрыто' },
    ],
  },
  {
    id: 'coverage',
    label: 'Что не вышло',
    fields: [
      { label: 'Уязвимости', value: 'сбой' },
      { label: 'Пакеты', value: 'сбой' },
    ],
  },
] as const;

type WorkspaceView = (typeof views)[number];

const frame = (
  <svg
    className="home-image-workspace__frame"
    viewBox="0 0 320 240"
    preserveAspectRatio="none"
    shapeRendering="crispEdges"
    aria-hidden="true"
    focusable="false"
  >
    <path
      className="home-image-workspace__pixel--violet"
      opacity=".28"
      d="M0 0H78V4H62V8H46V12H14V28H8V52H4V80H0ZM320 240H242V236H258V232H274V228H306V212H312V188H316V160H320Z"
    />
    <path
      className="home-image-workspace__pixel--violet"
      opacity=".62"
      d="M2 2H38V4H10V8H4V24H2ZM318 238H282V236H310V232H316V216H318ZM84 2h4v4h-4zm8 0h4v4h-4zm8 0h4v4h-4z"
    />
    <path
      className="home-image-workspace__pixel--acid"
      d="M278 4h10v3h-10zm14 0h5v3h-5zm9 0h3v3h-3zM16 233h3v3h-3zm7 0h5v3h-5zm9 0h10v3H32z"
    />
  </svg>
);

function ImageCutaway() {
  const ditherId = useId();
  const dither = `url(#${ditherId})`;

  return (
    <svg viewBox="0 0 112 84" className="home-image-workspace__cutaway" aria-hidden="true" focusable="false">
      <defs>
        <pattern id={ditherId} width="6" height="6" patternUnits="userSpaceOnUse">
          <path fill="#0d0d14" opacity=".65" d="M0 0h2v2H0zM3 3h2v2H3zM0 5h1v1H0z" />
        </pattern>
      </defs>
      <path fill="none" stroke="#675d7b" d="M14 28H5V17m93 22h9v10M5 60v11h11m87-49V11H92" />
      <path fill="#282431" d="m8 63 55-18 41 14-55 21z" />
      <path fill="#453858" d="m8 56 55-18 41 14-55 20z" />
      <path fill="#655080" d="m8 56 41 16v7L8 63z" />
      <path className="home-image-workspace__pixel--violet" d="m49 72 55-20v7L49 79z" />
      <path fill={dither} d="m49 72 55-20v7L49 79z" />
      <path fill="#8672b0" d="m8 43 55-18 41 14-55 20z" />
      <path fill="#5b4676" d="m8 43 41 16v7L8 50z" />
      <path className="home-image-workspace__pixel--violet" d="m49 59 55-20v7L49 66z" />
      <path fill={dither} d="m8 43 41 16v7L8 50z" />
      <path className="home-image-workspace__pixel--acid" d="m8 28 55-18 41 14-24 9-14-5-17 6 13 6-13 5z" />
      <path fill={dither} d="m8 28 55-18 41 14-24 9-14-5-17 6 13 6-13 5z" />
      <path fill="#829d35" d="m8 28 41 17 13-5v8l-13 5L8 36zM80 33l24-9v8l-24 9z" />
      <path fill="#434d23" d="m49 34 17-6 14 5v8l-14-5-17 6z" />
      <path fill="#eee5ff" d="m55 42 11-4 11 4-11 4z" />
      <path
        className="home-image-workspace__pixel--acid"
        shapeRendering="crispEdges"
        d="M58 4h4v4h-4zm9 1h2v2h-2zm22 31h3v3h-3zM17 32h3v3h-3zM3 45h3v3H3zm99 20h3v3h-3z"
      />
    </svg>
  );
}

export function HomeImageWorkspace() {
  const [view, setView] = useState<WorkspaceView>(views[0]);
  const outputId = useId();

  return (
    <section className="home-image-workspace" aria-label="Схема примера отчёта об образе">
      {frame}
      <div className="home-image-workspace__terminal">
        <div className="home-image-workspace__bar">
          <span className="home-image-workspace__brand">OCI / VISION</span>
          <span className="home-image-workspace__index" aria-hidden="true">
            СХЕМА / 01
          </span>
        </div>
        <p className="home-image-workspace__specimen">
          <span aria-hidden="true">›</span> <code>alpine:latest</code>
        </p>
        <div className="home-image-workspace__controls" role="group" aria-label="Разделы схемы отчёта">
          {views.map((option) => (
            <button
              key={option.id}
              type="button"
              aria-controls={outputId}
              aria-pressed={view.id === option.id}
              onClick={() => setView(option)}
            >
              {option.label}
            </button>
          ))}
        </div>
        <div className="home-image-workspace__readout">
          <div id={outputId} role="status" aria-atomic="true">
            <dl className="home-image-workspace__fields">
              {view.fields.map((field) => (
                <div key={field.label} className="home-image-workspace__field">
                  <dt>{field.label}</dt>
                  <dd>{field.value}</dd>
                </div>
              ))}
            </dl>
          </div>
          <ImageCutaway />
        </div>
        <p className="home-image-workspace__disclaimer">
          Вымышленный пример, не результат проверки
        </p>
      </div>
    </section>
  );
}
