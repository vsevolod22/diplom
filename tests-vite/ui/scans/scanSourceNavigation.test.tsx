import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';

import { ScanSourceNavigation } from '@/pages/scans/ScanSourceNavigation/ScanSourceNavigation';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('switches scan sources via keyboard-accessible links without requesting scan data', async () => {
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  const user = userEvent.setup();

  render(
    <MemoryRouter initialEntries={['/scans/new']}>
      <Routes>
        <Route path="/scans/new" element={<ScanSourceNavigation source="image" />} />
        <Route path="/scans/github" element={<ScanSourceNavigation source="github" />} />
      </Routes>
    </MemoryRouter>,
  );

  const navigation = within(screen.getByRole('navigation', { name: 'Источник проверки' }));
  const imageLink = navigation.getByRole('link', { name: 'Docker Hub', current: 'page' });
  const githubLink = navigation.getByRole('link', { name: 'Проверить коммит GitHub', current: false });
  expect(imageLink).toHaveAttribute('href', '/scans/new');
  expect(imageLink).toHaveAccessibleDescription('Образ контейнера');
  expect(githubLink).toHaveAttribute('href', '/scans/github');
  expect(githubLink).toHaveTextContent('Коммит репозитория');

  await user.tab();
  expect(imageLink).toHaveFocus();
  await user.tab();
  expect(githubLink).toHaveFocus();
  await user.hover(githubLink);
  expect(imageLink).toHaveAttribute('aria-current', 'page');
  await user.keyboard('{Enter}');
  expect(screen.getByRole('link', { name: 'Проверить коммит GitHub', current: 'page' })).toBeVisible();
  await user.click(screen.getByRole('link', { name: 'Docker Hub', current: false }));
  expect(screen.getByRole('link', { name: 'Docker Hub', current: 'page' })).toBeVisible();
  expect(fetch).not.toHaveBeenCalled();
});
