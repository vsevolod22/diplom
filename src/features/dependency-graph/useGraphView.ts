import { useRef, useState } from 'react';
import { IMAGE_NODE } from '@/features/scans/report/model/scanDependencyPathGraph';
import type { GraphFocus } from './dependencyGraphModel';

const ZOOM_DEFAULT = 100;
const ZOOM_STEP = 25;
const ZOOM_MIN = 50;
const ZOOM_MAX = 175;

export function useGraphView() {
  const [selected, setSelected] = useState(IMAGE_NODE);
  const [focus, setFocus] = useState<GraphFocus>('overview');
  const [search, setSearch] = useState('');
  const [zoom, setZoom] = useState(ZOOM_DEFAULT);
  const [textView, setTextView] = useState(false);
  const viewport = useRef<HTMLDivElement>(null);

  function resetViewport() {
    if (!viewport.current) {
      return;
    }

    viewport.current.scrollTop = 0;
    viewport.current.scrollLeft = 0;
  }

  function selectNode(id: number) {
    setSelected(id);

    if (focus === 'overview') {
      setFocus('neighbors');
    }

    resetViewport();
  }

  function changeFocus(next: GraphFocus) {
    setFocus(next);
    resetViewport();
  }

  function reset() {
    setSelected(IMAGE_NODE);
    setSearch('');
    setZoom(ZOOM_DEFAULT);
    changeFocus('overview');
  }

  return {
    selected,
    focus,
    search,
    setSearch,
    zoom,
    textView,
    viewport,
    selectNode,
    changeFocus,
    reset,
    toggleTextView: () => setTextView(!textView),
    canZoomOut: zoom !== ZOOM_MIN,
    canZoomIn: zoom !== ZOOM_MAX,
    zoomOut: () => setZoom((value) => Math.max(ZOOM_MIN, value - ZOOM_STEP)),
    zoomIn: () => setZoom((value) => Math.min(ZOOM_MAX, value + ZOOM_STEP)),
  };
}
