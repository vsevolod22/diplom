import { useCallback, useId, useImperativeHandle, useState, type ComponentProps, type Ref } from 'react';
import { createPortal } from 'react-dom';
import { MessageCircle, Minus, Sparkles } from 'lucide-react';
import { ScanChatPanel } from '../ScanChatPanel/ScanChatPanel';
import { useChatWidgetFocus } from './useChatWidgetFocus';
import './scan-chat-widget.css';

export type ScanChatWidgetControl = { open(opener?: HTMLElement): void };
type Props = Omit<ComponentProps<typeof ScanChatPanel>, 'visible'> & {
  controlRef?: Ref<ScanChatWidgetControl>;
  // Source reports opt into lazy mounting so a hidden launcher does not read
  // history or provider metadata until the user opens the chat.
  lazy?: boolean;
};

export function ScanChatWidget({ controlRef, lazy = false, ...props }: Props) {
  const [open, setOpen] = useState(false);
  const [openedOnce, setOpenedOnce] = useState(false);

  const id = useId();
  const closeWindow = useCallback(() => setOpen(false), []);
  function openFrom(opener?: HTMLElement) {
    if (open) return;
    prepareOpen(opener);
    setOpenedOnce(true);
    setOpen(true);
  }
  useImperativeHandle(controlRef, () => ({ open: openFrom }));
  const { trigger, windowRef, prepareOpen, prepareClose } = useChatWidgetFocus(open, closeWindow);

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
              prepareClose(true);
              closeWindow();
            }}><Minus size={21} aria-hidden="true" /></button>
          </header>
          <div className="scan-chat-widget__body">
            {lazy && !openedOnce ? null : (
              <ScanChatPanel {...props} visible={open} onNavigateSource={props.onNavigateSource ? category => {
                const navigated = props.onNavigateSource?.(category) ?? false;
                if (navigated) {
                  // The report owns focus after successful source navigation.
                  prepareClose(false);
                  closeWindow();
                }
                return navigated;
              } : undefined} />
            )}
          </div>
        </div>, document.body,
      )}
    </>
  );
}
