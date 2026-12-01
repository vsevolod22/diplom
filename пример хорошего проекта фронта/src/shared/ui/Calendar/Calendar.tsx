import { ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon } from 'lucide-react';
import * as React from 'react';
import { DayButton, DayPicker, getDefaultClassNames } from 'react-day-picker';
import { enUS, ru } from 'date-fns/locale';
import { useTranslation } from 'react-i18next';

import { cn } from '@/shared/utils';
import { formatMonthYearRu } from '@/shared/utils/date/formatMonthYearRu';
import { Button, buttonVariants } from '../Button/Button';

const CalendarNavButton = (props: React.ComponentProps<'button'>) => {
  return (
    <button
      type="button"
      onClick={(event) => {
        if (process.env.NODE_ENV !== 'production') {
          // eslint-disable-next-line no-console
          console.log('[Calendar] nav button click', {
            target: event.currentTarget?.dataset?.slot,
            defaultPrevented: event.defaultPrevented,
          });
        }
        props.onClick?.(event);
      }}
      {...props}
    />
  );
};

function Calendar({
  className,
  classNames,
  showOutsideDays = true,
  captionLayout = 'label',
  buttonVariant = 'ghost',
  formatters,
  components,
  locale,
  ...props
}: React.ComponentProps<typeof DayPicker> & {
  buttonVariant?: React.ComponentProps<typeof Button>['variant'];
}) {
  const defaultClassNames = getDefaultClassNames();
  const { i18n } = useTranslation();

  const { resolvedLocale, localeTag } = React.useMemo(() => {
    const lang = i18n.language || 'en';
    if (locale) {
      return { resolvedLocale: locale, localeTag: lang };
    }
    if (lang.startsWith('ru')) {
      return { resolvedLocale: ru, localeTag: 'ru-RU' };
    }
    return { resolvedLocale: enUS, localeTag: 'en-US' };
  }, [i18n.language, locale]);

  return (
    <DayPicker
      showOutsideDays={showOutsideDays}
      className={cn(
        // Карточка календаря по макету: тёмный непрозрачный фон, скругление, тонкая граница и мягкая тень
        'rounded-2xl bg-background-secondary shadow-[0px_32px_48px_-8px_rgba(0,0,0,0.10),0px_0px_14px_-4px_rgba(0,0,0,0.05),0px_40px_64px_-12px_rgba(0,0,0,0.08)]',
        // Внутренние отступы и размер ячейки
        'group/calendar p-4 [--cell-size:2rem]',
        // Прозрачные фоны для вложенных контейнеров
        // "[[data-slot=card-content]_&]:bg-transparent [[data-slot=popover-content]_&]:bg-transparent",
        String.raw`rtl:**:[.rdp-button\_next>svg]:rotate-180`,
        String.raw`rtl:**:[.rdp-button\_previous>svg]:rotate-180`,
        className,
      )}
      captionLayout={captionLayout}
      locale={resolvedLocale}
      formatters={{
        formatMonthDropdown: (date) => new Intl.DateTimeFormat(localeTag, { month: 'long' }).format(date),
        formatYearDropdown: (date) => String(date.getFullYear()),
        formatCaption: (date) =>
          localeTag.startsWith('ru')
            ? formatMonthYearRu(date)
            : new Intl.DateTimeFormat(localeTag, { month: 'long', year: 'numeric' }).format(date),
        ...formatters,
      }}
      classNames={{
        root: cn('w-fit', defaultClassNames.root),
        months: cn('flex gap-4 flex-col md:flex-row relative', defaultClassNames.months),
        month: cn('flex flex-col w-full gap-12', defaultClassNames.month),
        nav: cn(
          // Верхняя панель с навигацией и заголовком
          'flex items-center gap-1 w-full absolute top-0 inset-x-0 justify-between border-b border-fill-secondary pb-6',
          defaultClassNames.nav,
        ),
        button_previous: cn(
          buttonVariants({ variant: buttonVariant }),
          // Кнопки навигации — круглые «пилюли» на вторичном заполнении
          'size-8 rounded-full bg-fill-secondary hover:bg-hover-secondary text-text-tertiary aria-disabled:opacity-50 p-0 select-none border-0',
          defaultClassNames.button_previous,
        ),
        button_next: cn(
          buttonVariants({ variant: buttonVariant }),
          'size-8 rounded-full bg-fill-secondary hover:bg-hover-secondary text-text-tertiary aria-disabled:opacity-50 p-0 select-none border-0',
          defaultClassNames.button_next,
        ),
        month_caption: cn(
          // Центрируем заголовок месяца, усиливаем размер как на макете
          'flex justify-center h-(--cell-size) items-center w-full px-5 text-text-tertiary [&>span]:font-semibold [&>span]:text-xl',
          // Разделитель под заголовком месяца
          // 'after:mt-3 after:block after:h-px after:w-full after:bg-primary',
          // 'border-b border-border',
          defaultClassNames.month_caption,
        ),
        dropdowns: cn(
          'w-full flex items-center text-sm font-medium justify-center h-(--cell-size) gap-1.5',
          defaultClassNames.dropdowns,
        ),
        dropdown_root: cn(
          'relative has-focus:border-ring border border-input shadow-xs has-focus:ring-ring/50 has-focus:ring-[3px] rounded-md',
          defaultClassNames.dropdown_root,
        ),
        dropdown: cn('absolute bg-popover inset-0 opacity-0', defaultClassNames.dropdown),
        caption_label: cn(
          'select-none font-medium',
          captionLayout === 'label'
            ? 'text-sm'
            : 'rounded-md pl-2 pr-1 flex items-center gap-1 text-sm h-8 [&>svg]:text-muted-foreground [&>svg]:size-3.5',
          defaultClassNames.caption_label,
        ),
        table: 'w-full border-collapse',
        weekdays: cn('flex gap-[1rem]', defaultClassNames.weekdays),
        weekday: cn(
          // Пилюли для заголовков дней недели
          'text-text-secondary bg-fill-secondary rounded-full flex-1 font-medium text-xs select-none size-8 flex items-center justify-center',
          defaultClassNames.weekday,
        ),
        week: cn('flex w-full mt-4 gap-[1rem]', defaultClassNames.week),
        week_number_header: cn('select-none w-(--cell-size)', defaultClassNames.week_number_header),
        week_number: cn('text-[0.8rem] select-none text-muted-foreground', defaultClassNames.week_number),
        // day: cn(
        //   'relative w-full h-full p-0 text-center [&:last-child[data-selected=true]_button]:rounded-r-md group/day aspect-square select-none',
        //   props.showWeekNumber
        //     ? '[&:nth-child(2)[data-selected=true]_button]:rounded-l-md'
        //     : '[&:first-child[data-selected=true]_button]:rounded-l-md',
        //   defaultClassNames.day,
        // ),
        // range_start: cn('rounded-l-md bg-accent', defaultClassNames.range_start),
        // range_middle: cn('rounded-none', defaultClassNames.range_middle),
        // range_end: cn('rounded-r-md bg-accent', defaultClassNames.range_end),
        // today: cn(
        //   'bg-accent text-accent-foreground rounded-md data-[selected=true]:rounded-none',
        //   defaultClassNames.today,
        // ),
        // outside: cn(
        //   'text-text-secondary opacity-60 aria-selected:text-muted-foreground',
        //   defaultClassNames.outside,
        // ),
        // disabled: cn('text-muted-foreground opacity-50', defaultClassNames.disabled),
        // hidden: cn('invisible', defaultClassNames.hidden),
        // ...classNames,
      }}
      components={{
        Root: ({ className, rootRef, ...props }) => {
          return <div data-slot="calendar" ref={rootRef} className={cn(className)} {...props} />;
        },
        Button: CalendarNavButton,
        Chevron: ({ className, orientation, ...props }) => {
          if (orientation === 'left') {
            return <ChevronLeftIcon className={cn('size-4', className)} {...props} />;
          }

          if (orientation === 'right') {
            return <ChevronRightIcon className={cn('size-4', className)} {...props} />;
          }

          return <ChevronDownIcon className={cn('size-4', className)} {...props} />;
        },
        DayButton: CalendarDayButton,
        WeekNumber: ({ children, ...props }) => {
          return (
            <td {...props}>
              <div className="flex size-(--cell-size) items-center justify-center text-center">
                {children}
              </div>
            </td>
          );
        },
        ...components,
      }}
      {...props}
    />
  );
}

function CalendarDayButton({
  className,
  day,
  modifiers,
  type = 'button',
  ...props
}: React.ComponentProps<typeof DayButton>) {
  const defaultClassNames = getDefaultClassNames();

  const ref = React.useRef<HTMLButtonElement>(null);
  React.useEffect(() => {
    if (modifiers.focused) {
      ref.current?.focus();
    }
  }, [modifiers.focused]);

  return (
    <Button
      ref={ref}
      type={type}
      variant="ghost"
      size="icon"
      onClick={(event) => {
        if (process.env.NODE_ENV !== 'production') {
          // eslint-disable-next-line no-console
          console.log('[Calendar] day click', { date: day.date, defaultPrevented: event.defaultPrevented });
        }
        props.onClick?.(event);
      }}
      onPointerDownCapture={(event) => {
        if (process.env.NODE_ENV !== 'production') {
          // eslint-disable-next-line no-console
          console.log('[Calendar] day pointer down', {
            date: day.date,
            defaultPrevented: event.defaultPrevented,
          });
        }
        props.onPointerDownCapture?.(event);
      }}
      onPointerUp={(event) => {
        if (process.env.NODE_ENV !== 'production') {
          // eslint-disable-next-line no-console
          console.log('[Calendar] day pointer up', {
            date: day.date,
            defaultPrevented: event.defaultPrevented,
          });
        }
        props.onPointerUp?.(event);
      }}
      onMouseUp={(event) => {
        if (process.env.NODE_ENV !== 'production') {
          // eslint-disable-next-line no-console
          console.log('[Calendar] day mouse up', {
            date: day.date,
            defaultPrevented: event.defaultPrevented,
          });
        }
        props.onMouseUp?.(event);
      }}
      // ISO, чтобы можно было безопасно парсить дату вне DayPicker
      data-day={day.date.toISOString()}
      data-selected-single={
        modifiers.selected && !modifiers.range_start && !modifiers.range_end && !modifiers.range_middle
      }
      data-range-start={modifiers.range_start}
      data-range-end={modifiers.range_end}
      data-range-middle={modifiers.range_middle}
      className={cn(
        // Цвета ячеек: дефолт — терциарный текст, hover — лёгкая подсветка, selected — синий круг с контрастным текстом
        'data-[selected-single=true]:rounded-full data-[selected-single=true]:bg-primary data-[selected-single=true]:text-on-primary',
        'data-[range-middle=true]:bg-fill-tertiary data-[range-middle=true]:text-text-tertiary',
        'data-[range-start=true]:bg-primary data-[range-start=true]:text-on-primary',
        'data-[range-end=true]:bg-primary data-[range-end=true]:text-on-primary',
        'group-data-[focused=true]/day:border-ring group-data-[focused=true]/day:ring-ring/50',
        'flex aspect-square size-auto w-full min-w-(--cell-size) flex-col gap-1 bg-transparent font-normal text-text-tertiary leading-none hover:bg-hover-primary hover:text-text-tertiary',
        modifiers.outside && !modifiers.selected && 'text-text-secondary opacity-50 hover:bg-transparent',
        'group-data-[focused=true]/day:relative group-data-[focused=true]/day:z-10 group-data-[focused=true]/day:ring-[3px]',
        'data-[range-end=true]:rounded-md data-[range-middle=true]:rounded-none data-[range-start=true]:rounded-md data-[range-end=true]:rounded-r-md data-[range-start=true]:rounded-l-md',
        '[&>span]:text-sm [&>span]:opacity-100',
        defaultClassNames.day,
        className,
      )}
      {...props}
    />
  );
}

export { Calendar, CalendarDayButton };
