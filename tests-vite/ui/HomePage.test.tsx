import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { HomePage } from '@/pages/home/HomePage';

describe('HomePage', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  function setReducedMotion(matches: boolean) {
    vi.stubGlobal('matchMedia', () => ({
      matches,
      addEventListener() {},
      removeEventListener() {},
      addListener() {},
    }));
  }

  function renderHome() {
    return render(
      <MemoryRouter>
        <HomePage />
      </MemoryRouter>,
    );
  }

  it('renders the restored title and hero actions without an initial reveal', () => {
    renderHome();
    const title = screen.getByRole('heading', { level: 1, name: /ОБРАЗ.*БЕЗОПАСНО/i });
    expect(title).toHaveTextContent(/ОБРАЗ.*НЕ ЗНАЧИТ.*БЕЗОПАСНО/i);
    expect(title).not.toHaveAttribute('style');
    const hero = within(screen.getByRole('region', { name: /ОБРАЗ.*БЕЗОПАСНО/i }));
    const scan = hero.getByRole('link', { name: 'Проверить образ' });
    expect(scan).toHaveAttribute('href', '/scans/new');
    expect(scan.closest('.home__hero-bottom')).not.toHaveAttribute('style');
    expect(hero.getByRole('link', { name: 'Пример отчёта' })).toHaveAttribute('href', '/demo/scans/partial-demo');
    expect(hero.getByRole('link', { name: 'входа' })).toHaveAttribute('href', '/login');
  });

  it('keeps the original approach disclosure and interactive explorer tabs', async () => {
    const user = userEvent.setup();
    renderHome();
    await user.click(screen.getByText('Поддерживаемые образы'));
    expect(screen.getByText(/Публичные образы Docker Hub для Linux amd64/)).toBeVisible();
    await user.click(screen.getByRole('tab', { name: 'Секреты' }));
    expect(screen.getByRole('tabpanel', { name: 'Секреты' })).toHaveTextContent(
      'Секретам не место в образе.',
    );
  });

  it('renders a decorative hero beam and four slogan groups without introducing a button', () => {
    setReducedMotion(false);
    const { container } = renderHome();
    expect(container.querySelector('.home__hero-scan')).toHaveAttribute('aria-hidden', 'true');
    const ribbon = container.querySelector('.home__ticker');
    expect(ribbon).toHaveAttribute('aria-hidden', 'true');
    const groups = ribbon?.querySelectorAll('.home__marquee-item');
    expect(groups).toHaveLength(4);
    groups?.forEach((group) => {
      expect(group).toHaveTextContent('KNOW YOUR IMAGE');
      expect(group).toHaveTextContent('LOOK UNDER THE TAG');
    });
    expect(screen.queryByRole('button', { name: /автопрокрутк/i })).not.toBeInTheDocument();
  });

  it('shows the original illustration and ribbon without scroll tracks when reduced motion is requested', () => {
    setReducedMotion(true);
    const { container } = renderHome();
    expect(container.querySelector('.home__hero-beam')).not.toBeInTheDocument();
    expect(container.querySelector('.home__visual-shift')).not.toHaveAttribute('style');
    expect(container.querySelector('.home__visual-intro')).not.toBeInTheDocument();
    const ribbon = container.querySelector('.home__ticker');
    expect(ribbon).toHaveTextContent('KNOW YOUR IMAGE');
    expect(ribbon).not.toHaveTextContent('LOOK UNDER THE TAG');
    expect(ribbon?.querySelector('.home__ticker-swap')).not.toBeInTheDocument();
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
