import {
  createContext,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
  type RefObject,
} from 'react';
import { flushSync } from 'react-dom';
import * as Select from '@radix-ui/react-select';
import { clsx } from 'clsx';
import { Check, ChevronDown, ChevronUp } from 'lucide-react';
import './scan-select.css';

type ScanSelectOption = {
  value: string;
  label: string;
  disabled?: boolean;
};

type ScanSelectProps = Omit<
  ComponentProps<typeof Select.Trigger>,
  'children' | 'value' | 'onChange' | 'ref'
> & {
  value: string;
  onValueChange: (value: string) => void;
  options: readonly ScanSelectOption[];
  selectedLabel?: string;
};

const ScanSelectHidden = createContext(false);

export function ScanSelectVisibility({ hidden, children }: { hidden: boolean; children: ReactNode }) {
  return <ScanSelectHidden.Provider value={hidden}>{children}</ScanSelectHidden.Provider>;
}

// Radix reserves the empty string for placeholders; report filters use it for “all”.
const optionValue = (value: string) => `option:${value}`;

// Radix unmounts the listbox synchronously. Fade only its inert visual copy,
// never keep a focus trap or a second set of accessible options alive.
function fadeMenu(menu: HTMLDivElement | null, exiting: RefObject<HTMLDivElement | null>) {
  if (!menu?.animate || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    return;
  }

  const { top, left, width, height } = menu.getBoundingClientRect();

  if (!height) {
    return;
  }

  const copy = menu.cloneNode(true) as HTMLDivElement;
  exiting.current = copy;
  copy.inert = true;
  copy.setAttribute('aria-hidden', 'true');
  copy.removeAttribute('id');
  copy.removeAttribute('role');
  copy.querySelectorAll('[id], [role]').forEach((node) => {
    node.removeAttribute('id');
    node.removeAttribute('role');
  });
  Object.assign(copy.style, {
    position: 'fixed',
    top: `${top}px`,
    left: `${left}px`,
    width: `${width}px`,
    height: `${height}px`,
    maxHeight: 'none',
    pointerEvents: 'none',
    animation: 'none',
    transformOrigin: getComputedStyle(menu).transformOrigin,
  });
  document.body.append(copy);
  const viewport = copy.querySelector('.scan-select__viewport');

  if (viewport) {
    viewport.scrollTop = menu.querySelector('.scan-select__viewport')?.scrollTop ?? 0;
  }

  const exit = copy.animate(
    [{ opacity: getComputedStyle(menu).opacity }, { opacity: 0, transform: 'scale(.98)' }],
    { duration: 140, easing: 'ease-out', fill: 'forwards' },
  );
  exit.onfinish = exit.oncancel = () => {
    copy.remove();

    if (exiting.current === copy) {
      exiting.current = null;
    }
  };
}

export function ScanSelect({
  value,
  onValueChange,
  options,
  selectedLabel,
  disabled,
  className,
  ...props
}: ScanSelectProps) {
  const hidden = useContext(ScanSelectHidden);
  const trigger = useRef<HTMLButtonElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const exiting = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => () => exiting.current?.remove(), [hidden, disabled]);
  const [open, setOpen] = useState(false);
  const menuOpen = useRef(false);
  const owner = useRef({ value, onValueChange, hidden });
  useLayoutEffect(() => {
    owner.current = { value, onValueChange, hidden };

    if (hidden && menuOpen.current) {
      // A portal is outside the hidden panel. Close it without restoring focus to that panel.
      menuOpen.current = false;
      setOpen(false);
    }
  }, [value, onValueChange, hidden]);

  const availableTrigger = () => {
    const node = trigger.current;

    if (owner.current.hidden || !node?.isConnected || node.matches(':disabled')) {
      return null;
    }

    return node.closest('[hidden], [inert]') ? null : node;
  };

  const changeOpen = (next: boolean) => {
    if (menuOpen.current === next || (next && !availableTrigger())) {
      return;
    }

    menuOpen.current = next;

    if (next) {
      exiting.current?.remove();
      setOpen(true);

      return;
    }

    // Release Radix's focus trap within this interaction, not in its deferred
    // autofocus cleanup. The owner must see trigger focus before disabling it.
    fadeMenu(content.current, exiting);
    flushSync(() => setOpen(false));
    availableTrigger()?.focus({ preventScroll: true });
  };

  return (
    <Select.Root
      open={open && !hidden}
      onOpenChange={changeOpen}
      value={optionValue(value)}
      onValueChange={(next) => {
        if (!availableTrigger()) {
          return;
        }

        const epoch = owner.current;
        changeOpen(false);

        // Closing/focusing can synchronously replace the controlled query or owner.
        if (owner.current !== epoch || !availableTrigger()) {
          return;
        }

        epoch.onValueChange(next.slice('option:'.length));
      }}
      disabled={disabled}
    >
      <Select.Trigger {...props} ref={trigger} className={clsx('scan-select__trigger', className)}>
        <Select.Value>{selectedLabel}</Select.Value>
        <Select.Icon className="scan-select__icon">
          <ChevronDown size={18} aria-hidden="true" />
        </Select.Icon>
      </Select.Trigger>
      <Select.Portal>
        <Select.Content
          ref={content}
          className="scan-select__content"
          position="popper"
          sideOffset={6}
          collisionPadding={12}
          onCloseAutoFocus={(event) => event.preventDefault()}
          onKeyDown={(event) => {
            // Item selection runs first. Do not let Enter also click the trigger
            // that has just regained focus when the trap unmounts synchronously.
            if (event.key === 'Enter') {
              event.preventDefault();
            }
          }}
        >
          <Select.ScrollUpButton className="scan-select__scroll">
            <ChevronUp size={18} aria-hidden="true" />
          </Select.ScrollUpButton>
          <Select.Viewport className="scan-select__viewport">
            {options.map((option) => (
              <Select.Item
                key={option.value}
                value={optionValue(option.value)}
                disabled={option.disabled}
                className="scan-select__option"
              >
                <Select.ItemText>{option.label}</Select.ItemText>
                <Select.ItemIndicator className="scan-select__check">
                  <Check size={18} aria-hidden="true" />
                </Select.ItemIndicator>
              </Select.Item>
            ))}
          </Select.Viewport>
          <Select.ScrollDownButton className="scan-select__scroll">
            <ChevronDown size={18} aria-hidden="true" />
          </Select.ScrollDownButton>
        </Select.Content>
      </Select.Portal>
    </Select.Root>
  );
}
