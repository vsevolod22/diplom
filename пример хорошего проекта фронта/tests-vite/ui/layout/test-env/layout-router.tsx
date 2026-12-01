import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';

import { HomeLayout } from '../../../../src/app/providers/layout/Layout';
import { renderWithProviders } from '../../test-env/render-with-providers';

const RouteProbe = ({ title }: { title: string }) => {
  const location = useLocation();

  return (
    <div className="p-4">
      <h1>{title}</h1>
      <p data-testid="route-location">{`${location.pathname}${location.hash}`}</p>
    </div>
  );
};

export const setViewportWidth = (width: number) => {
  Object.defineProperty(window, 'innerWidth', {
    configurable: true,
    writable: true,
    value: width,
  });
};

export const renderLayoutRouter = (initialEntries: string[] = ['/']) => {
  return renderWithProviders(
    <MemoryRouter initialEntries={initialEntries}>
      <Routes>
        <Route path="/" element={<HomeLayout />}>
          <Route index element={<RouteProbe title="Главная страница" />} />
          <Route path="projects" element={<RouteProbe title="Страница проектов" />} />
          <Route path="meetings" element={<RouteProbe title="Страница встреч" />} />
          <Route path="company" element={<RouteProbe title="Страница компании" />} />
          <Route path="settings" element={<RouteProbe title="Страница настроек" />} />
          <Route path="help-center" element={<RouteProbe title="Центр помощи" />} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
};
