import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { toast } from 'sonner';
import { ScanReleaseVerification } from '@/features/release-verification';
import { unavailableScanTransport } from '@/shared/api/scans/fixtureScanTransport';
import type { ScanSummary } from '@/shared/api/scans/scanTransport';

const digest = `sha256:${'a'.repeat(64)}`;
const image = (name: string) => `registry-1.docker.io/test/${name}@${digest}`;
const saved = (name: string, platform = 'linux/amd64'): ScanSummary => ({
  scanId: name,
  state: 'completed',
  targetLabel: image(name),
  digest,
  platform,
});
const action = /Ссылки для повторной проверки/;
const field = 'Образы и платформы для повторной проверки';
const copyButton = () => screen.getByRole('button', { name: 'Скопировать список' });
const copyStatus = () =>
  within(screen.getByRole('form', { name: 'Сверка образов релиза' })).getByRole('status');

function verifier(scans: ScanSummary[]) {
  return (
    <MemoryRouter>
      <QueryClientProvider client={new QueryClient()}>
        <ScanReleaseVerification
          scans={scans}
          complete={false}
          transport={unavailableScanTransport}
          scope={['fixture']}
        />
      </QueryClientProvider>
    </MemoryRouter>
  );
}

function submit(value: string) {
  fireEvent.change(screen.getByLabelText('Образы и платформы'), { target: { value } });
  fireEvent.click(screen.getByRole('button', { name: 'Сверить' }));
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it('copies distinct unmatched pairs in input order and accepts them back in the verifier', async () => {
  const user = userEvent.setup();
  render(verifier([saved('exact'), saved('multi')]));
  fireEvent.click(screen.getByText('Сверить образы релиза'));
  submit(
    [
      `${image('missing')}\tlinux/amd64`,
      `${image('exact')} linux/amd64`,
      `${image('multi')} linux/amd64`,
      `${image('multi')} linux/arm64`,
      `${image('invalid')} bad`,
      `${image('missing')} linux/arm64`,
      `${image('missing')}   linux/amd64`,
    ].join('\n'),
  );
  const disclosure = screen.getByText(action);
  expect(disclosure).toHaveTextContent('(3)');
  await user.click(disclosure);
  const output = screen.getByRole('textbox', { name: field });
  const expected = [
    `${image('missing')} linux/amd64`,
    `${image('multi')} linux/arm64`,
    `${image('missing')} linux/arm64`,
  ];
  expect(output).toHaveValue(expected.join('\n'));
  await user.click(copyButton());
  expect(copyStatus()).toHaveTextContent('Список скопирован.');
  expect(await navigator.clipboard.readText()).toBe(expected.join('\n'));
  const input = screen.getByRole('textbox', { name: 'Образы и платформы' });
  await user.clear(input);
  await user.paste();
  await user.click(screen.getByRole('button', { name: 'Сверить' }));
  const rows = within(screen.getByRole('list', { name: 'Результаты сверки образов' })).getAllByRole(
    'listitem',
  );
  expect(rows).toHaveLength(expected.length);
  expected.forEach((pair, index) => expect(within(rows[index]).getByText(pair)).toBeVisible());
  expect(input).not.toHaveAttribute('aria-invalid');
});

it('keeps a manually copyable list after clipboard denial', async () => {
  const user = userEvent.setup();
  const showError = vi.spyOn(toast, 'error');
  vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValueOnce(new Error('Permission denied'));
  render(verifier([]));
  fireEvent.click(screen.getByText('Сверить образы релиза'));
  const pair = `${image('worker')} linux/arm/v7`;
  submit(pair);
  await user.click(screen.getByText(action));
  await user.click(copyButton());
  expect(showError).toHaveBeenCalledWith('Не удалось скопировать. Скопируйте список вручную.', {
    id: 'scan-release-copy-list',
  });
  expect(copyStatus()).toBeEmptyDOMElement();
  expect(copyButton()).toHaveFocus();
  const output = screen.getByRole('textbox', { name: field });
  expect(output).toHaveAttribute('readonly');
  await user.click(output);
  await user.keyboard('{Control>}a{/Control}');
  expect((await user.copy())?.getData('text/plain')).toBe(pair);
});

it('ignores a late clipboard result after history changes, and copies the new list', async () => {
  const user = userEvent.setup();
  let finish!: () => void;
  const oldWrite = new Promise<void>((resolve) => {
    finish = resolve;
  });
  const write = vi.spyOn(navigator.clipboard, 'writeText').mockReturnValueOnce(oldWrite);
  const view = render(verifier([]));
  fireEvent.click(screen.getByText('Сверить образы релиза'));
  const remaining = `${image('multi')} linux/arm64`;
  submit(`${image('multi')} linux/amd64\n${remaining}`);
  await user.click(screen.getByText(action));
  await user.click(copyButton());
  expect(copyButton()).toHaveAttribute('aria-disabled', 'true');
  await user.keyboard('{Enter}');
  expect(write).toHaveBeenCalledTimes(1);
  view.rerender(verifier([saved('multi')]));
  expect(copyButton()).toHaveFocus();
  await act(async () => {
    finish();
    await oldWrite;
  });
  expect(copyStatus()).toBeEmptyDOMElement();
  await user.keyboard('{Enter}');
  expect(write).toHaveBeenLastCalledWith(remaining);
  expect(copyStatus()).toHaveTextContent('Список скопирован.');
  view.rerender(verifier([]));
  expect(copyStatus()).toBeEmptyDOMElement();
});

it('recomputes links when visible history changes and clears them on input edit', () => {
  const view = render(verifier([]));
  fireEvent.click(screen.getByText('Сверить образы релиза'));
  submit(`${image('first')} linux/amd64\n${image('second')} linux/amd64`);
  fireEvent.click(screen.getByText(action));
  view.rerender(verifier([saved('first')]));
  expect(screen.getByRole('textbox', { name: field })).toHaveValue(`${image('second')} linux/amd64`);
  view.rerender(verifier([saved('first'), saved('second')]));
  expect(screen.queryByText(action)).not.toBeInTheDocument();
  submit(`${image('third')} linux/amd64`);
  expect(screen.getByText(action)).toBeVisible();
  fireEvent.change(screen.getByLabelText('Образы и платформы'), { target: { value: '' } });
  expect(screen.queryByText(action)).not.toBeInTheDocument();
  expect(screen.queryByLabelText(field)).not.toBeInTheDocument();
});
