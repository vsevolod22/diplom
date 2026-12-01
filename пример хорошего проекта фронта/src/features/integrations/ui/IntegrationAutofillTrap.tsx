import type { IntegrationProvider } from '../model/types/integration';

interface IntegrationAutofillTrapProps {
  integrationId: IntegrationProvider;
}

export const IntegrationAutofillTrap = ({ integrationId }: IntegrationAutofillTrapProps) => (
  <div className="hidden" aria-hidden>
    <input type="text" name={`fake-${integrationId}-username`} autoComplete="username" tabIndex={-1} />
    <input
      type="password"
      name={`fake-${integrationId}-password`}
      autoComplete="current-password"
      tabIndex={-1}
    />
  </div>
);
