const COMMENTS_SCROLL_CONTAINER_SELECTOR = '[data-comments-scroll-container="true"]';
const DRAWER_CONTENT_SELECTOR = '[data-slot="drawer-content"]';
const MENTION_SCROLL_LOCK_COUNT_DATASET_KEY = 'mentionScrollLockCount';
const MENTION_SCROLL_LOCK_OVERFLOW_Y_DATASET_KEY = 'mentionScrollLockOverflowY';
const MENTION_POPOVER_SIDE_OFFSET = 8;
const MENTION_SUGGESTION_ITEM_HEIGHT = 56;
const MENTION_SUGGESTIONS_VERTICAL_PADDING = 10;
const MENTION_SUGGESTIONS_MAX_HEIGHT = 224;

export const areMentionIdsEqual = (left: string[], right: string[]) =>
  left.length === right.length && left.every((value, index) => value === right[index]);

export const resolveMentionPopoverSide = ({
  anchorElement,
  boundaryElement,
  suggestionsCount,
}: {
  anchorElement: HTMLElement;
  boundaryElement: HTMLElement | null;
  suggestionsCount: number;
}): 'top' | 'bottom' => {
  if (!boundaryElement) {
    return 'top';
  }

  const anchorRect = anchorElement.getBoundingClientRect();
  const boundaryRect = boundaryElement.getBoundingClientRect();
  const estimatedPopoverHeight = Math.min(
    MENTION_SUGGESTIONS_MAX_HEIGHT,
    suggestionsCount * MENTION_SUGGESTION_ITEM_HEIGHT + MENTION_SUGGESTIONS_VERTICAL_PADDING,
  );
  const requiredSpace = estimatedPopoverHeight + MENTION_POPOVER_SIDE_OFFSET;
  const availableAbove = Math.max(anchorRect.top - boundaryRect.top, 0);
  const availableBelow = Math.max(boundaryRect.bottom - anchorRect.bottom, 0);

  if (availableAbove >= requiredSpace) {
    return 'top';
  }

  if (availableBelow >= requiredSpace) {
    return 'bottom';
  }

  return availableBelow > availableAbove ? 'bottom' : 'top';
};

export const resolveMentionPopoverContainers = (anchorNode: HTMLElement) => {
  const portalContainer = anchorNode.closest<HTMLElement>(DRAWER_CONTENT_SELECTOR);
  const collisionBoundary =
    anchorNode.closest<HTMLElement>(COMMENTS_SCROLL_CONTAINER_SELECTOR) ?? portalContainer;

  return { portalContainer, collisionBoundary };
};

export const resolveMentionScrollLockTarget = (anchorNode: HTMLElement): HTMLElement | null => {
  const drawerContent = anchorNode.closest<HTMLElement>(DRAWER_CONTENT_SELECTOR);

  return (
    anchorNode.closest<HTMLElement>(COMMENTS_SCROLL_CONTAINER_SELECTOR) ??
    drawerContent?.querySelector<HTMLElement>(COMMENTS_SCROLL_CONTAINER_SELECTOR) ??
    drawerContent ??
    null
  );
};

export const lockMentionScrollBoundary = (scrollLockTarget: HTMLElement): (() => void) => {
  const currentLockCount = Number(scrollLockTarget.dataset[MENTION_SCROLL_LOCK_COUNT_DATASET_KEY] ?? '0');
  if (currentLockCount === 0) {
    scrollLockTarget.dataset[MENTION_SCROLL_LOCK_OVERFLOW_Y_DATASET_KEY] = scrollLockTarget.style.overflowY;
    scrollLockTarget.style.overflowY = 'hidden';
  }

  scrollLockTarget.dataset[MENTION_SCROLL_LOCK_COUNT_DATASET_KEY] = String(currentLockCount + 1);

  return () => {
    const nextLockCount = Math.max(
      Number(scrollLockTarget.dataset[MENTION_SCROLL_LOCK_COUNT_DATASET_KEY] ?? '1') - 1,
      0,
    );

    if (nextLockCount === 0) {
      scrollLockTarget.style.overflowY = scrollLockTarget.dataset[MENTION_SCROLL_LOCK_OVERFLOW_Y_DATASET_KEY] ?? '';
      delete scrollLockTarget.dataset[MENTION_SCROLL_LOCK_COUNT_DATASET_KEY];
      delete scrollLockTarget.dataset[MENTION_SCROLL_LOCK_OVERFLOW_Y_DATASET_KEY];
      return;
    }

    scrollLockTarget.dataset[MENTION_SCROLL_LOCK_COUNT_DATASET_KEY] = String(nextLockCount);
  };
};
