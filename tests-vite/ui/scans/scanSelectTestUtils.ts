import { afterEach, beforeEach } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

// jsdom does not implement the pointer capture and layout APIs used by Radix.
const methods = [
  'hasPointerCapture',
  'setPointerCapture',
  'releasePointerCapture',
  'scrollIntoView',
] as const;
const originals = methods.map((name) => Object.getOwnPropertyDescriptor(HTMLElement.prototype, name));
beforeEach(() => {
  methods.forEach((name) => {
    if (!(name in HTMLElement.prototype)) {
      Object.defineProperty(HTMLElement.prototype, name, {
        configurable: true,
        value: name === 'hasPointerCapture' ? () => false : () => {},
      });
    }
  });
});
afterEach(() => {
  methods.forEach((name, index) => {
    const original = originals[index];

    if (original) {
      Object.defineProperty(HTMLElement.prototype, name, original);
    } else {
      Reflect.deleteProperty(HTMLElement.prototype, name);
    }
  });
});

export async function chooseScanSelect(
  trigger: HTMLElement,
  label: string,
  user = userEvent.setup({ skipHover: true }),
) {
  await user.click(trigger);
  await user.click(within(await screen.findByRole('listbox')).getByRole('option', { name: label }));
}
