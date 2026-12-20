import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { pinnedExample } from '@/features/scan-create/scanCreateSchema';
import { ScanCreatePage } from '@/pages/scans/ScanCreatePage';
import { lookupExampleDigest, OLDER_IMAGE_PRESETS } from '@/features/scan-create/model/imageSelection';

function manualInput() {
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  vi.stubGlobal('fetch', vi.fn());
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <ScanCreatePage demo />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  fireEvent.click(screen.getByText('Указать адрес вручную'));

  return screen.getByRole('textbox', { name: 'Адрес образа в Docker Hub' });
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('requires a single known repository, not a matching tag or the first of several images', () => {
  const hash = 'a'.repeat(64);
  const repo = 'registry-1.docker.io/library/';
  const alpine = { reference: `${repo}alpine@sha256:${hash}` };
  const node = { reference: `${repo}node@sha256:${hash}` };
  const tagged = { reference: `${repo}node:${hash}` };
  expect(lookupExampleDigest(hash, [tagged])).toEqual({
    message: expect.stringMatching(/не найден среди примеров/),
  });
  expect(lookupExampleDigest(hash, [alpine, node])).toEqual({
    message: expect.stringMatching(/нескольких образов/),
  });
  expect(lookupExampleDigest(`  ${hash.toUpperCase()}  `, [tagged, alpine])).toEqual({ target: alpine });
});

it.each([OLDER_IMAGE_PRESETS[0], pinnedExample])(
  'selects only the known pinned reference on explicit application: $label',
  async ({ reference }) => {
    const input = manualInput();
    const digest = reference.split('@')[1];
    expect(screen.queryByRole('checkbox', { name: /Подтверждаю/ })).toBeNull();
    fireEvent.change(input, { target: { value: digest } });
    fireEvent.blur(input);
    expect(input).toHaveValue(digest);

    if (reference === pinnedExample.reference) {
      fireEvent.keyDown(input, { key: 'Enter' });
    } else {
      fireEvent.click(screen.getByRole('button', { name: 'Использовать адрес' }));
    }

    expect(await screen.findByText(reference, { selector: 'dd' })).toBeVisible();
    expect(input).toHaveValue(reference);
    expect(fetch).not.toHaveBeenCalled();
  },
);

it('leaves a bare hash unchanged on blur and IME Enter until explicitly applied', async () => {
  const input = manualInput();
  const reference = OLDER_IMAGE_PRESETS[0].reference;
  const hash = reference.split('@sha256:')[1];
  fireEvent.change(input, { target: { value: hash } });
  fireEvent.blur(input);
  expect(input).toHaveValue(hash);
  for (const composition of [{ isComposing: true }, { keyCode: 229 }]) {
    expect(fireEvent.keyDown(input, { key: 'Enter', ...composition })).toBe(true);
    expect(input).toHaveValue(hash);
  }
  expect(fireEvent.keyDown(input, { key: 'Enter' })).toBe(false);
  expect(await screen.findByText(reference, { selector: 'dd' })).toBeVisible();
  expect(fetch).not.toHaveBeenCalled();
});

it.each([
  ['sha256:0123', /64 шестнадцатеричных/],
  [`sha256:${'0'.repeat(64)}`, /не найден среди примеров/],
] as const)('does not turn %s into a repository tag and allows correction', async (digest, message) => {
  const input = manualInput();
  fireEvent.change(input, { target: { value: digest } });
  fireEvent.blur(input);
  expect(input).toHaveValue(digest);
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Использовать адрес' }));
  expect(input).toHaveValue(digest);
  expect(await screen.findByRole('alert')).toHaveTextContent(message);
  expect(input).toHaveFocus();
  expect(input).toHaveAttribute('aria-invalid', 'true');
  fireEvent.change(input, { target: { value: 'alpine:MyTag' } });
  fireEvent.blur(input);
  expect(input).toHaveValue('registry-1.docker.io/library/alpine:MyTag');
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  expect(fetch).not.toHaveBeenCalled();
});
