import type { AdminAppCompaniesRegistryStoreState } from './use-admin-app-companies-registry-store';

export const selectAdminAppCompaniesCommittedFilters = (state: AdminAppCompaniesRegistryStoreState) =>
  state.committedFilters;

export const selectAdminAppCompaniesRegistryActions = (state: AdminAppCompaniesRegistryStoreState) => ({
  resetCommittedFilters: state.resetCommittedFilters,
  setCommittedFilters: state.setCommittedFilters,
});
