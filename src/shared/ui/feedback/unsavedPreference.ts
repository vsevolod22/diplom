import { createContext } from 'react';

export const UnsavedPreference = createContext<(() => () => void) | null>(null);
