export type QuoteTextRange = {
  start: number;
  end: number;
};

type NormalizedTextWithMap = {
  normalized: string;
  map: number[];
};

type HighlightedTextNode = {
  node: Text;
  start: number;
  end: number;
};

const WHITESPACE_PATTERN = /\s/;

export const normalizeTextWithWhitespaceMap = (value: string): NormalizedTextWithMap => {
  let normalized = '';
  const map: number[] = [];
  let inWhitespace = false;

  for (let index = 0; index < value.length; index += 1) {
    const char = value[index];
    if (WHITESPACE_PATTERN.test(char)) {
      if (inWhitespace) {
        continue;
      }
      normalized += ' ';
      map.push(index);
      inWhitespace = true;
      continue;
    }

    normalized += char;
    map.push(index);
    inWhitespace = false;
  }

  return { normalized, map };
};

export const findQuoteTextRange = (fullText: string, targetText: string): QuoteTextRange | null => {
  const directIndex = fullText.indexOf(targetText);
  if (directIndex !== -1) {
    return { start: directIndex, end: directIndex + targetText.length };
  }

  const normalizedTarget = targetText.replace(/\s+/g, ' ').trim();
  if (!normalizedTarget) {
    return null;
  }

  const { normalized, map } = normalizeTextWithWhitespaceMap(fullText);
  const normalizedIndex = normalized.indexOf(normalizedTarget);
  if (normalizedIndex === -1) {
    return null;
  }

  const start = map[normalizedIndex];
  const endIndex = normalizedIndex + normalizedTarget.length - 1;
  const end = map[endIndex] + 1;

  return { start, end };
};

const collectHighlightedTextNodes = (root: Element): { fullText: string; textNodes: HighlightedTextNode[] } => {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const textNodes: HighlightedTextNode[] = [];
  let fullText = '';
  let current = walker.nextNode();

  while (current) {
    const text = current.textContent ?? '';
    if (text.length > 0) {
      const start = fullText.length;
      fullText += text;
      textNodes.push({ node: current as Text, start, end: fullText.length });
    }
    current = walker.nextNode();
  }

  return { fullText, textNodes };
};

export const clearQuoteHighlights = (container: Element): void => {
  container.querySelectorAll('[data-quote-highlight]').forEach((element) => {
    const parent = element.parentNode;
    if (!parent) {
      return;
    }
    const textNode = document.createTextNode(element.textContent ?? '');
    parent.replaceChild(textNode, element);
    parent.normalize();
  });

  container.querySelectorAll('[data-quote-highlight-block]').forEach((element) => {
    element.removeAttribute('data-quote-highlight-block');
  });
};

export const applyQuoteTextHighlight = (root: Element, targetText: string): boolean => {
  const { fullText, textNodes } = collectHighlightedTextNodes(root);
  if (!fullText) {
    return false;
  }

  const match = findQuoteTextRange(fullText, targetText);
  if (!match) {
    return false;
  }

  let applied = false;
  textNodes.forEach(({ node, start, end }) => {
    if (end <= match.start || start >= match.end) {
      return;
    }

    const rangeStart = Math.max(match.start, start) - start;
    const rangeEnd = Math.min(match.end, end) - start;
    if (rangeEnd <= rangeStart) {
      return;
    }

    const text = node.textContent ?? '';
    const fragment = document.createDocumentFragment();
    if (rangeStart > 0) {
      fragment.appendChild(document.createTextNode(text.slice(0, rangeStart)));
    }

    const highlightSpan = document.createElement('span');
    highlightSpan.setAttribute('data-quote-highlight', 'true');
    highlightSpan.textContent = text.slice(rangeStart, rangeEnd);
    fragment.appendChild(highlightSpan);

    if (rangeEnd < text.length) {
      fragment.appendChild(document.createTextNode(text.slice(rangeEnd)));
    }

    node.parentNode?.replaceChild(fragment, node);
    applied = true;
  });

  return applied;
};
