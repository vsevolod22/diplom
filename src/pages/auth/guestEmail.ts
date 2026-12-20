import type { QueryClient } from '@tanstack/react-query';
import { scanSession } from '@/shared/api/auth/scanSession';

type Form = 'login' | 'recovery';
type Draft = {
  email: string;
  generation: number;
  login?: string;
  recovery?: string;
  next?: Form;
};

// Only the two linked history entries share an address. Nothing is written to history.
const drafts = new WeakMap<QueryClient, Draft>();

export function guestEmail(client: QueryClient, form: Form, key: string) {
  const draft = drafts.get(client);

  if (!draft || draft.generation !== scanSession().generation) {
    return '';
  }

  return draft[form] === key || draft.next === form ? draft.email : '';
}

export function bindGuestEmail(client: QueryClient, form: Form, key: string) {
  const draft = drafts.get(client);

  if (draft?.next === form && draft.generation === scanSession().generation) {
    draft[form] = key;
    delete draft.next;
  }
}

// Back/Forward can leave either form without clicking one of its links.
export function updateLinkedEmail(client: QueryClient, form: Form, key: string, email: string) {
  const draft = drafts.get(client);

  if (draft && draft[form] === key && draft.generation === scanSession().generation) {
    draft.email = email;
  }
}

export function rememberGuestEmail(client: QueryClient, form: Form, key: string, email: string, next?: Form) {
  const previous = drafts.get(client);
  const { generation } = scanSession();
  const linked = previous?.generation === generation && (previous[form] === key || previous.next === form);
  drafts.set(client, { ...(linked ? previous : {}), generation, [form]: key, email, next });
}
