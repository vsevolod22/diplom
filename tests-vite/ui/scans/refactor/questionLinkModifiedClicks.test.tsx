import '@testing-library/jest-dom/vitest';
import { QueryClient } from '@tanstack/react-query';
import { cleanup, createEvent, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { useReportNavigation } from '@/pages/scans/detail/useReportNavigation';

function Harness() {
  const navigation = useReportNavigation({
    navigate: vi.fn(),
    demo: false,
    live: null,
    queryClient: new QueryClient(),
    scanId: 'question-link-scan',
    snapshot: undefined,
    snapshotGuard: { accessFailure: null, retainable: true },
    showSnapshot: true,
    staleSnapshot: false,
    tabbedReport: false,
    showSummary: false,
    showChat: true,
  });

  return (
    <a href="#scan-report-chat" onClick={navigation.handleChatLink}>
      Задать вопрос
    </a>
  );
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it.each([
  { label: 'Cmd', init: { metaKey: true } },
  { label: 'Ctrl', init: { ctrlKey: true } },
  { label: 'Shift', init: { shiftKey: true } },
  { label: 'Alt', init: { altKey: true } },
  { label: 'middle button', init: { button: 1 } },
])('preserves the native link action for $label clicks', ({ init }) => {
  render(
    <MemoryRouter>
      <Harness />
    </MemoryRouter>,
  );
  const link = screen.getByRole('link', { name: 'Задать вопрос' });
  const event = createEvent.click(link, init);
  fireEvent(link, event);
  expect(event.defaultPrevented).toBe(false);
});

it('keeps intercepting a plain left click to open the in-page chat', () => {
  render(
    <MemoryRouter>
      <Harness />
    </MemoryRouter>,
  );
  const link = screen.getByRole('link', { name: 'Задать вопрос' });
  const event = createEvent.click(link);
  fireEvent(link, event);
  expect(event.defaultPrevented).toBe(true);
});
