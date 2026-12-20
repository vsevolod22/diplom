import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { ComponentProps } from 'react';
import type { UseFormRegisterReturn } from 'react-hook-form';
import { afterEach, expect, it, vi } from 'vitest';
import { ScanCreateChecksSection } from './ScanCreateChecksSection';

type SectionProps = ComponentProps<typeof ScanCreateChecksSection>;

function registration(): UseFormRegisterReturn<'checks'> {
  return { name: 'checks', onChange: vi.fn(), onBlur: vi.fn(), ref: vi.fn() };
}

const checkRegistrations = {
  secret: registration(),
  sbom: registration(),
  vuln: registration(),
  config: registration(),
};

function renderSection(overrides: Partial<SectionProps> = {}) {
  const onCheckSetChange = vi.fn();
  const props: SectionProps = {
    busy: false,
    errors: {},
    localSelected: false,
    localCheckSets: [],
    canonicalSelected: ['secret'],
    checkRegistrations,
    savedCheckTemplate: null,
    savedCheckTemplateFailed: false,
    onRetrySaveCheckTemplate: vi.fn(),
    onSaveCheckTemplate: vi.fn(),
    onClearCheckTemplate: vi.fn(),
    onCheckSetChange,
    onNext: vi.fn(),
    ...overrides,
  };
  render(<ScanCreateChecksSection {...props} />);

  return { onCheckSetChange, props };
}

afterEach(cleanup);

it('applies every ready-made check set without launching anything', () => {
  const { onCheckSetChange } = renderSection();

  fireEvent.click(screen.getByRole('button', { name: 'Всё' }));
  expect(onCheckSetChange).toHaveBeenLastCalledWith(['secret', 'sbom', 'vuln', 'config']);
  fireEvent.click(screen.getByRole('button', { name: 'Состав+CVE' }));
  expect(onCheckSetChange).toHaveBeenLastCalledWith(['sbom', 'vuln']);
  fireEvent.click(screen.getByRole('button', { name: 'Секреты+USER' }));
  expect(onCheckSetChange).toHaveBeenLastCalledWith(['secret', 'config']);
  expect(onCheckSetChange).toHaveBeenCalledTimes(3);
  expect(screen.queryByRole('button', { name: /Запустить проверку/ })).toBeNull();
});

it('keeps the active set and consent untouched when the same preset is pressed again', () => {
  const { onCheckSetChange } = renderSection({ canonicalSelected: ['secret', 'config'] });

  const active = screen.getByRole('button', { name: 'Секреты+USER' });
  expect(active).toHaveAttribute('aria-pressed', 'true');
  fireEvent.click(active);
  expect(onCheckSetChange).not.toHaveBeenCalled();
});

it('never offers a ready-made set outside the exact profile allowed by the image', () => {
  renderSection({
    localSelected: true,
    localCheckSets: [['sbom', 'vuln']],
    canonicalSelected: ['sbom', 'vuln'],
    checkRegistrations: null,
    savedCheckTemplate: ['secret', 'config'],
  });

  expect(screen.getByRole('button', { name: 'Состав+CVE' })).toHaveAttribute('aria-pressed', 'true');
  expect(screen.queryByRole('button', { name: 'Всё' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Секреты+USER' })).toBeNull();
  expect(screen.queryByRole('button', { name: /^Мой/ })).toBeNull();
  expect(screen.getByRole('radio', { name: 'Состав пакетов (SBOM) + Уязвимости' })).toBeChecked();
});

it('saves the current set, reuses the saved template and removes it', () => {
  const { props } = renderSection({ canonicalSelected: ['vuln'] });

  fireEvent.click(screen.getByRole('button', { name: 'Сохранить как мой' }));
  expect(props.onSaveCheckTemplate).toHaveBeenCalledOnce();
  expect(screen.queryByRole('button', { name: 'Удалить' })).toBeNull();

  cleanup();
  const saved = renderSection({ canonicalSelected: ['vuln'], savedCheckTemplate: ['sbom', 'vuln'] });
  const savedTemplate = screen.getByRole('button', { name: 'Мой: Состав пакетов (SBOM) + Уязвимости' });
  expect(savedTemplate).toHaveAttribute('aria-pressed', 'false');
  fireEvent.click(savedTemplate);
  expect(saved.onCheckSetChange).toHaveBeenCalledWith(['sbom', 'vuln']);

  fireEvent.click(screen.getByRole('button', { name: 'Удалить' }));
  expect(saved.props.onClearCheckTemplate).not.toHaveBeenCalled();
  expect(screen.getByRole('alertdialog')).toHaveTextContent('Состав пакетов (SBOM) + Уязвимости');
  fireEvent.click(screen.getByRole('button', { name: 'Удалить набор' }));
  expect(saved.props.onClearCheckTemplate).toHaveBeenCalledOnce();
});

it('allows cancelling replacement in demo and names both sets before changing anything', () => {
  const { props } = renderSection({
    demo: true,
    canonicalSelected: ['vuln'],
    savedCheckTemplate: ['secret'],
  });
  fireEvent.click(screen.getByText('Сохранить только в демо'));
  expect(screen.getByRole('alertdialog')).toHaveTextContent(/Поиск секретов.*Уязвимости/);
  fireEvent.click(screen.getByText('Отмена'));
  expect(props.onSaveCheckTemplate).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('Сохранить только в демо'));
  fireEvent.click(screen.getByText('Заменить набор'));
  expect(props.onSaveCheckTemplate).toHaveBeenCalledOnce();
});

it('disables saving when there is nothing to save and confirms an already saved set', () => {
  renderSection({ canonicalSelected: [] });

  expect(screen.getByRole('button', { name: 'Сохранить как мой' })).toBeDisabled();

  cleanup();
  renderSection({ canonicalSelected: ['secret'], savedCheckTemplate: ['secret'] });
  expect(screen.getByRole('button', { name: 'Набор сохранён' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Мой: Поиск секретов' })).toHaveAttribute('aria-pressed', 'true');
});
