import { useLayoutEffect, useRef } from 'react';
import { useWorkspacePreference } from '@/shared/hooks/useWorkspacePreference';
import { repositoryFromReference } from '../../model/imageSelection';
import type { ScanImageDiscoveryProps } from '../../model/viewTypes';

const recentLimit = 5;
const hubPrefix = 'registry-1.docker.io/';
const emptyRecent: readonly string[] = [];

function isPublicHubRepository(name: string) {
  return name.length > 0 && repositoryFromReference(`${hubPrefix}${name}:latest`) === name;
}

function parseRecentRepositories(raw: unknown): readonly string[] {
  if (!Array.isArray(raw)) {
    return emptyRecent;
  }

  const repositories: string[] = [];
  for (const value of raw) {
    if (typeof value !== 'string' || repositories.includes(value) || !isPublicHubRepository(value)) {
      continue;
    }

    repositories.push(value);

    if (repositories.length === recentLimit) {
      break;
    }
  }

  return repositories.length ? repositories : emptyRecent;
}

function rememberRepository(current: readonly string[], name: string) {
  return [name, ...current.filter((item) => item !== name)].slice(0, recentLimit);
}

export function useRecentRepositories(demo: boolean) {
  const [recent, setRecent] = useWorkspacePreference(
    'recent-images',
    demo,
    emptyRecent,
    parseRecentRepositories,
  );

  function remember(name: string) {
    if (!isPublicHubRepository(name)) {
      return;
    }

    setRecent((current) => rememberRepository(current, name));
  }

  return { recent, setRecent, remember, isPublicHubRepository };
}

export function useRecentControls(
  { recent, setRecent }: ReturnType<typeof useRecentRepositories>,
  pickerInput: ScanImageDiscoveryProps['pickerInput'],
) {
  const recentBox = useRef<HTMLDivElement>(null);
  const pendingRecentFocus = useRef<{ index: number } | 'input' | null>(null);

  useLayoutEffect(() => {
    const pending = pendingRecentFocus.current;

    if (!pending) {
      return;
    }

    pendingRecentFocus.current = null;

    if (pending === 'input' || !recentBox.current) {
      pickerInput.current?.focus({ preventScroll: true });

      return;
    }

    const buttons = recentBox.current.querySelectorAll<HTMLButtonElement>('.sid__recent-remove');
    const target = buttons[Math.min(pending.index, buttons.length - 1)];
    (target ?? pickerInput.current)?.focus({ preventScroll: true });
  }, [pickerInput, recent]);

  function removeRecent(name: string) {
    const index = recent.indexOf(name);

    if (index < 0) {
      return;
    }

    pendingRecentFocus.current = { index };
    setRecent((current) => current.filter((item) => item !== name));
  }

  function clearRecent() {
    pendingRecentFocus.current = 'input';
    setRecent(emptyRecent);
  }

  return { recentBox, recent, removeRecent, clearRecent };
}
