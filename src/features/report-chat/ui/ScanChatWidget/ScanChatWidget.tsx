import {
  useCallback,
  useId,
  useImperativeHandle,
  useRef,
  useState,
  type ComponentProps,
  type Ref,
} from 'react';
import { createPortal } from 'react-dom';
import { ArrowDown, MessageCircle, Sparkles } from 'lucide-react';
import { ScanChatPanel } from '../ScanChatPanel/ScanChatPanel';
import { useChatWidgetFocus } from './useChatWidgetFocus';
import './scan-chat-widget.css';

export type ScanChatWidgetControl = { open(opener?: HTMLElement, draft?: string): void };
type Props = Omit<ComponentProps<typeof ScanChatPanel>, 'visible' | 'draftRequest'> & {
  controlRef?: Ref<ScanChatWidgetControl>;
  // Source reports opt into lazy mounting so a hidden launcher does not read
  // history or provider metadata until the user opens the chat.
  lazy?: boolean;
  inlineLauncher?: boolean;
};

export function ScanChatWidget({ controlRef, lazy = false, inlineLauncher = false, ...props }: Props) {
  const [open, setOpen] = useState(false);
  const [openedOnce, setOpenedOnce] = useState(false);
  const [hasDraft, setHasDraft] = useState(false);
  const [draftRequest, setDraftRequest] = useState<{ id: number; text: string } | null>(null);
  const draftSequence = useRef(0);

  const id = useId();
  const closeWindow = useCallback(() => setOpen(false), []);
  function openFrom(opener?: HTMLElement, draft?: string) {
    if (open && !draft) {
      prepareOpen(opener);
      const panel = windowRef.current;
      (panel?.querySelector<HTMLElement>('[role="textbox"][contenteditable="true"]') ?? panel)?.focus();

      return;
    }

    if (draft) {
      setDraftRequest({ id: ++draftSequence.current, text: draft });
    }

    if (open) {
      if (draft && opener) {
        prepareOpen(opener);
      }

      return;
    }

    prepareOpen(opener);
    setOpenedOnce(true);
    setOpen(true);
  }

  useImperativeHandle(controlRef, () => ({ open: openFrom }));
  const { trigger, windowRef, prepareOpen, prepareClose } = useChatWidgetFocus(open, closeWindow);
  function navigateReport(navigated: boolean) {
    if (navigated) {
      // The report owns focus after successful navigation.
      prepareClose(false);
      closeWindow();
    }

    return navigated;
  }

  return (
    <>
      <button
        ref={trigger}
        type="button"
        className="scan-chat-launcher"
        data-inline={inlineLauncher || undefined}
        data-draft={!open && hasDraft ? '' : undefined}
        aria-label={open ? 'Чат по отчёту открыт' : 'Открыть чат по отчёту'}
        aria-description={open && inlineLauncher ? 'Нажмите, чтобы свернуть чат' : undefined}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={id}
        hidden={open && !inlineLauncher}
        onClick={() => {
          if (!open) {
            openFrom();
          } else {
            prepareClose(true);
            closeWindow();
          }
        }}
      >
        <MessageCircle size={23} aria-hidden="true" />
        <span className="scan-chat-launcher__copy">
          <span>{open ? 'Чат по отчёту открыт' : 'Открыть чат по отчёту'}</span>
        </span>
      </button>
      {createPortal(
        <div
          ref={windowRef}
          id={id}
          role="dialog"
          tabIndex={-1}
          aria-modal="false"
          aria-labelledby={`${id}-title`}
          inert={!open}
          aria-hidden={!open}
          hidden={!open}
          className="scan-a1 scan-chat-widget"
          data-source-report={props.status.platform === 'source' ? '' : undefined}
        >
          <header className="scan-chat-widget__header">
            <div className="scan-chat-widget__identity">
              <span className="scan-chat-widget__icon">
                <Sparkles size={19} aria-hidden="true" />
              </span>
              <h2 id={`${id}-title`}>Ассистент отчёта</h2>
            </div>
            <button
              type="button"
              className="scan-chat-widget__minimize"
              aria-description="Вернуться в отчёт"
              onClick={() => {
                prepareClose(true);
                closeWindow();
              }}
            >
              <ArrowDown size={18} aria-hidden="true" /> Свернуть чат
            </button>
          </header>
          <div className="scan-chat-widget__body">
            {lazy && !openedOnce ? null : (
              <ScanChatPanel
                {...props}
                draftRequest={draftRequest}
                visible={open}
                onDraftChange={setHasDraft}
                onShowScore={
                  props.onShowScore ? () => navigateReport(props.onShowScore?.() ?? false) : undefined
                }
                onNavigateSource={
                  props.onNavigateSource
                    ? (category) => navigateReport(props.onNavigateSource?.(category) ?? false)
                    : undefined
                }
              />
            )}
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
