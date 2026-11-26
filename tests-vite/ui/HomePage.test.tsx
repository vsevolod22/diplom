import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { HomePage } from '@/pages/home/HomePage';

describe('HomePage', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  function renderHome() {
    render(
      <MemoryRouter>
        <HomePage />
      </MemoryRouter>,
    );
  }

  it('renders the project heading', () => {
    renderHome();
    expect(screen.getByRole('heading', { level: 1, name: /ОБРАЗ.*БЕЗОПАСНО/i })).toBeInTheDocument();
  });

  it('explains coverage, image and package versions, and finding sources', () => {
    renderHome();
    const guide = within(screen.getByRole('region', { name: 'КАК ЧИТАТЬ ОТЧЁТ.' }));
    const rows = within(guide.getByRole('list')).getAllByRole('listitem');
    expect(rows).toHaveLength(3);
    expect(rows[0]).toHaveTextContent('«Не проверено» не означает «находок нет».');
    expect(rows[1]).toHaveTextContent(/дайджест образа и платформа.*если её указал источник/);
    expect(rows[2]).toHaveTextContent(/данными источников, если они доступны.*известные расхождения/);
    expect(guide.getByText(/частичный результат на вымышленных данных/)).toBeInTheDocument();
    expect(guide.getByRole('link', { name: 'Открыть демо-отчёт' })).toHaveAttribute(
      'href',
      '/demo/scans/partial-demo',
    );
  });
});
