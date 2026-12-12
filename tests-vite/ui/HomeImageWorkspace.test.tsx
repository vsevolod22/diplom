import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { HomeImageWorkspace } from '@/pages/home/ui/HomeImageWorkspace/HomeImageWorkspace';

afterEach(cleanup);

const disclaimer = 'Вымышленный пример, не результат проверки';

function getWorkspace() {
  return within(screen.getByRole('region', { name: 'Схема примера отчёта об образе' }));
}

describe('HomeImageWorkspace', () => {
  it('starts with the fictional target and does not create a nested tabpanel', () => {
    const { container } = render(<HomeImageWorkspace />);
    const workspace = getWorkspace();
    const controls = within(workspace.getByRole('group', { name: 'Разделы схемы отчёта' }));
    const output = workspace.getByRole('status');

    expect(controls.getAllByRole('button')).toHaveLength(3);
    expect(controls.getByRole('button', { name: 'Что проверяли', pressed: true })).toHaveAttribute(
      'aria-controls',
      output.id,
    );
    expect(controls.getAllByRole('button', { pressed: false })).toHaveLength(2);
    expect(output).toHaveTextContent('только тег');
    expect(workspace.getAllByText('alpine:latest')).toHaveLength(2);
    expect(workspace.getByText(disclaimer)).toBeVisible();
    expect(workspace.queryByRole('tabpanel')).not.toBeInTheDocument();
    expect(container.querySelector('canvas')).not.toBeInTheDocument();
  });

  it('selects only on activation and updates the same output for click, Enter and Space', async () => {
    const user = userEvent.setup();
    render(<HomeImageWorkspace />);
    const workspace = getWorkspace();
    const output = workspace.getByRole('status');
    const target = workspace.getByRole('button', { name: 'Что проверяли' });
    const findings = workspace.getByRole('button', { name: 'Что нашли' });
    const coverage = workspace.getByRole('button', { name: 'Что не вышло' });

    await user.tab();
    expect(target).toHaveFocus();
    await user.tab();
    expect(findings).toHaveFocus();
    expect(target).toHaveAttribute('aria-pressed', 'true');
    expect(output).toHaveTextContent('только тег');

    await user.keyboard('{Enter}');
    expect(findings).toHaveFocus();
    expect(workspace.getAllByRole('button', { pressed: true })).toEqual([findings]);
    expect(output).toHaveTextContent('1 совпадение');
    expect(output).toHaveTextContent('скрыто');
    expect(output).not.toHaveTextContent('только тег');

    await user.tab();
    expect(coverage).toHaveFocus();
    await user.keyboard(' ');
    expect(coverage).toHaveFocus();
    expect(workspace.getAllByRole('button', { pressed: true })).toEqual([coverage]);
    expect(output).toHaveTextContent('Уязвимости');
    expect(output).toHaveTextContent('сбой');
    expect(workspace.getByText(disclaimer)).toBeVisible();

    await user.click(target);
    expect(workspace.getAllByRole('button', { pressed: true })).toEqual([target]);
    expect(workspace.getByRole('status')).toBe(output);
    expect(output).toHaveTextContent('только тег');
  });
});
