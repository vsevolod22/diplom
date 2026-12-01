import { createContext } from 'react-router-dom';
import type { AdminCurrentUser } from '../../../../features/auth';

export const currentUserContext = createContext<AdminCurrentUser | null>(null);
