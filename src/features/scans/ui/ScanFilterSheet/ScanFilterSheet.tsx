import * as Dialog from '@radix-ui/react-dialog';
import { useRef } from 'react';
import { Button } from '@/shared/ui/actions/Button';
import './scan-filter-sheet.css';

type Props = { cveValue?: 'cve' | 'vulnerability'; filter: string; onFilterChange: (filter: string) => void };

const filterSelectClass =
  'min-h-11 rounded-xl border border-slate-300 bg-white px-3 py-2 text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-700 w-full min-w-0';

export function ScanFilterSheet({ filter, onFilterChange, cveValue = 'cve' }: Props) {
  const trigger = useRef<HTMLButtonElement>(null);
  const select = useRef<HTMLSelectElement>(null);

  return (
    <Dialog.Root>
      <Dialog.Trigger ref={trigger} className="scan-button scan-button--secondary scan-filter-trigger">
        Фильтры
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="scan-filter-overlay fixed inset-0 z-40 bg-slate-950/65 sm:hidden" />
        <Dialog.Content
          className="scan-filter-panel fixed inset-y-0 right-0 z-50 flex w-[min(100vw,24rem)] min-w-0 flex-col gap-5 overflow-y-auto border-l border-slate-300 bg-white p-5 text-slate-900 shadow-2xl outline-none sm:hidden"
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            select.current?.focus();
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            trigger.current?.focus();
          }}
        >
          <div className="space-y-2 border-b border-slate-200 pb-5">
            <p className="text-xs font-bold uppercase tracking-widest text-indigo-800">Просмотр отчёта</p>
            <Dialog.Title className="text-2xl font-semibold tracking-tight">Фильтры находок</Dialog.Title>
            <Dialog.Description className="text-sm leading-relaxed text-slate-600">
              Покажите уязвимости пакетов или возможные секреты. Позиция каждой страницы сохраняется.
            </Dialog.Description>
          </div>
          <div className="flex flex-col gap-2">
            <label htmlFor="mobile-finding-filter" className="font-medium">
              Категория
            </label>
            <select
              ref={select}
              id="mobile-finding-filter"
              className={filterSelectClass}
              value={filter}
              onChange={(event) => onFilterChange(event.target.value)}
            >
              <option value="all">Все категории</option>
              <option value="secret">Возможные секреты</option>
              <option value={cveValue}>Уязвимости пакетов</option>
            </select>
          </div>
          <Button
            type="button"
            variant="secondary"
            onClick={() => onFilterChange('all')}
            disabled={filter === 'all'}
          >
            Сбросить фильтр
          </Button>
          <Dialog.Close className="scan-button scan-button--primary mt-auto">Закрыть фильтры</Dialog.Close>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
