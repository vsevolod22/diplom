<script setup lang="ts">
import mermaid from '../../../../../node_modules/.pnpm/node_modules/mermaid/dist/mermaid.esm.mjs';
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';

const props = defineProps<{
  encodedCode: string;
}>();

const container = ref<HTMLElement | null>(null);
const renderedSvg = ref('');
const viewerSvg = ref('');
const errorMessage = ref('');
const layoutMode = ref<'fit' | 'scroll'>('fit');
const isViewerOpen = ref(false);
const viewerRoot = ref<HTMLElement | null>(null);
const viewerViewport = ref<HTMLElement | null>(null);
const viewerZoom = ref(1);
const viewerBaseZoom = ref(1);
const naturalDimensions = ref({ width: 0, height: 0 });
const source = computed(() => decodeURIComponent(props.encodedCode));
const viewerZoomLabel = computed(() => `${Math.round(viewerZoom.value * 100)}%`);
const viewerMinZoom = computed(() => Math.min(0.5, Math.max(viewerBaseZoom.value, 0.1)));
const canZoomIn = computed(() => viewerZoom.value < 3);
const canZoomOut = computed(() => viewerZoom.value > viewerMinZoom.value);
const viewerImageWidth = computed(() => {
  if (!naturalDimensions.value.width) {
    return `${Math.round(viewerZoom.value * 100)}%`;
  }

  return `${Math.max(1, Math.round(naturalDimensions.value.width * viewerZoom.value))}px`;
});

let renderIndex = 0;
let themeObserver: MutationObserver | null = null;
let resizeObserver: ResizeObserver | null = null;
let viewerResizeObserver: ResizeObserver | null = null;
let pointerStart: { x: number; y: number } | null = null;
let diagramWasDragged = false;
let previouslyFocusedElement: HTMLElement | null = null;

const getMermaidTheme = () => (document.documentElement.classList.contains('dark') ? 'dark' : 'default');

const getCssVariable = (name: string, fallback: string) => {
  if (typeof window === 'undefined') {
    return fallback;
  }

  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
};

const getMermaidThemeCss = () => `
  .nodeLabel,
  .edgeLabel,
  .nodeLabel *,
  .edgeLabel * {
    white-space: normal !important;
    overflow-wrap: anywhere;
    word-break: break-word;
  }

  .nodeLabel p,
  .edgeLabel p {
    margin: 0;
  }

  .label foreignObject,
  .nodeLabel foreignObject,
  .edgeLabel foreignObject {
    overflow: visible;
  }

  .label foreignObject > div,
  .nodeLabel foreignObject > div,
  .edgeLabel foreignObject > div {
    display: block;
    max-width: 100%;
    padding: 2px 8px;
    box-sizing: border-box;
    line-height: 1.35;
    text-align: center;
  }
`;

const getMermaidConfig = () => {
  const isDark = typeof window !== 'undefined' && document.documentElement.classList.contains('dark');
  const backgroundSoft = getCssVariable('--vp-c-bg-soft', isDark ? '#1f1f23' : '#f6f6f7');
  const backgroundElevated = getCssVariable('--vp-c-bg-elv', isDark ? '#202127' : '#ffffff');
  const divider = getCssVariable('--vp-c-divider', isDark ? '#3c4257' : '#d9dde3');
  const textPrimary = getCssVariable('--vp-c-text-1', isDark ? '#e5e7eb' : '#213547');
  const textSecondary = getCssVariable('--vp-c-text-2', isDark ? '#a8b1c0' : '#5c6677');
  const fontFamily = getCssVariable('--vp-font-family-base', 'Inter, system-ui, sans-serif');

  return {
    startOnLoad: false,
    securityLevel: 'strict' as const,
    theme: getMermaidTheme(),
    themeCSS: getMermaidThemeCss(),
    fontFamily,
    wrap: true,
    markdownAutoWrap: true,
    flowchart: {
      useMaxWidth: true,
      htmlLabels: true,
      nodeSpacing: 42,
      rankSpacing: 48,
      padding: 20,
      wrappingWidth: 220,
      curve: 'linear' as const,
    },
    sequence: {
      useMaxWidth: true,
      diagramMarginX: 28,
      diagramMarginY: 18,
      actorMargin: 52,
      width: 168,
      boxMargin: 24,
      boxTextMargin: 12,
      noteMargin: 18,
      messageMargin: 36,
      messageAlign: 'left' as const,
      wrap: true,
      wrapPadding: 12,
    },
    themeVariables: {
      fontFamily,
      fontSize: '15px',
      primaryColor: backgroundSoft,
      primaryBorderColor: divider,
      primaryTextColor: textPrimary,
      secondaryColor: backgroundSoft,
      secondaryBorderColor: divider,
      secondaryTextColor: textPrimary,
      tertiaryColor: backgroundElevated,
      tertiaryBorderColor: divider,
      tertiaryTextColor: textPrimary,
      mainBkg: backgroundElevated,
      lineColor: textSecondary,
      clusterBkg: backgroundElevated,
      clusterBorder: divider,
      edgeLabelBackground: backgroundSoft,
      actorBkg: backgroundSoft,
      actorBorder: divider,
      actorTextColor: textPrimary,
      labelBoxBkg: backgroundSoft,
      labelBoxBorderColor: divider,
      labelTextColor: textPrimary,
      noteBkgColor: backgroundSoft,
      noteBorderColor: divider,
      noteTextColor: textPrimary,
      signalColor: textSecondary,
      signalTextColor: textPrimary,
    },
  };
};

const getSvgMetrics = (svg: SVGSVGElement) => {
  const viewBox = svg.viewBox.baseVal;
  const widthFromViewBox = Number.isFinite(viewBox?.width) ? viewBox.width : 0;
  const heightFromViewBox = Number.isFinite(viewBox?.height) ? viewBox.height : 0;
  const widthFromAttribute = Number.parseFloat(svg.getAttribute('width') ?? '0');
  const heightFromAttribute = Number.parseFloat(svg.getAttribute('height') ?? '0');

  return {
    width: widthFromViewBox || widthFromAttribute,
    height: heightFromViewBox || heightFromAttribute,
  };
};

const roundZoom = (value: number) => Number(value.toFixed(2));

const clampViewerZoom = (value: number) => Math.min(3, Math.max(viewerMinZoom.value, roundZoom(value)));

const getViewerFitZoom = () => {
  const viewportWidth = viewerViewport.value?.clientWidth ?? 0;
  const viewportHeight = viewerViewport.value?.clientHeight ?? 0;
  const { width: naturalWidth, height: naturalHeight } = naturalDimensions.value;

  if (!viewportWidth || !viewportHeight || !naturalWidth || !naturalHeight) {
    return 1;
  }

  return Math.min(1, roundZoom(Math.min(viewportWidth / naturalWidth, viewportHeight / naturalHeight)));
};

const syncViewerLayout = ({ preserveZoom = false }: { preserveZoom?: boolean } = {}) => {
  const fitZoom = getViewerFitZoom();

  viewerBaseZoom.value = fitZoom;
  viewerZoom.value = preserveZoom ? clampViewerZoom(viewerZoom.value) : fitZoom;
};

const observeViewerViewport = () => {
  viewerResizeObserver?.disconnect();

  if (!viewerViewport.value) {
    return;
  }

  viewerResizeObserver = new ResizeObserver(() => {
    syncViewerLayout({ preserveZoom: true });
  });

  viewerResizeObserver.observe(viewerViewport.value);
};

const setViewerZoom = (value: number) => {
  viewerZoom.value = clampViewerZoom(value);
};

const zoomInViewer = () => {
  setViewerZoom(viewerZoom.value + 0.25);
};

const zoomOutViewer = () => {
  setViewerZoom(viewerZoom.value - 0.25);
};

const resetViewerZoom = () => {
  viewerZoom.value = viewerBaseZoom.value;
};

const closeViewer = () => {
  isViewerOpen.value = false;
};

const openViewer = async () => {
  if (!renderedSvg.value || !viewerSvg.value) {
    return;
  }

  previouslyFocusedElement = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  isViewerOpen.value = true;
  await nextTick();
  syncViewerLayout();
  viewerRoot.value?.focus();
};

const handleViewerKeydown = (event: KeyboardEvent) => {
  if (!isViewerOpen.value) {
    return;
  }

  if (event.key === 'Escape') {
    event.preventDefault();
    closeViewer();
  }
};

const handleDiagramPointerDown = (event: PointerEvent) => {
  pointerStart = {
    x: event.clientX,
    y: event.clientY,
  };
  diagramWasDragged = false;
};

const handleDiagramPointerMove = (event: PointerEvent) => {
  if (!pointerStart) {
    return;
  }

  if (Math.hypot(event.clientX - pointerStart.x, event.clientY - pointerStart.y) > 8) {
    diagramWasDragged = true;
  }
};

const clearDiagramPointerState = () => {
  pointerStart = null;
};

const handleDiagramClick = () => {
  if (diagramWasDragged) {
    diagramWasDragged = false;
    clearDiagramPointerState();
    return;
  }

  clearDiagramPointerState();
  void openViewer();
};

const resetSvgLayout = (svg: SVGSVGElement) => {
  svg.style.removeProperty('width');
  svg.style.removeProperty('max-width');
  svg.style.removeProperty('min-width');
  svg.style.removeProperty('height');
  svg.style.removeProperty('margin');
};

const applyDiagramLayout = () => {
  if (!container.value) {
    return;
  }

  const diagram = container.value.querySelector<HTMLElement>('.vp-mermaid__diagram');
  const svg = diagram?.querySelector<SVGSVGElement>('svg');

  if (!diagram || !svg) {
    layoutMode.value = 'fit';
    naturalDimensions.value = { width: 0, height: 0 };
    container.value.style.removeProperty('--vp-mermaid-natural-width');
    return;
  }

  const { width: naturalWidth, height: naturalHeight } = getSvgMetrics(svg);
  const viewportWidth = diagram.clientWidth;
  naturalDimensions.value = {
    width: naturalWidth,
    height: naturalHeight,
  };

  if (!naturalWidth || !viewportWidth) {
    resetSvgLayout(svg);
    layoutMode.value = 'fit';
    naturalDimensions.value = { width: 0, height: 0 };
    container.value.style.removeProperty('--vp-mermaid-natural-width');
    return;
  }

  const fitScale = viewportWidth / naturalWidth;
  const aspectRatio = naturalHeight ? naturalWidth / naturalHeight : 0;
  const needsScrollableLayout = naturalWidth > viewportWidth * 1.08 && (fitScale < 0.76 || naturalWidth >= 1100 || aspectRatio >= 1.9);

  container.value.style.setProperty('--vp-mermaid-natural-width', `${Math.round(naturalWidth)}px`);

  if (!needsScrollableLayout) {
    resetSvgLayout(svg);
    layoutMode.value = 'fit';
    return;
  }

  svg.style.width = `${Math.round(naturalWidth)}px`;
  svg.style.maxWidth = 'none';
  svg.style.minWidth = `${Math.round(naturalWidth)}px`;
  svg.style.height = 'auto';
  svg.style.margin = '0';
  layoutMode.value = 'scroll';
};

const renderDiagram = async () => {
  if (typeof window === 'undefined' || !container.value) {
    return;
  }

  try {
    mermaid.initialize(getMermaidConfig());

    const renderId = renderIndex++;
    const { svg } = await mermaid.render(`autobrief-docs-mermaid-inline-${renderId}`, source.value);
    const { svg: viewerMarkup } = await mermaid.render(`autobrief-docs-mermaid-viewer-${renderId}`, source.value);

    renderedSvg.value = svg;
    viewerSvg.value = viewerMarkup;
    errorMessage.value = '';
    await nextTick();
    applyDiagramLayout();
    if (isViewerOpen.value) {
      syncViewerLayout({ preserveZoom: true });
    }
  } catch (error) {
    renderedSvg.value = '';
    viewerSvg.value = '';
    errorMessage.value = error instanceof Error ? error.message : 'Mermaid diagram render failed.';
    layoutMode.value = 'fit';
    naturalDimensions.value = { width: 0, height: 0 };
    closeViewer();
  }
};

onMounted(async () => {
  await nextTick();
  await renderDiagram();

  themeObserver = new MutationObserver(() => {
    void renderDiagram();
  });

  themeObserver.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['class'],
  });

  resizeObserver = new ResizeObserver(() => {
    applyDiagramLayout();
  });

  if (container.value) {
    resizeObserver.observe(container.value);
  }
});

watch(source, () => {
  void renderDiagram();
});

watch(isViewerOpen, async (isOpen) => {
  if (typeof window === 'undefined') {
    return;
  }

  document.body.classList.toggle('vp-mermaid-viewer-open', isOpen);

  if (isOpen) {
    window.addEventListener('keydown', handleViewerKeydown);
    await nextTick();
    observeViewerViewport();
    syncViewerLayout();
    viewerRoot.value?.focus();
    return;
  }

  window.removeEventListener('keydown', handleViewerKeydown);
  viewerResizeObserver?.disconnect();
  viewerResizeObserver = null;
  try {
    previouslyFocusedElement?.focus();
  } catch {
  }
  previouslyFocusedElement = null;
});

onBeforeUnmount(() => {
  themeObserver?.disconnect();
  resizeObserver?.disconnect();
  viewerResizeObserver?.disconnect();
  if (typeof window !== 'undefined') {
    window.removeEventListener('keydown', handleViewerKeydown);
    document.body.classList.remove('vp-mermaid-viewer-open');
  }
});
</script>

<template>
  <div ref="container" class="vp-mermaid" :class="`vp-mermaid--${layoutMode}`">
    <div v-if="renderedSvg" class="vp-mermaid__actions">
      <button type="button" class="vp-mermaid__open-button" @click="openViewer">Открыть схему</button>
    </div>
    <div
      v-if="renderedSvg"
      class="vp-mermaid__diagram"
      role="button"
      tabindex="0"
      aria-label="Открыть Mermaid-диаграмму в viewer"
      v-html="renderedSvg"
      @click="handleDiagramClick"
      @keydown.enter.prevent="openViewer"
      @keydown.space.prevent="openViewer"
      @pointerdown="handleDiagramPointerDown"
      @pointermove="handleDiagramPointerMove"
      @pointerup="clearDiagramPointerState"
      @pointercancel="clearDiagramPointerState"
      @pointerleave="clearDiagramPointerState"
    />
    <pre v-else class="vp-mermaid__fallback"><code>{{ source }}</code></pre>
    <p v-if="layoutMode === 'scroll'" class="vp-mermaid__hint">Широкая схема: прокрутите блок по горизонтали, чтобы посмотреть весь поток без уменьшения шрифта.</p>
    <p v-if="renderedSvg" class="vp-mermaid__hint">Кликните по схеме, чтобы открыть отдельный viewer с увеличением, сбросом масштаба и закрытием по <code>Esc</code>.</p>
    <p v-if="errorMessage" class="vp-mermaid__error">{{ errorMessage }}</p>

    <Teleport to="body">
      <div v-if="isViewerOpen" class="vp-mermaid-viewer" @click.self="closeViewer">
        <div
          ref="viewerRoot"
          class="vp-mermaid-viewer__dialog"
          role="dialog"
          aria-modal="true"
          aria-label="Просмотр Mermaid-диаграммы"
          tabindex="-1"
          @click.stop
        >
          <div class="vp-mermaid-viewer__toolbar">
            <div class="vp-mermaid-viewer__meta">
              <strong class="vp-mermaid-viewer__title">Mermaid viewer</strong>
              <span class="vp-mermaid-viewer__subtitle">Масштаб {{ viewerZoomLabel }} · Закрытие по backdrop или <code>Esc</code></span>
            </div>

            <div class="vp-mermaid-viewer__controls">
              <button type="button" class="vp-mermaid-viewer__button" :disabled="!canZoomOut" aria-label="Уменьшить диаграмму" @click="zoomOutViewer">−</button>
              <button type="button" class="vp-mermaid-viewer__button" :disabled="!canZoomIn" aria-label="Увеличить диаграмму" @click="zoomInViewer">+</button>
              <button type="button" class="vp-mermaid-viewer__button" @click="resetViewerZoom">Сбросить</button>
              <button type="button" class="vp-mermaid-viewer__button vp-mermaid-viewer__button--primary" @click="closeViewer">Закрыть</button>
            </div>
          </div>

          <div ref="viewerViewport" class="vp-mermaid-viewer__viewport">
            <div class="vp-mermaid-viewer__canvas">
              <div
                class="vp-mermaid-viewer__diagram"
                :style="{ '--vp-mermaid-viewer-svg-width': viewerImageWidth }"
                v-html="viewerSvg"
              />
            </div>
          </div>
        </div>
      </div>
    </Teleport>
  </div>
</template>
