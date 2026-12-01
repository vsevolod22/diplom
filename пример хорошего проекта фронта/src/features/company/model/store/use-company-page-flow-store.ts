import { create } from 'zustand';

import type { CompanyTabValue } from '../constants/company-tabs';
import type { CompanyMemberId } from '../types/company';

interface PendingDeleteMember {
  id: CompanyMemberId;
  full_name?: string;
}

/**
 * Zustand store для client-only flow state company page feature.
 * Не хранит server state и не дублирует RHF field values.
 */
export interface CompanyPageFlowState {
  activeTab: CompanyTabValue;
  editingMemberId: CompanyMemberId | null;
  isMemberDialogOpen: boolean;
  isAddMemberDialogOpen: boolean;
  pendingDeleteMember: PendingDeleteMember | null;
  setActiveTab: (tab: CompanyTabValue) => void;
  openMemberDialog: (memberId: CompanyMemberId) => void;
  setMemberDialogOpen: (open: boolean) => void;
  closeMemberDialog: () => void;
  openAddMemberDialog: () => void;
  setAddMemberDialogOpen: (open: boolean) => void;
  setPendingDeleteMember: (member: PendingDeleteMember) => void;
  clearPendingDeleteMember: () => void;
  reset: () => void;
}

const initialState: Pick<
  CompanyPageFlowState,
  | 'activeTab'
  | 'editingMemberId'
  | 'isMemberDialogOpen'
  | 'isAddMemberDialogOpen'
  | 'pendingDeleteMember'
> = {
  activeTab: 'users',
  editingMemberId: null,
  isMemberDialogOpen: false,
  isAddMemberDialogOpen: false,
  pendingDeleteMember: null,
};

/**
 * Хранит только coarse-grained flow state company page рядом с feature owner-кодом.
 */
export const useCompanyPageFlowStore = create<CompanyPageFlowState>((set) => ({
  ...initialState,
  setActiveTab: (activeTab) => {
    set({ activeTab });
  },
  openMemberDialog: (editingMemberId) => {
    // Открывает edit dialog и фиксирует id выбранного участника.
    set({
      editingMemberId,
      isMemberDialogOpen: true,
    });
  },
  setMemberDialogOpen: (open) => {
    set(
      open
        ? { isMemberDialogOpen: true }
        : {
            isMemberDialogOpen: false,
            editingMemberId: null,
          },
    );
  },
  closeMemberDialog: () => {
    set({
      isMemberDialogOpen: false,
      editingMemberId: null,
    });
  },
  openAddMemberDialog: () => {
    set({ isAddMemberDialogOpen: true });
  },
  setAddMemberDialogOpen: (isAddMemberDialogOpen) => {
    set({ isAddMemberDialogOpen });
  },
  setPendingDeleteMember: (pendingDeleteMember) => {
    set({ pendingDeleteMember });
  },
  clearPendingDeleteMember: () => {
    set({ pendingDeleteMember: null });
  },
  reset: () => {
    // Используется feature entry component при mount/unmount страницы.
    set(initialState);
  },
}));
