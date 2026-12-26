import { useCallback, useLayoutEffect, useState } from 'react';
import { useErrorToast } from '@/shared/ui/feedback/useErrorToast';
import type { ScanImageDiscoveryProps } from '../../model/viewTypes';
import { DiscoveryActions } from './DiscoveryActions/DiscoveryActions';
import { DiscoveryField } from './DiscoveryField/DiscoveryField';
import { DiscoveryPlaceholder } from './DiscoveryPlaceholder/DiscoveryPlaceholder';
import { DiscoveryResults } from './DiscoveryResults/DiscoveryResults';
import { RecentRepositories } from './RecentRepositories/RecentRepositories';
import { discoveryOptions, type Option } from './discoveryOptions';
import { discoveryState } from './discoveryState';
import { useDiscoveryActionFocus } from './useDiscoveryActionFocus';
import { useDiscoveryBoundary } from './useDiscoveryBoundary';
import { useDiscoveryNavigation } from './useDiscoveryNavigation';
import { useRecentControls, useRecentRepositories } from './useRecentRepositories';
import './scan-image-discovery.css';

export function ScanImageDiscovery(props: ScanImageDiscoveryProps & { onOpenManual?: () => void }) {
  const { demo, busy, repository, search, returnRepository, pickerInput, changeDiscovery, selectTarget } =
    props;
  const [open, setOpen] = useState(false);
  const [highlight, setHighlight] = useState<string | null>(returnRepository ?? null);
  const [chosen, setChosen] = useState<Option | null>(null);
  const history = useRecentRepositories(demo);
  const results = discoveryOptions(props, chosen);
  const { options, selectedTag, exactOption, isDigest, searchingTags, catalog, label, requestedReference } =
    results;
  const { field, actions, expanded, recentVisible, showPlaceholder, error } = discoveryState(
    props,
    results,
    open,
    history.recent.length > 0,
  );
  const { disabled, loading } = field;
  useErrorToast(error);

  const close = useCallback(() => {
    setOpen(false);
    setHighlight(null);
  }, []);

  const boundary = useDiscoveryBoundary(open, close, pickerInput);
  const actionFocus = useDiscoveryActionFocus(pickerInput, disabled);

  // Pasting can position the caret before the input reserves space for the spinner.
  useLayoutEffect(() => {
    const input = pickerInput.current;

    if (loading && input && input === document.activeElement && input.selectionStart === input.value.length) {
      input.scrollLeft = input.scrollWidth;
    }
  }, [loading, pickerInput]);

  const recentControls = useRecentControls(history, pickerInput);
  const { list, activeIndex, handleKey } = useDiscoveryNavigation({
    open,
    expanded,
    disabled,
    highlight,
    options,
    enterOption: selectedTag ? null : exactOption,
    choose,
    close,
    setOpen,
    setHighlight,
  });

  function choose(option: Option) {
    if (disabled) {
      return;
    }

    if (option.target) {
      pickerInput.current?.focus({ preventScroll: true });
      setChosen(option);
      selectTarget(option.target);
    } else {
      history.remember(option.id);
      changeDiscovery(option.id, '', true);
    }

    close();
  }

  function repeatRecent(name: string) {
    if (disabled || !history.isPublicHubRepository(name)) {
      return;
    }

    choose({ id: name, label: name });
  }

  function changeQuery(value: string) {
    setChosen(null);
    setOpen(true);
    setHighlight(null);
    changeDiscovery(repository, value);
  }

  function openMenu() {
    setOpen(true);
  }

  return (
    <div
      {...boundary}
      className="scan-image-discovery sid"
      role="group"
      aria-label={
        isDigest ? 'Точная сборка образа' : searchingTags ? 'Выбор версии образа' : 'Выбор репозитория'
      }
      data-mode={repository ? 'tags' : 'repositories'}
    >
      <DiscoveryField
        field={field}
        demo={demo}
        busy={busy}
        repository={repository}
        pickerInput={pickerInput}
        open={open}
        expanded={expanded}
        activeIndex={activeIndex}
        onBack={() => changeDiscovery(null, search, true)}
        onOpen={openMenu}
        onChange={changeQuery}
        handleKey={handleKey}
      />
      {recentVisible ? <RecentRepositories {...recentControls} repeatRecent={repeatRecent} /> : null}
      {showPlaceholder ? (
        <DiscoveryPlaceholder key={loading ? 'loading' : 'hint'} loading={loading} repository={repository} />
      ) : null}
      <DiscoveryResults
        list={list}
        expanded={expanded}
        activeIndex={activeIndex}
        label={searchingTags && !repository ? `Теги репозитория ${catalog.repository}` : label}
        options={options}
        imageReference={props.imageReference}
        requestedReference={requestedReference}
        choose={choose}
      />
      <DiscoveryActions
        actions={actions}
        {...actionFocus}
        onOpen={openMenu}
        nextCursor={props.nextCursor}
        onMore={props.onMore}
        onRestart={props.onRestart}
        onOpenManual={props.onOpenManual}
      />
    </div>
  );
}
