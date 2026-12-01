import { useCallback } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { type UseFormReturn } from 'react-hook-form';

import { fetchListUsers } from '@/features/auth';
import { formatApiErrorMessage } from '@/shared/api/format-api-error-message';
import { parseApiError } from '@/shared/api/parse-api-error';
import { setFormRootServerError } from '@/shared/utils';

import type {
  CompanyMemberFormRole,
  CompanyMemberFormValues,
} from '../../model/form/company-member-form';
import { resolveUserLookup } from '../../model/utils/resolve-user-lookup';

interface CompanyMemberAddSubmitPayload {
  companyId: string;
  email: string;
  fullName: string;
  imageUrl?: string | null;
  role: CompanyMemberFormRole;
  spec: CompanyMemberFormValues['spec'];
}

interface UseCompanyMemberAddSubmitOptions {
  addMember: (payload: CompanyMemberAddSubmitPayload) => Promise<unknown>;
  companyId?: string;
  currentUserEmail?: string | null;
  form: UseFormReturn<CompanyMemberFormValues>;
  onOpenChange: (open: boolean) => void;
}

/**
 * Собирает submit orchestration add-member dialog поверх RHF boundary и submit-time lookup.
 * @param options RHF form и dialog callbacks.
 * @returns Готовый submit handler для формы add-member dialog.
 */
export const useCompanyMemberAddSubmit = ({
  addMember,
  companyId,
  currentUserEmail,
  form,
  onOpenChange,
}: UseCompanyMemberAddSubmitOptions) => {
  const queryClient = useQueryClient();
  const { clearErrors, setError } = form;

  const onValidSubmit = useCallback(
    async (values: CompanyMemberFormValues) => {
      clearErrors();

      if (!companyId) {
        setFormRootServerError({
          setError,
          message: 'errors.add_member_failed',
        });
        return;
      }

      const email = values.email.trim();
      const normalizedEmail = email.toLowerCase();

      if (normalizedEmail && currentUserEmail?.toLowerCase() === normalizedEmail) {
        setError('email', {
          type: 'validate',
          message: 'member_add.self_forbidden',
        });
        return;
      }

      try {
        const lookupResponse = await fetchListUsers(queryClient, {
          q: email,
          limit: 2,
        });

        const lookupResult = resolveUserLookup(email, lookupResponse);
        if ('errorMessage' in lookupResult) {
          setError('email', { type: 'validate', message: lookupResult.errorMessage });
          return;
        }

        await addMember({
          companyId,
          email,
          fullName: lookupResult.user.full_name ?? email,
          imageUrl: lookupResult.user.image_url,
          role: values.role,
          spec: values.spec,
        });

        onOpenChange(false);
      } catch (error) {
        setFormRootServerError({
          setError,
          message:
            formatApiErrorMessage(parseApiError(error).detail) ??
            (error instanceof Error && error.message ? error.message : 'errors.add_member_failed'),
        });
      }
    },
    [addMember, clearErrors, companyId, currentUserEmail, onOpenChange, queryClient, setError],
  );

  return form.handleSubmit(onValidSubmit);
};
