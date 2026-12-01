import { create } from 'zustand';
import { adminAppCompaniesDefaultFilters, type AdminAppCompaniesRegistryFilters } from '../form/schema';

export interface AdminAppCompaniesRegistryStoreState {
  committedFilters: AdminAppCompaniesRegistryFilters;
  resetCommittedFilters: () => void;
  setCommittedFilters: (filters: AdminAppCompaniesRegistryFilters) => void;
}

export const useAdminAppCompaniesRegistryStore = create<AdminAppCompaniesRegistryStoreState>((set) => ({
  committedFilters: adminAppCompaniesDefaultFilters,
  setCommittedFilters: (committedFilters) => {
    set({ committedFilters });
  },
  resetCommittedFilters: () => {
    set({ committedFilters: adminAppCompaniesDefaultFilters });
  },
}));
