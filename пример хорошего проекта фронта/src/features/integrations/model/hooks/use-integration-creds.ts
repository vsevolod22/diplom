import {
  useIntegrationExists,
  useIntegrationSave,
  type CredentialIntegrationProvider,
} from '../api/use-integration-creds';
import { ProjectIntegrationSubmitValues } from '../form/schema';

// Объединяет query и mutation state для строки конкретной интеграции.
export interface IntegrationCredsState {
  exists: boolean;
  isChecking: boolean;
  isError: boolean;
  errorMessage?: string;
  isSaving: boolean;
  isDeleting: boolean;
  saveCreds: (values: ProjectIntegrationSubmitValues) => Promise<boolean>;
  deleteCreds: () => Promise<boolean>;
  refetchExists: () => Promise<unknown>;
}

// Даёт UI единый контракт работы со строкой интеграции поверх api-хуков.
export const useIntegrationCreds = (provider: CredentialIntegrationProvider): IntegrationCredsState => {
  const existsQuery = useIntegrationExists(provider);
  const saveApi = useIntegrationSave(provider);

  const saveCreds = async (values: ProjectIntegrationSubmitValues): Promise<boolean> => {
    const ok = await saveApi.saveCreds(existsQuery.exists, values);
    if (ok) {
      await existsQuery.refetch();
    }
    return ok;
  };

  const deleteCreds = async (): Promise<boolean> => {
    const ok = await saveApi.deleteCreds();
    if (ok) {
      await existsQuery.refetch();
    }
    return ok;
  };

  return {
    exists: existsQuery.exists,
    isChecking: existsQuery.isChecking,
    isError: existsQuery.isError,
    errorMessage: existsQuery.errorMessage,
    isSaving: saveApi.isSaving,
    isDeleting: saveApi.isDeleting,
    saveCreds,
    deleteCreds,
    refetchExists: existsQuery.refetch,
  };
};
