import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { HomePage } from '@/pages/home/HomePage';
import { SiteLayout } from '@/widgets/layout/SiteLayout';

describe('HomePage', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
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
        <SiteLayout>
          <HomePage />
        </SiteLayout>
      </MemoryRouter>,
    );
  }

  it('renders the restored title and hero actions without an initial reveal', () => {
    renderHome();
    const title = screen.getByRole('heading', { level: 1, name: /СВОЙ ОБРАЗ.*ДО ЗАПУСКА/i });
    expect(title).toHaveTextContent(/ПРОВЕРЬТЕ.*СВОЙ ОБРАЗ.*ДО ЗАПУСКА/i);
    expect(title).not.toHaveAttribute('style');
    const hero = within(screen.getByRole('region', { name: /СВОЙ ОБРАЗ.*ДО ЗАПУСКА/i }));
    const scan = hero.getByRole('link', { name: 'Проверить образ' });
    expect(scan).toHaveAttribute('href', '/scans/new');
    expect(scan.closest('.home__hero-bottom')).not.toHaveAttribute('style');
    expect(hero.getByRole('link', { name: 'Пример отчёта' })).toHaveAttribute('href', '/demo/scans/partial-demo');
    expect(hero.queryByText(/Запуск — после/)).not.toBeInTheDocument();

    const footer = screen.getByRole('contentinfo');
    expect(footer).toHaveTextContent('OCI / VISION');
    expect(within(footer).queryByRole('paragraph')).not.toBeInTheDocument();
    expect(within(footer).getByRole('link', { name: 'Главная' })).toHaveAttribute('aria-current', 'page');
    expect(within(footer).getByRole('link', { name: 'Примеры проверок' })).toHaveAttribute('href', '/demo/scans');
  });

  it('uses a short two-sentence lead and mounts the FAQ near the closing action', () => {
    renderHome();
    const hero = within(screen.getByRole('region', { name: /СВОЙ ОБРАЗ.*ДО ЗАПУСКА/i }));
    expect(hero.getByText(/Укажите образ с тегом или дайджестом\.\s*В отчёте увидите уязвимые пакеты, возможные секреты и пропущенные проверки\./)).toBeVisible();
    const faq = within(screen.getByRole('region', { name: 'Вопросы о проверке' }));
    expect(faq.getByText('Как поделиться результатами?')).toBeVisible();
    expect(faq.getByText('Как сравнить две сборки?')).toBeVisible();
    expect(faq.getByText(/Проверка коммитов GitHub отключена/)).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Проверка до сборки' })).not.toBeInTheDocument();
  });

  it('shows Docker Hub and GitHub together in the first screen when GitHub scanning is enabled', () => {
    vi.stubEnv('VITE_GITHUB_SCAN_ENABLED', 'true');
    renderHome();
    const hero = within(screen.getByRole('region', { name: /СВОЙ ОБРАЗ.*ДО ЗАПУСКА/i }));
    expect(hero.getByText(/публичный образ Docker Hub или ссылку на коммит GitHub/)).toBeVisible();
    expect(hero.getByRole('link', { name: 'Проверить коммит GitHub' })).toHaveAttribute('href', '/scans/github');
    const example = within(screen.getByRole('region', { name: 'Проверка до сборки' }));
    expect(example.getByText('Пример · compose.yaml')).toBeVisible();
    expect(example.getByRole('mark')).toHaveTextContent('privileged: true');
    expect(example.getByRole('link', { name: 'Проверить коммит' })).toHaveAttribute('href', '/scans/github');
    const faq = within(screen.getByRole('region', { name: 'Вопросы о проверке' }));
    expect(faq.getByText(/Укажите ссылку на коммит публичного репозитория/)).toBeInTheDocument();
  });

  it('keeps the same ordered destinations in the hero and closing actions', () => {
    renderHome();
    const hero = screen.getByRole('region', { name: /СВОЙ ОБРАЗ.*ДО ЗАПУСКА/i });
    const outro = screen.getByRole('region', { name: /НАЧНИТЕ.*ПРОВЕРКУ/i });
    const expected = [
      ['Проверить образ', '/scans/new'],
      ['Пример отчёта', '/demo/scans/partial-demo'],
    ];
    for (const section of [hero, outro]) {
      const links = within(section).getAllByRole('link').slice(0, 2);
      for (const [index, [name, path]] of expected.entries()) {
        expect(links[index]).toHaveAccessibleName(name);
        expect(links[index]).toHaveAttribute('href', path);
      }
    }
  });

  it('keeps the explorer tabs interactive without duplicating setup guidance', async () => {
    const user = userEvent.setup();
    const { container } = renderHome();
    const diagram = container.querySelector('.layer-model');
    expect(diagram).toHaveAttribute('data-mode', 'image');
    expect(screen.queryByText('Поддерживаемые образы')).not.toBeInTheDocument();
    expect(screen.queryByText(/ИИ-разбор необязателен/)).not.toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: 'Секреты' }));
    expect(screen.getByRole('tabpanel', { name: 'Секреты' })).toHaveTextContent(
      'Как ключ попадает в образ?',
    );
    expect(screen.getByRole('tabpanel', { name: 'Секреты' })).toHaveTextContent(/COPY \. \..*\.env/);
    expect(screen.getAllByRole('tabpanel')).toHaveLength(1);
    expect(screen.getByRole('tabpanel', { name: 'Секреты' })).toHaveAccessibleDescription(
      'Схема: возможный секрет',
    );
    expect(container.querySelector('.layer-model')).toBe(diagram);
    expect(diagram).toHaveAttribute('data-mode', 'secrets');
  });

  it('renders a decorative hero beam and four information groups without introducing a button', () => {
    setReducedMotion(false);
    const { container } = renderHome();
    expect(container.querySelector('.home__hero-scan')).toHaveAttribute('aria-hidden', 'true');
    const ribbon = container.querySelector('.home__ticker');
    expect(ribbon).toHaveAttribute('aria-hidden', 'true');
    const groups = ribbon?.querySelectorAll('.home__marquee-item');
    expect(groups).toHaveLength(4);
    groups?.forEach((group) => {
      expect(group).toHaveTextContent('ПУБЛИЧНЫЙ ОБРАЗ');
      expect(group).toHaveTextContent('ПОИСК СЕКРЕТОВ');
    });
    expect(screen.queryByRole('button', { name: /автопрокрутк/i })).not.toBeInTheDocument();
  });

  it('shows the original illustration and ribbon without scroll tracks when reduced motion is requested', () => {
    setReducedMotion(true);
    const { container } = renderHome();
    expect(container.querySelector('.home__hero-beam')).not.toBeInTheDocument();
    expect(container.querySelector('.home__visual-shift')).not.toHaveAttribute('style');
    expect(container.querySelector('.home__visual-intro')).not.toBeInTheDocument();
    expect(container.querySelector('.home__stack-sweep')).not.toBeInTheDocument();
    expect(container.querySelector('.home__report-exposure-track')).not.toBeInTheDocument();
    expect(container.querySelector('.home__lens-aperture-track')).not.toBeInTheDocument();
    expect(container.querySelector('.home__lens-aperture')).toBeInTheDocument();
    const ribbon = container.querySelector('.home__ticker');
    expect(ribbon).toHaveTextContent('ПУБЛИЧНЫЙ ОБРАЗ');
    expect(ribbon).not.toHaveTextContent('ПОИСК СЕКРЕТОВ');
    expect(ribbon?.querySelector('.home__ticker-swap')).not.toBeInTheDocument();
  });

  it('shows a manual next-steps rail in reduced motion', () => {
    setReducedMotion(true);
    renderHome();

    const steps = within(screen.getByRole('region', { name: /^после проверки$/i }));
    expect(steps.getAllByRole('listitem')).toHaveLength(3);
    expect(steps.getByRole('button', { name: 'Предыдущий шаг' })).toHaveAttribute('aria-disabled', 'true');
    expect(steps.getByRole('button', { name: 'Следующий шаг' })).toHaveAttribute('aria-disabled', 'false');
  });

  it('lets readers compare a possible finding, coverage gaps, and image identity in the demo excerpt', async () => {
    const user = userEvent.setup();
    renderHome();
    const guide = within(screen.getByRole('region', { name: 'КАК ЧИТАТЬ ОТЧЁТ.' }));
    const finding = guide.getByRole('button', { name: /Что нашли.*1 возможный секрет/ });
    const coverage = guide.getByRole('button', { name: /Что не удалось проверить.*2 проверки без результата/ });
    const target = guide.getByRole('button', { name: /Какую сборку проверяли.*Только тег/ });
    expect(finding).toHaveAttribute('aria-expanded', 'true');
    expect(coverage).toHaveAttribute('aria-expanded', 'false');
    expect(target).toHaveAttribute('aria-expanded', 'false');
    expect(guide.getByText('alpine:latest')).toBeVisible();
    expect(guide.getByRole('link', { name: 'Открыть отчёт' })).toHaveAttribute('href', '/demo/scans/partial-demo');
    expect(guide.getByRole('link', { name: 'К находке' })).toHaveAttribute(
      'href', '/demo/scans/partial-demo#scan-report-secrets',
    );
    await user.click(coverage);
    expect(finding).toHaveAttribute('aria-expanded', 'true');
    expect(coverage).toHaveAttribute('aria-expanded', 'true');
    expect(guide.getByText(/«Не проверено» не значит, что находок нет/)).toBeVisible();
    expect(guide.getByRole('link', { name: 'К покрытию проверки' })).toHaveAttribute(
      'href', '/demo/scans/partial-demo#report-coverage-heading',
    );
    await user.click(target);
    expect(guide.getByText(/нет подтверждённых дайджеста и платформы/)).toBeVisible();
    await user.click(coverage);
    expect(guide.queryByRole('link', { name: 'К покрытию проверки' })).not.toBeInTheDocument();
  });
});
