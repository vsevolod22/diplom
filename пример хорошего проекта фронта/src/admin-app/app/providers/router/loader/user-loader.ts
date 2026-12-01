import type { LoaderFunctionArgs } from 'react-router-dom';
import { currentUserContext } from './current-user-context';

export const userLoader = async ({ context }: LoaderFunctionArgs) => {
  return context.get(currentUserContext);
};
