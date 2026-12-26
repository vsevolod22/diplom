import type { Ref } from 'react';
import { Box, Check, Tag } from 'lucide-react';
import { ListboxMotion } from '@/shared/ui/fields/ListboxMotion';
import type { Option } from '../discoveryOptions';
import { listId, optionId } from '../useDiscoveryNavigation';

function repositoryMeta(name: string) {
  const separator = name.indexOf('/');
  const owner = separator > 0 ? name.slice(0, separator) : 'Docker Hub';

  return owner === 'library' ? 'Официальный образ' : owner;
}

type DiscoveryResultsProps = {
  list: Ref<HTMLUListElement>;
  expanded: boolean;
  activeIndex: number;
  label: string;
  options: Option[];
  imageReference: string;
  requestedReference: string | null;
  choose: (option: Option) => void;
};

export function DiscoveryResults({
  list,
  expanded,
  activeIndex,
  label,
  options,
  imageReference,
  requestedReference,
  choose,
}: DiscoveryResultsProps) {
  return (
    <ListboxMotion
      open={expanded}
      ref={list}
      id={listId}
      className="sid__list"
      role="listbox"
      aria-label={label}
      tabIndex={-1}
    >
      {options.map((option, index) => {
        const selected = !!option.target && option.id === imageReference;
        const exact = option.id === requestedReference;
        const badge = exact || option.target ? null : repositoryMeta(option.label);
        const OptionIcon = option.target ? Tag : Box;

        return (
          <li
            key={option.id}
            id={optionId(index)}
            role="option"
            aria-selected={selected}
            className="sid__option"
            data-exact={exact ? 'true' : undefined}
            data-highlighted={index === activeIndex || undefined}
            data-selected={selected || undefined}
            title={option.label}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => choose(option)}
          >
            <span className="sid__option-icon" aria-hidden="true">
              <OptionIcon size={15} />
            </span>
            <span className="sid__option-text">
              <span className="sid__option-name">{option.label}</span>
              {badge ? (
                <span className="sid__option-meta" aria-hidden="true">
                  <span className="sid__option-badge">{badge}</span>
                </span>
              ) : null}
            </span>
            {selected ? (
              <span className="sid__option-check" aria-hidden="true">
                <Check size={16} />
                <span className="sid__option-check-label">Выбрано</span>
              </span>
            ) : null}
          </li>
        );
      })}
    </ListboxMotion>
  );
}
