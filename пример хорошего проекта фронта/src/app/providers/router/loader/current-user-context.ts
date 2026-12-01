import type { CurrentUser } from '@/features/auth';
import { createContext } from 'react-router-dom';

/**
 * Контекст текущего пользователя в конвейере роутера (middleware -> loader -> компоненты).
 */
export const currentUserContext = createContext<CurrentUser | null>(null);
