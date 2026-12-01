import { useEffect, useId, useImperativeHandle, useLayoutEffect, useRef, useState, type ComponentProps, type Ref } from 'react';
import { createPortal } from 'react-dom';
import { MessageCircle, Minus, Sparkles } from 'lucide-react';
import { ScanChatPanel } from './ScanChatPanel';
import './scan-chat-widget.css';

export type ScanChatWidgetControl = { open(opener?: HTMLElement): void };
type Props = ComponentProps<typeof ScanChatPanel> & { controlRef?: Ref<ScanChatWidgetControl> };

export function ScanChatWidget({ controlRef, ...props }: Props) {
  const [open, setOpen] = useState(false);

  const trigger = useRef<HTMLButtonElement>(null);
  const windowRef = useRef<HTMLDivElement>(null);
  const restoreFocus = useRef(false);
  const openerRef = useRef<HTMLElement | null>(null);
  const id = useId();
  const openFrom = (opener?: HTMLElement) => {
    if (open) return;
    openerRef.current = opener ?? null;
    restoreFocus.current = false;
    setOpen(true);
  };
  useImperativeHandle(controlRef, () => ({ open: openFrom }));
  useLayoutEffect(() => {
    if (open) {
      const widget = windowRef.current;
      if (!widget) return;
      let waiting = true;
      const stopWaiting = () => {
        waiting = false;
        observer.disconnect();
        document.removeEventListener('focusin', onFocus, true);
        document.removeEventListener('pointerdown', stopWaiting, true);
      };
      const onFocus = (event: FocusEvent) => {
        if (event.target !== widget) stopWaiting();
      };
      const focusEditor = () => {
        if (!waiting) return;
        if (!widget.isConnected || widget.hidden || document.activeElement !== widget) {
          stopWaiting();
          return;
        }
        const editor = widget.querySelector<HTMLElement>(
          '[role="textbox"][aria-label="Вопрос чату"][contenteditable="true"]:not([aria-disabled="true"])',
        );
        if (!editor || editor.closest('[hidden], [aria-hidden="true"]')) return;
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
        attributeFilter: ['contenteditable', 'aria-disabled', 'aria-label', 'role', 'hidden', 'aria-hidden'],
      });
      focusEditor();
      return stopWaiting;
    }
    const opener = openerRef.current;
    openerRef.current = null;
    if (!restoreFocus.current) return;
    restoreFocus.current = false;
    if (opener?.isConnected && !opener.closest('[hidden], [inert], [aria-hidden="true"]')) {
      opener.focus({ preventScroll: true });
      if (document.activeElement === opener) return;
    }
    trigger.current?.focus({ preventScroll: true });
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const editorEscapes = new WeakSet<KeyboardEvent>();
    // IMEs can report 229 even when isComposing is already false.
    const bareEscape = (event: KeyboardEvent) => event.key === 'Escape' && !event.isComposing && event.keyCode !== 229 &&
      !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey;
    const escape = (event: KeyboardEvent) => {
      const widget = windowRef.current;
      if (!bareEscape(event) || event.defaultPrevented || editorEscapes.has(event) ||
        !(event.target instanceof Node) || !widget?.contains(event.target) ||
        !widget.contains(document.activeElement)) return;
      event.preventDefault();
      event.stopPropagation();
      restoreFocus.current = true;
      setOpen(false);
    };
    const captureEditorEscape = (event: KeyboardEvent) => {
      const widget = windowRef.current;
      if (!bareEscape(event) || event.defaultPrevented ||
        !(event.target instanceof Node) || !widget?.contains(event.target)) return;
      // Remember menu ownership even if its handler removes the menu before bubbling.
      const menus = widget.querySelectorAll<HTMLElement>(
        '.bn-suggestion-menu, .bn-grid-suggestion-menu, .bn-formatting-toolbar, .bn-menu-dropdown, .bn-popover-content, [role="menu"], [role="listbox"]',
      );
      const controlledIds = widget.querySelector('[role="textbox"]')?.getAttribute('aria-controls')?.split(/\s+/) ?? [];
      const controlledMenus = controlledIds.flatMap(id => {
        const menu = document.getElementById(id);
        return menu ? [menu] : [];
      });
      if ([...menus, ...controlledMenus].some(menu => !menu.closest('[hidden], [aria-hidden="true"]') &&
        getComputedStyle(menu).display !== 'none' && getComputedStyle(menu).visibility !== 'hidden')) {
        editorEscapes.add(event);
        return;
      }
      if (event.target instanceof HTMLElement && document.activeElement === event.target &&
        event.target.matches('[role="textbox"][aria-label="Вопрос чату"][contenteditable="true"]:not([aria-disabled="true"])')) {
        // Own bare editor Escape before Tiptap can queue a blur against the retained DOM.
        // A later callback could otherwise blur an already reopened, correctly focused editor.
        escape(event);
      }
    };
    document.addEventListener('keydown', captureEditorEscape, true);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('keydown', captureEditorEscape, true);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);
  return (
    <>
      <button ref={trigger} type="button" className="scan-chat-launcher" aria-label="Открыть чат по отчёту"
        aria-haspopup="dialog" aria-expanded={open} aria-controls={id} hidden={open} onClick={() => openFrom()}>
        <MessageCircle size={23} aria-hidden="true" /><span>Спросить ИИ</span>
      </button>
      {createPortal(
        <div ref={windowRef} id={id} role="dialog" tabIndex={-1} aria-modal="false" aria-labelledby={`${id}-title`}
          inert={!open} aria-hidden={!open} hidden={!open} className="scan-a1 scan-chat-widget">
          <header className="scan-chat-widget__header">
            <div className="scan-chat-widget__identity">
              <span className="scan-chat-widget__icon"><Sparkles size={19} aria-hidden="true" /></span>
              <h2 id={`${id}-title`}>Ассистент отчёта</h2>
            </div>
            <button type="button" className="scan-chat-widget__minimize" aria-label="Свернуть чат" onClick={() => {
                          restoreFocus.current = true;
                          setOpen(false);
                        }}><Minus size={21} aria-hidden="true" /></button>
          </header>
          <div className="scan-chat-widget__body">
            <ScanChatPanel {...props} onNavigateSource={props.onNavigateSource ? category => {
              const navigated = props.onNavigateSource?.(category) ?? false;
              if (navigated) {
                // The report owns focus after successful source navigation.
                restoreFocus.current = false;
                setOpen(false);
              }
              return navigated;
            } : undefined} />
          </div>
        </div>, document.body,
      )}
    </>
  );
}
