import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';

import SettingsPage from '../../../../src/pages/dashboard/settings/SettingsPage';
import { renderWithProviders } from '../../test-env/render-with-providers';

const RouteProbe = () => {
  const location = useLocation();

  return <p data-testid="route-location">{`${location.pathname}${location.hash}`}</p>;
};

export const renderSettingsPage = (initialEntries: string[] = ['/settings']) => {
  return renderWithProviders(
    <MemoryRouter initialEntries={initialEntries}>
      <Routes>
        <Route
          path="/settings"
          element={
            <>
              <SettingsPage />
              <RouteProbe />
            </>
          }
        />
      </Routes>
    </MemoryRouter>,
  );
};
