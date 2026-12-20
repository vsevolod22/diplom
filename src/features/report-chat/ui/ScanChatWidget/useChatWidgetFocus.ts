import { useEffect, useLayoutEffect, useRef } from 'react';

const EDITOR_SELECTOR =
  '[role="textbox"][aria-label="Вопрос чату"][contenteditable="true"]:not([aria-disabled="true"])';

export function useChatWidgetFocus(open: boolean, onEscape: () => void) {
  const trigger = useRef<HTMLButtonElement>(null);
  const windowRef = useRef<HTMLDivElement>(null);
  const restoreFocus = useRef(false);
  const openerRef = useRef<HTMLElement | null>(null);

  useLayoutEffect(() => {
    if (open) {
      const widget = windowRef.current;

      if (!widget) {
        return;
      }

      let waiting = true;
      const stopWaiting = () => {
        waiting = false;
        observer.disconnect();
        document.removeEventListener('focusin', onFocus, true);
        document.removeEventListener('pointerdown', stopWaiting, true);
      };
      const onFocus = (event: FocusEvent) => {
        if (event.target !== widget) {
          stopWaiting();
        }
      };
      const focusEditor = () => {
        if (!waiting) {
          return;
        }

        if (!widget.isConnected || widget.hidden || document.activeElement !== widget) {
          stopWaiting();

          return;
        }

        const editor = widget.querySelector<HTMLElement>(EDITOR_SELECTOR);

        if (!editor || editor.closest('[hidden], [aria-hidden="true"]')) {
          return;
        }

        stopWaiting();
        editor.focus({ preventScroll: true });
      };
      widget.focus({ preventScroll: true });
      document.addEventListener('focusin', onFocus, true);
      document.addEventListener('pointerdown', stopWaiting, true);
      // The panel/editor may mount after this layout effect. Wait only while the
      // dialog still owns focus; never steal it back after manual navigation.
      const observer = new MutationObserver(focusEditor);
      observer.observe(widget, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: [
          'contenteditable',
          'aria-disabled',
          'aria-label',
          'role',
          'hidden',
          'aria-hidden',
          'disabled',
        ],
      });
      focusEditor();

      return stopWaiting;
    }

    const opener = openerRef.current;
    openerRef.current = null;

    if (!restoreFocus.current) {
      return;
    }

    restoreFocus.current = false;

    if (opener?.isConnected && !opener.closest('[hidden], [inert], [aria-hidden="true"]')) {
      opener.focus();

      if (document.activeElement === opener) {
        return;
      }
    }

    trigger.current?.focus({ preventScroll: true });
  }, [open]);

  useEffect(() => {
    if (!open) {
      return;
    }

    const closeOutside = (event: MouseEvent) => {
      const target = event.target;
      // Selecting a draft removes its button before this document listener
      // runs. The original path still identifies the click as inside the chat.
      const widget = windowRef.current;

      if (
        !(target instanceof Element) ||
        !widget ||
        event.composedPath().includes(widget) ||
        trigger.current?.contains(target) ||
        openerRef.current?.contains(target) ||
        target.closest('.scan-info-overlay, [role="dialog"], .bn-popover-content, .bn-menu-dropdown') ||
        document.querySelector('[aria-modal="true"]')
      ) {
        return;
      }

      // Report export/download controls are actions, not a dismissal: keep the
      // retained chat and its draft editable in place. All other outside
      // clicks preserve the existing dismissal behavior.
      if (target.closest('.github-source-report__actions, [data-report-export], [download]')) {
        return;
      }

      // Let the background action complete and keep its focus.
      restoreFocus.current = false;
      onEscape();
    };
    const editorEscapes = new WeakSet<KeyboardEvent>();
    // IMEs can report 229 even when isComposing is already false.
    const bareEscape = (event: KeyboardEvent) =>
      event.key === 'Escape' &&
      !event.isComposing &&
      event.keyCode !== 229 &&
      !event.altKey &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.shiftKey;
    const escape = (event: KeyboardEvent) => {
      const widget = windowRef.current;

      if (
        !bareEscape(event) ||
        event.defaultPrevented ||
        editorEscapes.has(event) ||
        !(event.target instanceof Node) ||
        !widget?.contains(event.target) ||
        !widget.contains(document.activeElement)
      ) {
        return;
      }

      event.preventDefault();
      event.stopPropagation();
      restoreFocus.current = true;
      onEscape();
    };
    const captureEditorEscape = (event: KeyboardEvent) => {
      const widget = windowRef.current;

      if (
        !bareEscape(event) ||
        event.defaultPrevented ||
        !(event.target instanceof Node) ||
        !widget?.contains(event.target)
      ) {
        return;
      }

      // Remember menu ownership even if its handler removes the menu before bubbling.
      const menus = widget.querySelectorAll<HTMLElement>(
        '.bn-suggestion-menu, .bn-grid-suggestion-menu, .bn-formatting-toolbar, .bn-menu-dropdown, .bn-popover-content, [role="menu"], [role="listbox"]',
      );
      const controlledIds =
        widget.querySelector('[role="textbox"]')?.getAttribute('aria-controls')?.split(/\s+/) ?? [];
      const controlledMenus = controlledIds.flatMap((id) => {
        const menu = document.getElementById(id);

        return menu ? [menu] : [];
      });

      if (
        [...menus, ...controlledMenus].some(
          (menu) =>
            !menu.closest('[hidden], [aria-hidden="true"]') &&
            getComputedStyle(menu).display !== 'none' &&
            getComputedStyle(menu).visibility !== 'hidden',
        )
      ) {
        editorEscapes.add(event);

        return;
      }

      if (
        event.target instanceof HTMLElement &&
        document.activeElement === event.target &&
        event.target.matches(EDITOR_SELECTOR)
      ) {
        // Own bare editor Escape before Tiptap can queue a blur against the retained DOM.
        // A later callback could otherwise blur an already reopened, correctly focused editor.
        escape(event);
      }
    };
    document.addEventListener('keydown', captureEditorEscape, true);
    document.addEventListener('keydown', escape);
    document.addEventListener('click', closeOutside);

    return () => {
      document.removeEventListener('keydown', captureEditorEscape, true);
      document.removeEventListener('keydown', escape);
      document.removeEventListener('click', closeOutside);
    };
  }, [open, onEscape]);

  const prepareOpen = (opener?: HTMLElement) => {
    openerRef.current = opener ?? null;
    restoreFocus.current = false;
  };
  const prepareClose = (restore: boolean) => {
    restoreFocus.current = restore;
  };

  return { trigger, windowRef, prepareOpen, prepareClose };
}
