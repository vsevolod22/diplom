import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { HomeImageWorkspace } from '@/pages/home/ui/HomeImageWorkspace/HomeImageWorkspace';

afterEach(cleanup);

const disclaimer = 'Иллюстрация, не результат проверки';

function getWorkspace() {
  return within(screen.getByRole('region', { name: 'Предпросмотр отчёта об образе' }));
}

describe('HomeImageWorkspace', () => {
  it('starts with the fictional target and does not create a nested tabpanel', () => {
    const { container } = render(<HomeImageWorkspace />);
    const workspace = getWorkspace();
    const controls = within(workspace.getByRole('group', { name: 'Разделы примера отчёта' }));
    const output = workspace.getByRole('status');

    expect(controls.getAllByRole('button')).toHaveLength(3);
    expect(controls.getByRole('button', { name: 'Цель', pressed: true })).toHaveAttribute(
      'aria-controls',
      output.id,
    );
    expect(controls.getAllByRole('button', { pressed: false })).toHaveLength(2);
    expect(output).toHaveTextContent('linux/amd64');
    expect(workspace.getByText('relay-demo:1.4.2')).toBeVisible();
    expect(workspace.getByText(disclaimer)).toBeVisible();
    expect(workspace.queryByRole('tabpanel')).not.toBeInTheDocument();
    expect(container.querySelector('canvas')).not.toBeInTheDocument();
  });

  it('selects only on activation and updates the same output for click, Enter and Space', async () => {
    const user = userEvent.setup();
    render(<HomeImageWorkspace />);
    const workspace = getWorkspace();
    const output = workspace.getByRole('status');
    const target = workspace.getByRole('button', { name: 'Цель' });
    const packages = workspace.getByRole('button', { name: 'Пакеты' });
    const coverage = workspace.getByRole('button', { name: 'Покрытие' });

    await user.tab();
    expect(target).toHaveFocus();
    await user.tab();
    expect(packages).toHaveFocus();
    expect(target).toHaveAttribute('aria-pressed', 'true');
    expect(output).toHaveTextContent('linux/amd64');

    await user.keyboard('{Enter}');
    expect(packages).toHaveFocus();
    expect(workspace.getAllByRole('button', { pressed: true })).toEqual([packages]);
    expect(output).toHaveTextContent('libnova');
    expect(output).toHaveTextContent('2.3.0');
    expect(output).not.toHaveTextContent('linux/amd64');

    await user.tab();
    expect(coverage).toHaveFocus();
    await user.keyboard(' ');
    expect(coverage).toHaveFocus();
    expect(workspace.getAllByRole('button', { pressed: true })).toEqual([coverage]);
    expect(output).toHaveTextContent('Секреты');
    expect(output).toHaveTextContent('Вне примера');
    expect(workspace.getByText(disclaimer)).toBeVisible();

    await user.click(target);
    expect(workspace.getAllByRole('button', { pressed: true })).toEqual([target]);
    expect(workspace.getByRole('status')).toBe(output);
    expect(output).toHaveTextContent('linux/amd64');
  });
});
