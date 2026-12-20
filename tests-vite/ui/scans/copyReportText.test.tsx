import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { toast } from 'sonner';
import { afterEach, expect, it, vi } from 'vitest';
import { CopyReportText } from '@/shared/ui/actions/CopyReportText';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it('shows a refusal toast without manual copy text when the clipboard is denied', async () => {
  const user = userEvent.setup();
  const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('Denied'));
  const notify = vi.spyOn(toast, 'error');
  const text = 'Охват проверки · сохранённый отчёт\nDigest: sha256:demo';
  render(<CopyReportText label="Скопировать охват проверки" getText={() => text} />);

  const button = screen.getByRole('button', { name: 'Скопировать охват проверки' });
  expect(button).toHaveClass('copy-report-text__button');
  await user.click(button);
  expect(writeText).toHaveBeenCalledWith(text);
  await waitFor(() =>
    expect(notify).toHaveBeenCalledWith('Не удалось скопировать: браузер запретил доступ к буферу обмена.', {
      closeButton: true,
    }),
  );
  expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  expect(screen.queryByText(/ручного копирования|Ctrl\+C|⌘\+C|вручную/)).not.toBeInTheDocument();
  expect(screen.queryByText('Текст скопирован.')).not.toBeInTheDocument();
});

it('keeps the copied status without a manual fallback when the clipboard write succeeds', async () => {
  const user = userEvent.setup();
  const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
  render(<CopyReportText label="Скопировать охват проверки" getText={() => 'text'} />);

  await user.click(screen.getByRole('button', { name: 'Скопировать охват проверки' }));
  expect(writeText).toHaveBeenCalledWith('text');
  expect(await screen.findByText('Текст скопирован.')).toBeVisible();
  expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
});
