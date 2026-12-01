'use client';

import { Slot } from '@radix-ui/react-slot';
import * as React from 'react';

import {
  createStore,
  StoreContext,
  type StoreState,
  useLazyRef,
  useStore,
  useStoreContext,
} from './model/store';
import {
  EditableVisuallyHiddenInput as VisuallyHiddenInput,
  resolveEditableClassName as cn,
  useEditableComposedRefs as useComposedRefs,
} from './model/editable-shared-boundary';
import {
  beginEditableSession,
  cancelEditableSession,
  submitEditableSession,
} from './model/modules/editable-lifecycle';
import {
  getEditableInputKeyAction,
  isEditableInteractionBlocked,
  shouldHandleEditableTrigger,
  shouldRenderEditableControl,
  shouldRenderEditablePreview,
  shouldSubmitEditableOnBlur,
  type EditableTriggerMode,
} from './model/modules/editable-interactions';

const ROOT_NAME = 'Editable';
const LABEL_NAME = 'EditableLabel';
const AREA_NAME = 'EditableArea';
const PREVIEW_NAME = 'EditablePreview';
const INPUT_NAME = 'EditableInput';
const TRIGGER_NAME = 'EditableTrigger';
const TOOLBAR_NAME = 'EditableToolbar';
const CANCEL_NAME = 'EditableCancel';
const SUBMIT_NAME = 'EditableSubmit';

type Direction = 'ltr' | 'rtl';

const DirectionContext = React.createContext<Direction | undefined>(undefined);

function useDirection(dirProp?: Direction): Direction {
  const contextDir = React.useContext(DirectionContext);
  return dirProp ?? contextDir ?? 'ltr';
}

interface EditableContextValue {
  id: string;
  inputId: string;
  labelId: string;
  defaultValue: string;
  onCancel: () => void;
  onEdit: () => void;
  onSubmit: (value: string) => void;
  onEnterKeyDown?: (event: KeyboardEvent) => void;
  onEscapeKeyDown?: (event: KeyboardEvent) => void;
  dir?: Direction;
  maxLength?: number;
  placeholder?: string;
  triggerMode: EditableTriggerMode;
  autosize: boolean;
  disabled?: boolean;
  readOnly?: boolean;
  required?: boolean;
  invalid?: boolean;
}

const EditableContext = React.createContext<EditableContextValue | null>(null);

function useEditableContext(consumerName: string) {
  const context = React.useContext(EditableContext);
  if (!context) {
    throw new Error(`\`${consumerName}\` must be used within \`${ROOT_NAME}\``);
  }
  return context;
}

type RootElement = React.ComponentRef<typeof EditableRoot>;

interface EditableRootProps extends Omit<React.ComponentProps<'div'>, 'onSubmit'> {
  id?: string;
  defaultValue?: string;
  value?: string;
  onValueChange?: (value: string) => void;
  defaultEditing?: boolean;
  editing?: boolean;
  onEditingChange?: (editing: boolean) => void;
  onCancel?: () => void;
  onEdit?: () => void;
  onSubmit?: (value: string) => void;
  onEscapeKeyDown?: (event: KeyboardEvent) => void;
  onEnterKeyDown?: (event: KeyboardEvent) => void;
  dir?: Direction;
  maxLength?: number;
  name?: string;
  placeholder?: string;
  triggerMode?: EditableContextValue['triggerMode'];
  asChild?: boolean;
  autosize?: boolean;
  disabled?: boolean;
  readOnly?: boolean;
  required?: boolean;
  invalid?: boolean;
}

function EditableRoot(props: EditableRootProps) {
  const { value, defaultValue, defaultEditing, editing, onValueChange, onEditingChange, ...rootProps } =
    props;

  const listenersRef = useLazyRef(() => new Set<() => void>());
  const stateRef = useLazyRef<StoreState>(() => ({
    value: value ?? defaultValue ?? '',
    editing: editing ?? defaultEditing ?? false,
  }));

  const store = React.useMemo(
    () => createStore(listenersRef, stateRef, onValueChange, onEditingChange),
    [listenersRef, stateRef, onValueChange, onEditingChange],
  );

  return (
    <StoreContext.Provider value={store}>
      <EditableRootImpl value={value} defaultValue={defaultValue} editing={editing} {...rootProps} />
    </StoreContext.Provider>
  );
}

function EditableRootImpl(props: Omit<EditableRootProps, 'onValueChange' | 'onEditingChange'>) {
  const {
    defaultValue = '',
    value: valueProp,
    editing: editingProp,
    onCancel: onCancelProp,
    onEdit: onEditProp,
    onSubmit: onSubmitProp,
    onEscapeKeyDown,
    onEnterKeyDown,
    id: idProp,
    dir: dirProp,
    maxLength,
    name,
    placeholder,
    triggerMode = 'click',
    asChild,
    autosize = false,
    disabled,
    required,
    readOnly,
    invalid,
    className,
    ref,
    ...rootProps
  } = props;

  const rootId = React.useId();
  const inputId = React.useId();
  const labelId = React.useId();

  const id = idProp ?? rootId;

  const dir = useDirection(dirProp);
  const store = useStoreContext(ROOT_NAME);

  const previousValueRef = React.useRef(defaultValue);

  React.useEffect(() => {
    if (valueProp !== undefined) {
      store.setState('value', valueProp);
    }
  }, [valueProp, store]);

  React.useEffect(() => {
    if (editingProp !== undefined) {
      store.setState('editing', editingProp);
    }
  }, [editingProp, store]);

  const [formTrigger, setFormTrigger] = React.useState<RootElement | null>(null);
  const composedRef = useComposedRefs(ref, (node) => setFormTrigger(node));
  const isFormControl = formTrigger ? !!formTrigger.closest('form') : true;

  const onCancel = React.useCallback(() => {
    cancelEditableSession(store, previousValueRef, onCancelProp);
  }, [store, onCancelProp]);

  const onEdit = React.useCallback(() => {
    beginEditableSession(store, previousValueRef, onEditProp);
  }, [store, onEditProp]);

  const onSubmit = React.useCallback(
    (newValue: string) => {
      submitEditableSession(store, newValue, onSubmitProp);
    },
    [store, onSubmitProp],
  );

  const contextValue = React.useMemo<EditableContextValue>(
    () => ({
      id,
      inputId,
      labelId,
      defaultValue,
      onSubmit,
      onEdit,
      onCancel,
      onEscapeKeyDown,
      onEnterKeyDown,
      dir,
      maxLength,
      placeholder,
      triggerMode,
      autosize,
      disabled,
      readOnly,
      required,
      invalid,
    }),
    [
      id,
      inputId,
      labelId,
      defaultValue,
      onSubmit,
      onCancel,
      onEdit,
      onEscapeKeyDown,
      onEnterKeyDown,
      dir,
      maxLength,
      placeholder,
      triggerMode,
      autosize,
      disabled,
      required,
      readOnly,
      invalid,
    ],
  );

  const value = useStore((state) => state.value);

  const RootPrimitive = asChild ? Slot : 'div';

  return (
    <EditableContext.Provider value={contextValue}>
      <RootPrimitive
        data-slot="editable"
        {...rootProps}
        id={id}
        ref={composedRef}
        className={cn('flex min-w-0 flex-col gap-2', className)}
      />
      {isFormControl && (
        <VisuallyHiddenInput
          type="hidden"
          control={formTrigger}
          name={name}
          value={value}
          disabled={disabled}
          readOnly={readOnly}
          required={required}
        />
      )}
    </EditableContext.Provider>
  );
}

interface EditableLabelProps extends React.ComponentProps<'label'> {
  asChild?: boolean;
}

function EditableLabel(props: EditableLabelProps) {
  const { asChild, className, children, ref, ...labelProps } = props;
  const context = useEditableContext(LABEL_NAME);

  const LabelPrimitive = asChild ? Slot : 'label';

  return (
    <LabelPrimitive
      data-disabled={context.disabled ? '' : undefined}
      data-invalid={context.invalid ? '' : undefined}
      data-required={context.required ? '' : undefined}
      data-slot="editable-label"
      {...labelProps}
      ref={ref}
      id={context.labelId}
      htmlFor={context.inputId}
      className={cn(
        "font-medium text-sm leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70 data-required:after:ml-0.5 data-required:after:text-destructive data-required:after:content-['*']",
        className,
      )}
    >
      {children}
    </LabelPrimitive>
  );
}

interface EditableAreaProps extends React.ComponentProps<'div'> {
  asChild?: boolean;
}

function EditableArea(props: EditableAreaProps) {
  const { asChild, className, ref, ...areaProps } = props;
  const context = useEditableContext(AREA_NAME);
  const editing = useStore((state) => state.editing);

  const AreaPrimitive = asChild ? Slot : 'div';

  return (
    <AreaPrimitive
      role="group"
      data-disabled={context.disabled ? '' : undefined}
      data-editing={editing ? '' : undefined}
      data-slot="editable-area"
      dir={context.dir}
      {...areaProps}
      ref={ref}
      className={cn(
        'relative inline-block min-w-0 data-disabled:cursor-not-allowed data-disabled:opacity-50',
        className,
      )}
    />
  );
}

interface EditablePreviewProps extends React.ComponentProps<'div'> {
  asChild?: boolean;
}

function EditablePreview(props: EditablePreviewProps) {
  const { asChild, className, ref, ...previewProps } = props;
  const context = useEditableContext(PREVIEW_NAME);
  const value = useStore((state) => state.value);
  const editing = useStore((state) => state.editing);

  const onTrigger = React.useCallback(() => {
    if (isEditableInteractionBlocked({ disabled: context.disabled, readOnly: context.readOnly })) return;
    context.onEdit();
  }, [context.onEdit, context.disabled, context.readOnly]);

  const onClick = React.useCallback(
    (event: React.MouseEvent<HTMLDivElement>) => {
      previewProps.onClick?.(event);
      if (!shouldHandleEditableTrigger(context.triggerMode, 'click', event.defaultPrevented)) return;

      onTrigger();
    },
    [previewProps.onClick, onTrigger, context.triggerMode],
  );

  const onDoubleClick = React.useCallback(
    (event: React.MouseEvent<HTMLDivElement>) => {
      previewProps.onDoubleClick?.(event);
      if (!shouldHandleEditableTrigger(context.triggerMode, 'dblclick', event.defaultPrevented)) return;

      onTrigger();
    },
    [previewProps.onDoubleClick, onTrigger, context.triggerMode],
  );

  const onFocus = React.useCallback(
    (event: React.FocusEvent<HTMLDivElement>) => {
      previewProps.onFocus?.(event);
      if (!shouldHandleEditableTrigger(context.triggerMode, 'focus', event.defaultPrevented)) return;

      onTrigger();
    },
    [previewProps.onFocus, onTrigger, context.triggerMode],
  );

  const onKeyDown = React.useCallback(
    (event: React.KeyboardEvent<HTMLDivElement>) => {
      previewProps.onKeyDown?.(event);
      if (event.defaultPrevented) return;

      if (event.key === 'Enter') {
        const nativeEvent = event.nativeEvent;
        if (context.onEnterKeyDown) {
          context.onEnterKeyDown(nativeEvent);
          if (nativeEvent.defaultPrevented) return;
        }
        onTrigger();
      }
    },
    [previewProps.onKeyDown, onTrigger, context.onEnterKeyDown],
  );

  const PreviewPrimitive = asChild ? Slot : 'div';

  if (!shouldRenderEditablePreview(editing, context.readOnly)) return null;

  return (
    <PreviewPrimitive
      role="button"
      aria-disabled={context.disabled || context.readOnly}
      data-empty={!value ? '' : undefined}
      data-disabled={context.disabled ? '' : undefined}
      data-readonly={context.readOnly ? '' : undefined}
      data-slot="editable-preview"
      tabIndex={
        isEditableInteractionBlocked({ disabled: context.disabled, readOnly: context.readOnly })
          ? undefined
          : 0
      }
      {...previewProps}
      ref={ref}
      onClick={onClick}
      onDoubleClick={onDoubleClick}
      onFocus={onFocus}
      onKeyDown={onKeyDown}
      className={cn(
        'cursor-text truncate rounded-sm border border-transparent py-1 text-base focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ring data-disabled:cursor-not-allowed data-readonly:cursor-default data-empty:text-muted-foreground data-disabled:opacity-50 md:text-sm',
        className,
      )}
    >
      {value || context.placeholder}
    </PreviewPrimitive>
  );
}

const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? React.useLayoutEffect : React.useEffect;

type InputElement = React.ComponentRef<typeof EditableInput>;

interface EditableInputProps extends React.ComponentProps<'input'> {
  asChild?: boolean;
  maxLength?: number;
}

function EditableInput(props: EditableInputProps) {
  const { asChild, className, disabled, readOnly, required, maxLength, ref, ...inputProps } = props;
  const context = useEditableContext(INPUT_NAME);
  const store = useStoreContext(INPUT_NAME);
  const value = useStore((state) => state.value);
  const editing = useStore((state) => state.editing);
  const inputRef = React.useRef<InputElement>(null);
  const composedRef = useComposedRefs(ref, inputRef);

  const isDisabled = Boolean(disabled || context.disabled);
  const isReadOnly = Boolean(readOnly || context.readOnly);
  const isRequired = Boolean(required || context.required);

  const onAutosize = React.useCallback(
    (target: InputElement) => {
      if (!context.autosize) return;

      if (target instanceof HTMLTextAreaElement) {
        target.style.height = '0';
        target.style.height = `${target.scrollHeight}px`;
      } else {
        target.style.width = '0';
        target.style.width = `${target.scrollWidth + 4}px`;
      }
    },
    [context.autosize],
  );

  const onBlur = React.useCallback(
    (event: React.FocusEvent<InputElement>) => {
      if (isEditableInteractionBlocked({ disabled: isDisabled, readOnly: isReadOnly })) return;

      inputProps.onBlur?.(event);
      if (event.defaultPrevented) return;

      if (shouldSubmitEditableOnBlur(event.relatedTarget)) {
        context.onSubmit(value);
      }
    },
    [value, context.onSubmit, inputProps.onBlur, isDisabled, isReadOnly],
  );

  const onChange = React.useCallback(
    (event: React.ChangeEvent<InputElement>) => {
      if (isEditableInteractionBlocked({ disabled: isDisabled, readOnly: isReadOnly })) return;

      inputProps.onChange?.(event);
      if (event.defaultPrevented) return;

      store.setState('value', event.target.value);
      onAutosize(event.target);
    },
    [store, inputProps.onChange, onAutosize, isDisabled, isReadOnly],
  );

  const onKeyDown = React.useCallback(
    (event: React.KeyboardEvent<InputElement>) => {
      if (isEditableInteractionBlocked({ disabled: isDisabled, readOnly: isReadOnly })) return;

      inputProps.onKeyDown?.(event);
      if (event.defaultPrevented) return;

      const action = getEditableInputKeyAction(event.key);

      if (action === 'cancel') {
        const nativeEvent = event.nativeEvent;
        if (context.onEscapeKeyDown) {
          context.onEscapeKeyDown(nativeEvent);
          if (nativeEvent.defaultPrevented) return;
        }
        context.onCancel();
      } else if (action === 'submit') {
        context.onSubmit(value);
      }
    },
    [
      value,
      context.onSubmit,
      context.onCancel,
      context.onEscapeKeyDown,
      inputProps.onKeyDown,
      isDisabled,
      isReadOnly,
    ],
  );

  useIsomorphicLayoutEffect(() => {
    if (!editing || isDisabled || isReadOnly || !inputRef.current) return;

    const frameId = window.requestAnimationFrame(() => {
      if (!inputRef.current) return;

      inputRef.current.focus();
      inputRef.current.select();
      onAutosize(inputRef.current);
    });

    return () => {
      window.cancelAnimationFrame(frameId);
    };
  }, [editing, onAutosize, isDisabled, isReadOnly]);

  const InputPrimitive = asChild ? Slot : 'input';

  if (!shouldRenderEditableControl(editing, isReadOnly)) return null;

  return (
    <InputPrimitive
      aria-required={isRequired}
      aria-invalid={context.invalid}
      data-slot="editable-input"
      dir={context.dir}
      disabled={isDisabled}
      readOnly={isReadOnly}
      required={isRequired}
      {...inputProps}
      id={context.inputId}
      aria-labelledby={context.labelId}
      ref={composedRef}
      maxLength={maxLength}
      placeholder={context.placeholder}
      value={value}
      onBlur={onBlur}
      onChange={onChange}
      onKeyDown={onKeyDown}
      className={cn(
        'flex rounded-sm border border-input bg-transparent py-1 text-base shadow-xs transition-colors file:border-0 file:bg-transparent file:font-medium file:text-foreground file:text-sm placeholder:text-muted-foreground focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 md:text-sm',
        context.autosize ? 'w-auto' : 'w-full',
        className,
      )}
    />
  );
}

interface EditableTriggerProps extends React.ComponentProps<'button'> {
  asChild?: boolean;
  forceMount?: boolean;
}

function EditableTrigger(props: EditableTriggerProps) {
  const { asChild, forceMount = false, ref, ...triggerProps } = props;
  const context = useEditableContext(TRIGGER_NAME);
  const editing = useStore((state) => state.editing);

  const onTrigger = React.useCallback(() => {
    if (isEditableInteractionBlocked({ disabled: context.disabled, readOnly: context.readOnly })) return;
    context.onEdit();
  }, [context.onEdit, context.disabled, context.readOnly]);

  const TriggerPrimitive = asChild ? Slot : 'button';

  if (!forceMount && (editing || context.readOnly)) return null;

  return (
    <TriggerPrimitive
      type="button"
      aria-controls={context.id}
      aria-disabled={context.disabled || context.readOnly}
      data-disabled={context.disabled ? '' : undefined}
      data-readonly={context.readOnly ? '' : undefined}
      data-slot="editable-trigger"
      {...triggerProps}
      ref={ref}
      onClick={context.triggerMode === 'click' ? onTrigger : undefined}
      onDoubleClick={context.triggerMode === 'dblclick' ? onTrigger : undefined}
    />
  );
}

interface EditableToolbarProps extends React.ComponentProps<'div'> {
  asChild?: boolean;
  orientation?: 'horizontal' | 'vertical';
}

function EditableToolbar(props: EditableToolbarProps) {
  const { asChild, className, orientation = 'horizontal', ref, ...toolbarProps } = props;
  const context = useEditableContext(TOOLBAR_NAME);

  const ToolbarPrimitive = asChild ? Slot : 'div';

  return (
    <ToolbarPrimitive
      role="toolbar"
      aria-controls={context.id}
      aria-orientation={orientation}
      data-slot="editable-toolbar"
      dir={context.dir}
      {...toolbarProps}
      ref={ref}
      className={cn('flex items-center gap-2', orientation === 'vertical' && 'flex-col', className)}
    />
  );
}

interface EditableCancelProps extends React.ComponentProps<'button'> {
  asChild?: boolean;
}

function EditableCancel(props: EditableCancelProps) {
  const { asChild, ref, ...cancelProps } = props;
  const context = useEditableContext(CANCEL_NAME);
  const editing = useStore((state) => state.editing);

  const onClick = React.useCallback(
    (event: React.MouseEvent<HTMLButtonElement>) => {
      if (isEditableInteractionBlocked({ disabled: context.disabled, readOnly: context.readOnly })) return;

      cancelProps.onClick?.(event);
      if (event.defaultPrevented) return;

      context.onCancel();
    },
    [cancelProps.onClick, context.onCancel, context.disabled, context.readOnly],
  );

  const CancelPrimitive = asChild ? Slot : 'button';

  if (!shouldRenderEditableControl(editing, context.readOnly)) return null;

  return (
    <CancelPrimitive
      type="button"
      aria-controls={context.id}
      data-slot="editable-cancel"
      {...cancelProps}
      onClick={onClick}
      ref={ref}
    />
  );
}

interface EditableSubmitProps extends React.ComponentProps<'button'> {
  asChild?: boolean;
}

function EditableSubmit(props: EditableSubmitProps) {
  const { asChild, ref, ...submitProps } = props;
  const context = useEditableContext(SUBMIT_NAME);
  const value = useStore((state) => state.value);
  const editing = useStore((state) => state.editing);

  const onClick = React.useCallback(
    (event: React.MouseEvent<HTMLButtonElement>) => {
      if (isEditableInteractionBlocked({ disabled: context.disabled, readOnly: context.readOnly })) return;

      submitProps.onClick?.(event);
      if (event.defaultPrevented) return;

      context.onSubmit(value);
    },
    [submitProps.onClick, context.onSubmit, value, context.disabled, context.readOnly],
  );

  const SubmitPrimitive = asChild ? Slot : 'button';

  if (!shouldRenderEditableControl(editing, context.readOnly)) return null;

  return (
    <SubmitPrimitive
      type="button"
      aria-controls={context.id}
      data-slot="editable-submit"
      {...submitProps}
      ref={ref}
      onClick={onClick}
    />
  );
}

export {
  EditableRoot as Editable,
  EditableLabel,
  EditableArea,
  EditablePreview,
  EditableInput,
  EditableTrigger,
  EditableToolbar,
  EditableCancel,
  EditableSubmit,
  //
  EditableRoot as Root,
  EditableLabel as Label,
  EditableArea as Area,
  EditablePreview as Preview,
  EditableInput as Input,
  EditableTrigger as Trigger,
  EditableToolbar as Toolbar,
  EditableCancel as Cancel,
  EditableSubmit as Submit,
  //
  useStore as useEditable,
  //
  type EditableRootProps as EditableProps,
};
