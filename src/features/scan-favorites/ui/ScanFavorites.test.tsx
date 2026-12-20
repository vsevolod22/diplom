import '@testing-library/jest-dom/vitest';
import { QueryClient } from '@tanstack/react-query';
import { transitionScanSession } from '@/shared/api/auth/scanSession';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { ScanFavoriteButton } from '@/features/scan-favorites/ui/ScanFavoriteButton/ScanFavoriteButton';
import { ScanFavoritesList } from '@/features/scan-favorites/ui/ScanFavoritesList/ScanFavoritesList';
import { SCAN_FAVORITES_LIMIT, type ScanFavorite } from '@/features/scan-favorites/scanFavorites';
import { workspacePreferenceStorageKey } from '@/shared/hooks/useWorkspacePreference';
import { ScanListRows } from '@/pages/scans/list/ScanListRows/ScanListRows';

const uuid = (index: number) => `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`;

const first: ScanFavorite = { id: uuid(1), kind: 'docker' };
const second: ScanFavorite = { id: uuid(2), kind: 'github' };
const liveKey = workspacePreferenceStorageKey('favorites', false, 'favorites-owner');
const demoKey = workspacePreferenceStorageKey('favorites', true);

function seed(demo: boolean, favorites: readonly ScanFavorite[]) {
  window.localStorage.setItem(workspacePreferenceStorageKey('favorites', demo), JSON.stringify(favorites));
}

function renderInRouter(ui: ReactNode) {
  return render(<MemoryRouter>{ui}</MemoryRouter>);
}

beforeEach(() => {
  transitionScanSession('favorites-owner', new QueryClient());
  window.localStorage.clear();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('ScanFavoritesList', () => {
  it('marks a missing active favorite as unconfirmed until a new snapshot confirms its result', () => {
    seed(false, [first]);
    const row = { source: 'image', target: 'library/busybox', scanId: first.id, state: 'running' } as const;
    const { rerender } = renderInRouter(<ScanFavoritesList demo={false} scans={[row]} />);
    expect(screen.getByRole('link')).toHaveTextContent('Выполняется');
    rerender(
      <MemoryRouter>
        <ScanFavoritesList demo={false} scans={[]} />
      </MemoryRouter>,
    );
    expect(screen.getByRole('link')).toHaveTextContent('Статус не подтверждён');
    expect(screen.getByRole('link')).not.toHaveTextContent('Выполняется');
    rerender(
      <MemoryRouter>
        <ScanFavoritesList demo={false} scans={[{ ...row, state: 'partial' }]} />
      </MemoryRouter>,
    );
    expect(screen.getByRole('link')).toHaveTextContent('Частичный результат');
  });

  it('does not apply the second click on a removed favorite to its replacement', () => {
    seed(false, [first, second]);
    renderInRouter(<ScanFavoritesList demo={false} />);
    const [a, b] = screen.getAllByRole('button');
    fireEvent.click(a, { clientX: 120, clientY: 210, detail: 1 });
    fireEvent.click(b, { clientX: 120, clientY: 210, detail: 2 });
    expect(JSON.parse(window.localStorage.getItem(liveKey)!)).toEqual([second]);
    fireEvent.click(b, { detail: 0 });
    expect(screen.getByRole('status')).toHaveTextContent('В избранном пока пусто');
  });

  it('merges an unsaved addition with another tab’s removal without writing until retry', () => {
    seed(false, [first]);
    renderInRouter(
      <>
        <ScanFavoritesList demo={false} />
        <ScanFavoriteButton scanId={second.id} kind="github" demo={false} label="owner/repo" />
      </>,
    );
    const write = vi.spyOn(Storage.prototype, 'setItem').mockImplementationOnce(() => {
      throw new DOMException('Full', 'QuotaExceededError');
    });
    fireEvent.click(screen.getByRole('button', { name: /Добавить в избранное/ }));
    seed(false, []);
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: liveKey, newValue: '[]' }));
    });
    expect(screen.getByRole('link')).toHaveAttribute('href', `/scans/github/${second.id}`);
    expect(write).toHaveBeenCalledTimes(2);
    fireEvent.click(screen.getByRole('button', { name: 'Повторить сохранение' }));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(JSON.parse(window.localStorage.getItem(liveKey)!)).toEqual([second]);
  });

  it('keeps an unsaved removal when another tab adds a different favorite', () => {
    seed(false, [first]);
    renderInRouter(<ScanFavoritesList demo={false} />);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementationOnce(() => {
      throw new DOMException('Full', 'QuotaExceededError');
    });
    fireEvent.click(screen.getByRole('button', { name: /Удалить из избранного/ }));
    seed(false, [second, first]);
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: liveKey }));
    });
    expect(screen.getByRole('link')).toHaveAttribute('href', `/scans/github/${second.id}`);
    expect(JSON.parse(window.localStorage.getItem(liveKey)!)).toEqual([second, first]);
    fireEvent.click(screen.getByRole('button', { name: 'Повторить сохранение' }));
    expect(JSON.parse(window.localStorage.getItem(liveKey)!)).toEqual([second]);
  });

  it('does not reapply a pending favorite to another login, even for the same owner', () => {
    renderInRouter(
      <>
        <ScanFavoritesList demo={false} />
        <ScanFavoriteButton scanId={second.id} kind="github" demo={false} label="owner/repo" />
      </>,
    );
    vi.spyOn(Storage.prototype, 'setItem').mockImplementationOnce(() => {
      throw new DOMException('Full', 'QuotaExceededError');
    });
    fireEvent.click(screen.getByRole('button', { name: /Добавить в избранное/ }));
    expect(screen.getByRole('alert')).toBeVisible();
    act(() => transitionScanSession('favorites-owner', new QueryClient(), true));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.getByRole('button', { name: /Добавить в избранное/ })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
  });

  it('shows direct internal links for stored favorites that are not on the current page', () => {
    seed(false, [first, second]);
    renderInRouter(<ScanFavoritesList demo={false} />);

    expect(screen.getByRole('heading', { name: /Избранное/ })).toBeInTheDocument();
    const docker = screen.getByRole('link', { name: `Открыть проверку Docker, ID ${first.id}` });
    const github = screen.getByRole('link', { name: `Открыть проверку GitHub, ID ${second.id}` });
    expect(docker).toHaveAttribute('href', `/scans/${first.id}`);
    expect(github).toHaveAttribute('href', `/scans/github/${second.id}`);
  });

  it('keeps demo favorites separate and uses demo paths', () => {
    seed(true, [{ id: 'partial-demo', kind: 'docker' }]);
    renderInRouter(
      <>
        <ScanFavoritesList demo={false} />
        <ScanFavoritesList demo />
      </>,
    );

    expect(screen.getAllByRole('link')).toHaveLength(1);
    expect(screen.getByRole('link', { name: /ID partial-demo/ })).toHaveAttribute(
      'href',
      '/demo/scans/partial-demo',
    );
  });

  it('removes an item and keeps focus on the next favorite', () => {
    seed(false, [first, second]);
    renderInRouter(<ScanFavoritesList demo={false} />);

    const removeFirst = screen.getByRole('button', {
      name: `Удалить из избранного: Docker, ID ${first.id}`,
    });
    removeFirst.focus();
    fireEvent.click(removeFirst);

    expect(screen.queryByRole('link', { name: `Открыть проверку Docker, ID ${first.id}` })).toBeNull();
    const next = screen.getByRole('link', { name: `Открыть проверку GitHub, ID ${second.id}` });
    expect(next).toHaveFocus();
    expect(JSON.parse(window.localStorage.getItem(liveKey) ?? 'null')).toEqual([second]);
  });

  it('moves focus to a status note after removing the last favorite', () => {
    seed(false, [first]);
    renderInRouter(<ScanFavoritesList demo={false} />);

    const remove = screen.getByRole('button', {
      name: `Удалить из избранного: Docker, ID ${first.id}`,
    });
    remove.focus();
    fireEvent.click(remove);

    const status = screen.getByRole('status');
    expect(status).toHaveTextContent('В избранном пока пусто');
    expect(status).toHaveFocus();
    expect(JSON.parse(window.localStorage.getItem(liveKey) ?? 'null')).toEqual([]);
  });

  it('keeps a rejected favorite change in tab memory, explains it and retries after recovery', () => {
    seed(false, [first]);
    const originalSetItem = Storage.prototype.setItem;
    let blocked = true;
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (
      this: Storage,
      key: string,
      value: string,
    ) {
      if (blocked && key === liveKey) {
        throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
      }

      return originalSetItem.call(this, key, value);
    });

    renderInRouter(
      <>
        <ScanFavoritesList demo={false} />
        <ScanFavoriteButton scanId={second.id} kind="github" demo={false} label="owner/repo · sha" />
      </>,
    );
    const star = screen.getByRole('button', { name: /Добавить в избранное: GitHub/ });
    fireEvent.click(star);

    expect(star).toHaveAttribute('aria-pressed', 'true');
    expect(star).toHaveAttribute('title', 'Убрать из избранного (не сохранено в браузере)');
    expect(
      screen.getByRole('link', { name: `Открыть проверку GitHub, ID ${second.id}` }),
    ).toBeInTheDocument();
    const warning = screen.getByRole('alert');
    expect(warning).toHaveTextContent('Не удалось сохранить избранное в браузере.');
    expect(warning).not.toHaveTextContent('до перезагрузки');
    expect(screen.queryByText(/^Сохранено 2 из/)).toBeNull();
    expect(JSON.parse(window.localStorage.getItem(liveKey) ?? 'null')).toEqual([first]);

    blocked = false;
    fireEvent.click(screen.getByRole('button', { name: 'Повторить сохранение' }));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(JSON.parse(window.localStorage.getItem(liveKey) ?? 'null')).toEqual([second, first]);
    expect(screen.getByRole('heading', { name: /Избранное/ })).toHaveTextContent('Сохранено 2 из 50');
  });

  it('keeps a rejected last-favorite removal visible until retry persists the clear', () => {
    seed(false, [first]);
    const originalSetItem = Storage.prototype.setItem;
    let blocked = true;
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (
      this: Storage,
      key: string,
      value: string,
    ) {
      if (blocked && key === liveKey) {
        throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
      }

      return originalSetItem.call(this, key, value);
    });

    renderInRouter(<ScanFavoritesList demo={false} />);
    const remove = screen.getByRole('button', {
      name: `Удалить из избранного: Docker, ID ${first.id}`,
    });
    remove.focus();
    fireEvent.click(remove);

    expect(screen.getByRole('status')).toHaveTextContent('В избранном пока пусто');
    expect(screen.getByRole('status')).toHaveFocus();
    expect(screen.getByRole('alert')).toHaveTextContent('Не удалось сохранить избранное в браузере.');
    expect(screen.queryByRole('link', { name: `Открыть проверку Docker, ID ${first.id}` })).toBeNull();
    expect(JSON.parse(window.localStorage.getItem(liveKey) ?? 'null')).toEqual([first]);

    blocked = false;
    fireEvent.click(screen.getByRole('button', { name: 'Повторить сохранение' }));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(JSON.parse(window.localStorage.getItem(liveKey) ?? 'null')).toEqual([]);
  });
});

describe('ScanFavoriteButton and list rows', () => {
  it('renders the star outside the row link and persists only id and kind', () => {
    const scanId = uuid(7);
    const targetLabel = 'registry.example/private/team/app:latest';
    renderInRouter(
      <ScanListRows
        scans={[{ scanId, state: 'completed', targetLabel }]}
        pending={false}
        demo={false}
        stateId="state"
        rowRef={() => undefined}
      />,
    );

    const link = screen.getByRole('link');
    const star = screen.getByRole('button', { name: /Добавить в избранное: Docker/ });
    expect(link).not.toContainElement(star);
    expect(star).toHaveAttribute('aria-pressed', 'false');

    fireEvent.click(star);
    expect(star).toHaveAttribute('aria-pressed', 'true');
    expect(star).toHaveAccessibleName(`Убрать из избранного: Docker, ${targetLabel}, ID ${scanId}`);

    const raw = window.localStorage.getItem(liveKey);
    expect(JSON.parse(raw ?? 'null')).toEqual([{ id: scanId, kind: 'docker' }]);
    expect(raw).not.toContain('registry.example');
    expect(raw).not.toContain('targetLabel');

    fireEvent.click(star);
    expect(star).toHaveAttribute('aria-pressed', 'false');
    expect(JSON.parse(window.localStorage.getItem(liveKey) ?? 'null')).toEqual([]);
  });

  it('does not offer a star for an unverified scan id', () => {
    renderInRouter(
      <ScanListRows
        scans={[{ scanId: 'not a verified id', state: 'completed', targetLabel: 'image' }]}
        pending={false}
        demo={false}
        stateId="state"
        rowRef={() => undefined}
      />,
    );

    expect(screen.queryByRole('button', { name: /избранное/ })).toBeNull();
  });

  it('uses a separate demo storage slot', () => {
    renderInRouter(
      <ScanListRows
        scans={[{ scanId: 'partial-demo', state: 'partial', targetLabel: 'alpine:3.21' }]}
        pending={false}
        demo
        stateId="state"
        rowRef={() => undefined}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /Добавить в избранное/ }));
    expect(JSON.parse(window.localStorage.getItem(demoKey) ?? 'null')).toEqual([
      { id: 'partial-demo', kind: 'docker' },
    ]);
    expect(window.localStorage.getItem(liveKey)).toBeNull();
  });

  it('stores GitHub as the favorite kind', () => {
    const scanId = uuid(8);
    render(<ScanFavoriteButton scanId={scanId} kind="github" demo={false} label="owner/repo · sha" />);

    fireEvent.click(screen.getByRole('button', { name: /Добавить в избранное: GitHub/ }));
    expect(JSON.parse(window.localStorage.getItem(liveKey) ?? 'null')).toEqual([
      { id: scanId, kind: 'github' },
    ]);
  });

  it('stops click propagation from the star', () => {
    const parentClick = vi.fn();
    render(
      <div onClick={parentClick}>
        <ScanFavoriteButton scanId={uuid(9)} kind="docker" demo={false} label="alpine" />
      </div>,
    );

    fireEvent.click(screen.getByRole('button', { name: /Добавить в избранное/ }));
    expect(parentClick).not.toHaveBeenCalled();
  });

  it('refuses to add beyond the limit without hiding the control', () => {
    const favorites = Array.from({ length: SCAN_FAVORITES_LIMIT }, (_, index) => ({
      id: uuid(index + 10),
      kind: 'docker' as const,
    }));
    seed(false, favorites);
    const extraId = uuid(9999);
    render(<ScanFavoriteButton scanId={extraId} kind="docker" demo={false} label="extra image" />);

    const star = screen.getByRole('button', { name: /Добавить в избранное/ });
    expect(star).toHaveAttribute('aria-disabled', 'true');
    expect(star).toHaveAttribute('aria-pressed', 'false');

    fireEvent.click(star);
    expect(JSON.parse(window.localStorage.getItem(liveKey) ?? 'null')).toHaveLength(SCAN_FAVORITES_LIMIT);
    expect(window.localStorage.getItem(liveKey)).not.toContain(extraId);
  });
});
