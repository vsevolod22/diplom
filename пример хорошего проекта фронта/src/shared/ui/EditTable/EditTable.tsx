import { createContext, forwardRef, useContext, type ComponentProps } from 'react';

import { cn } from '@/shared/utils';

interface EditTableContextValue {
  template: string;
}

const EditTableContext = createContext<EditTableContextValue | null>(null);

const useEditTable = () => {
  const context = useContext(EditTableContext);
  if (!context) {
    throw new Error('EditTable components must be used within <EditTable.Root>.');
  }
  return context;
};

export interface EditTableRootProps extends ComponentProps<'div'> {
  columns?: string;
}

const EditTableRoot = forwardRef<HTMLDivElement, EditTableRootProps>(
  ({ className, children, columns = '120px 160px 1fr', ...rest }, ref) => (
    <EditTableContext.Provider value={{ template: columns }}>
      <div
        ref={ref}
        role="table"
        className={cn(
          '[overflow:overlay] rounded-2xl border border-fill-tertiary bg-fill-primary',
          className,
        )}
        {...rest}
      >
        <div role="rowgroup" className="flex flex-col">
          {children}
        </div>
      </div>
    </EditTableContext.Provider>
  ),
);
EditTableRoot.displayName = 'EditTableRoot';

export interface EditTableHeaderProps extends ComponentProps<'div'> {}

const EditTableHeader = forwardRef<HTMLDivElement, EditTableHeaderProps>(
  ({ className, children, ...rest }, ref) => {
    const { template } = useEditTable();
    return (
      <div
        ref={ref}
        role="row"
        style={{ gridTemplateColumns: template }}
        className={cn(
          'grid items-center gap-2 border-b border-fill-tertiary bg-fill-secondary px-4 py-2 text-xs font-semibold uppercase tracking-wide text-text-secondary',
          className,
        )}
        {...rest}
      >
        {children}
      </div>
    );
  },
);
EditTableHeader.displayName = 'EditTableHeader';

export interface EditTableBodyProps extends ComponentProps<'div'> {}

const EditTableBody = forwardRef<HTMLDivElement, EditTableBodyProps>(
  ({ className, children, ...rest }, ref) => (
    <div ref={ref} role="rowgroup" className={cn('divide-y divide-fill-tertiary', className)} {...rest}>
      {children}
    </div>
  ),
);
EditTableBody.displayName = 'EditTableBody';

export interface EditTableRowProps extends ComponentProps<'div'> {}

const EditTableRow = forwardRef<HTMLDivElement, EditTableRowProps>(
  ({ className, children, ...rest }, ref) => {
    const { template } = useEditTable();
    return (
      <div
        ref={ref}
        role="row"
        style={{ gridTemplateColumns: template }}
        className={cn(
          'grid items-stretch gap-2 bg-fill-primary px-4 py-3 text-sm text-text-tertiary',
          className,
        )}
        {...rest}
      >
        {children}
      </div>
    );
  },
);
EditTableRow.displayName = 'EditTableRow';

export interface EditTableCellProps extends ComponentProps<'div'> {
  align?: 'start' | 'center' | 'end';
}

const alignmentClass: Record<NonNullable<EditTableCellProps['align']>, string> = {
  start: 'items-start text-left',
  center: 'items-center text-center',
  end: 'items-end text-right',
};

const EditTableCell = forwardRef<HTMLDivElement, EditTableCellProps>(
  ({ className, align = 'start', children, ...rest }, ref) => (
    <div
      ref={ref}
      role="cell"
      className={cn(
        'flex min-w-0 flex-col gap-1 text-sm text-text-tertiary',
        alignmentClass[align],
        className,
      )}
      {...rest}
    >
      {children}
    </div>
  ),
);
EditTableCell.displayName = 'EditTableCell';

/**
 * Экспортирует составной API таблицы редактирования через набор подкомпонентов.
 * Возвращает объект с `Root`, `Header`, `Body`, `Row` и `Cell` для сборки таблицы.
 */
export const EditTable = {
  Root: EditTableRoot,
  Header: EditTableHeader,
  Body: EditTableBody,
  Row: EditTableRow,
  Cell: EditTableCell,
};

export { EditTableRoot, EditTableHeader, EditTableBody, EditTableRow, EditTableCell };
