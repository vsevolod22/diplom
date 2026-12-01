import { Button } from '../Button/Button';
import { cn } from '@/shared/utils';

export interface SegmentedTabItem<T extends string = string> {
  label: string;
  value: T;
}

interface SegmentedTabsProps<T extends string = string> {
  activeValue: T;
  items: readonly SegmentedTabItem<T>[];
  onValueChange: (value: T) => void;
  className?: string;
  triggerClassName?: string;
  activeTriggerClassName?: string;
  inactiveTriggerClassName?: string;
}

const segmentedTabsContainerClassName =
  'flex w-full items-center justify-start gap-1.5 rounded-xl bg-fill-secondary p-[5px] md:inline-flex md:w-auto md:rounded-[10px] md:outline md:outline-1 md:outline-fill-quaternary md:outline-offset-[-1px]';

const segmentedTabsTriggerClassName =
  'h-8 flex-1 min-w-[140px] rounded-lg px-3 py-1.5 md:h-7 md:flex-initial md:min-w-0 md:px-5 md:py-px';

const segmentedTabsActiveTriggerClassName = 'bg-fill-tertiary text-text-quaternary';
const segmentedTabsInactiveTriggerClassName = 'text-text-tertiary hover:bg-fill-tertiary/50';

export const SegmentedTabs = <T extends string,>({
  activeValue,
  items,
  onValueChange,
  className,
  triggerClassName,
  activeTriggerClassName,
  inactiveTriggerClassName,
}: SegmentedTabsProps<T>) => {
  return (
    <div className={cn(segmentedTabsContainerClassName, className)}>
      {items.map((item) => {
        const isActive = item.value === activeValue;

        return (
          <Button
            key={item.value}
            type="button"
            aria-pressed={isActive}
            onClick={() => onValueChange(item.value)}
            variant="ghost"
            className={cn(
              segmentedTabsTriggerClassName,
              isActive ? segmentedTabsActiveTriggerClassName : segmentedTabsInactiveTriggerClassName,
              triggerClassName,
              isActive ? activeTriggerClassName : inactiveTriggerClassName,
            )}
          >
            <span className="font-inter font-medium text-sm leading-tight md:text-base md:leading-normal">
              {item.label}
            </span>
          </Button>
        );
      })}
    </div>
  );
};
