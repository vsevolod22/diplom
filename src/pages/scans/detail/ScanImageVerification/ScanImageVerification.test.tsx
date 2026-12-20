import '@testing-library/jest-dom/vitest';
import { QueryClient } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it } from 'vitest';
import { transitionScanSession } from '@/shared/api/auth/scanSession';
import { compareDemoIds, compareDemoStatus } from '@/shared/api/scans/scanComparisonFixture';
import { ScanImageVerification } from './ScanImageVerification';

const status = { ...compareDemoStatus(compareDemoIds.a), platform: 'linux/amd64' };
const client = new QueryClient();
afterEach(() => {
  cleanup();
  transitionScanSession(null, client, true);
});

function mount(report = status) {
  const view = render(
    <MemoryRouter>
      <ScanImageVerification status={report} />
    </MemoryRouter>,
  );
  fireEvent.click(screen.getByText('Сверить образ'));
  const reference = screen.getByLabelText(/Ссылка на манифест/);
  const platform = screen.getByLabelText('Платформа');
  const submit = () => fireEvent.click(screen.getByText('Сверить'));

  return { reference, platform, submit, unmount: view.unmount };
}

it('keeps a single explanation at the invalid field and distinguishes platform case from a missing slash', () => {
  const { reference, platform, submit } = mount();
  fireEvent.change(reference, { target: { value: 'nginx:latest' } });
  fireEvent.change(platform, { target: { value: 'linux/amd64' } });
  submit();
  expect(reference).toHaveFocus();
  expect(screen.getByRole('alert')).toHaveTextContent('SHA-256');
  expect(screen.queryByText(/Проверьте отмеченные поля/)).toBeNull();
  fireEvent.change(reference, { target: { value: status.imageReference } });
  fireEvent.change(platform, { target: { value: 'linux/AMD64' } });
  submit();
  expect(platform).toHaveFocus();
  expect(screen.getByRole('alert')).toHaveTextContent('строчные буквы');
  fireEvent.change(platform, { target: { value: 'linux' } });
  expect(screen.getByRole('alert')).toHaveTextContent('через «/»');
});

it('restores a comparison only for its own build and session and clears stale results on change', () => {
  const first = mount();
  fireEvent.change(first.reference, { target: { value: status.imageReference } });
  fireEvent.change(first.platform, { target: { value: 'linux/arm64' } });
  first.submit();
  first.unmount();
  const other = mount({ ...status, platform: 'linux/arm64' });
  expect(other.reference).toHaveValue('');
  other.unmount();
  const back = mount();
  expect(back.reference).toHaveValue(status.imageReference);
  expect(back.platform).toHaveValue('linux/arm64');
  expect(screen.getByRole('status')).toHaveTextContent('Различаются: платформа');
  fireEvent.change(back.platform, { target: { value: 'linux/amd64' } });
  expect(screen.getByRole('status')).toBeEmptyDOMElement();
  back.unmount();
  transitionScanSession(null, client, true);
  expect(mount().reference).toHaveValue('');
});
