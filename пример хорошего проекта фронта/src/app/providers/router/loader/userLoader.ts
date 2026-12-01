import type { LoaderFunctionArgs } from 'react-router-dom';
import { currentUserContext } from './current-user-context';

/**
 * Возвращает current user, подготовленного route middleware.
 */
export const userLoader = async ({ context }: LoaderFunctionArgs) => {
  // Возвращает пользователя из контекста, заполненного middleware до запуска загрузчика.
  return context.get(currentUserContext);
};
