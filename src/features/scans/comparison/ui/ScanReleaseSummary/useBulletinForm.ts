import { useId, type FormEvent } from 'react';
import { useComparisonState } from '../../model/useComparisonState';
import type { SbomRow } from '@/features/saved-report';
import { parsePackageQuery } from '@/features/saved-package-lookup/query';

export type BulletinFieldName = 'ecosystem' | 'name' | 'version';

type BulletinState = {
  open: boolean;
  ecosystem: string;
  name: string;
  version: string;
  query: SbomRow | 'invalid' | null;
};

const initialBulletinState: BulletinState = {
  open: false,
  ecosystem: '',
  name: '',
  version: '',
  query: null,
};

function bulletinError(value: string, limit: number, label: string) {
  const text = value.trim();

  if (!text) {
    return `Укажите ${label}.`;
  }

  if (text.length > limit) {
    return `Допустимо до ${limit} символов.`;
  }

  if (/\s/u.test(text)) {
    return 'Уберите пробелы.';
  }

  if (Array.from(text).some((char) => char < ' ' || char === '\u007f')) {
    return 'Уберите управляющие символы.';
  }
}

export function useBulletinForm() {
  const id = useId();
  const [state, setState] = useComparisonState('bulletin', initialBulletinState);
  const errors = {
    ecosystem: state.ecosystem ? undefined : 'Выберите экосистему.',
    name: bulletinError(state.name, 128, 'имя пакета'),
    version: bulletinError(state.version, 80, 'точную версию'),
  };
  const invalid = state.query === 'invalid';
  const updateField = (field: BulletinFieldName, value: string) => {
    setState((previous) => ({
      ...previous,
      [field]: value,
      query: previous.query === 'invalid' ? 'invalid' : null,
    }));
  };

  function field(name: BulletinFieldName) {
    return {
      id: `${id}-${name}`,
      name,
      value: state[name],
      error: invalid ? errors[name] : undefined,
      change: (value: string) => updateField(name, value),
    };
  }

  function setOpen(open: boolean) {
    setState((previous) => (previous.open === open ? previous : { ...previous, open }));
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const query = parsePackageQuery(state.ecosystem, state.name, state.version);
    setState({ ...state, query: query ?? 'invalid' });

    if (!query) {
      const firstInvalid = errors.ecosystem ? 'ecosystem' : errors.name ? 'name' : 'version';
      const control = event.currentTarget.elements.namedItem(firstInvalid);

      if (control instanceof HTMLElement) {
        control.focus();
      }
    }
  }

  return {
    field,
    open: state.open,
    setOpen,
    submit,
    query: state.query && state.query !== 'invalid' ? state.query : null,
  };
}
