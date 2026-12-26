import { Minus, Plus, RotateCcw } from 'lucide-react';
import type { useGraphView } from '../useGraphView';

const FOCUS_OPTIONS = [
  { value: 'overview', label: 'Обзор' },
  { value: 'neighbors', label: 'Соседние узлы' },
  { value: 'path', label: 'Путь от образа' },
] as const;

export function GraphControls({ view }: { view: ReturnType<typeof useGraphView> }) {
  const { focus, changeFocus, textView, zoom, reset } = view;

  return (
    <>
      <div className="dependency-graph__controls" role="group" aria-label="Фокус графа">
        {FOCUS_OPTIONS.map(({ value, label }) => (
          <button key={value} type="button" aria-pressed={focus === value} onClick={() => changeFocus(value)}>
            {label}
          </button>
        ))}
      </div>
      <div className="dependency-graph__controls" role="group" aria-label="Представление графа">
        {!textView ? (
          <>
            <button
              type="button"
              aria-label="Уменьшить масштаб"
              disabled={!view.canZoomOut}
              onClick={view.zoomOut}
            >
              <Minus size={16} aria-hidden="true" />
            </button>
            <output aria-label="Масштаб графа">{zoom}%</output>
            <button
              type="button"
              aria-label="Увеличить масштаб"
              disabled={!view.canZoomIn}
              onClick={view.zoomIn}
            >
              <Plus size={16} aria-hidden="true" />
            </button>
          </>
        ) : null}
        <button type="button" aria-pressed={textView} onClick={view.toggleTextView}>
          Текстовый вид
        </button>
        <button type="button" onClick={reset}>
          <RotateCcw size={16} aria-hidden="true" /> Сбросить вид
        </button>
      </div>
    </>
  );
}
