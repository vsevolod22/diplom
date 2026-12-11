import { render, screen } from '@testing-library/react';
import { Toaster } from 'sonner';

const errorTitle = '[data-sonner-toast][data-type="error"][data-removed="false"] [data-title]';

export function mountAiToasts() {
  render(<Toaster theme="dark" duration={Infinity} />);
}

export function findErrorToast(text: string | RegExp = /.+/) {
  return screen.findByText(text, { selector: errorTitle });
}

export function getErrorToast() {
  return screen.getByText(/.+/, { selector: errorTitle });
}

export function queryErrorToast() {
  return screen.queryByText(/.+/, { selector: errorTitle });
}

export function getErrorToasts() {
  return screen.getAllByText(/.+/, { selector: errorTitle });
}
