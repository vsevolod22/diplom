import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';

import ProjectsPage from '../../../../src/pages/dashboard/projects/ProjectsPage';
import { renderWithProviders } from '../../test-env/render-with-providers';

const RouteProbe = ({ title }: { title: string }) => {
  const location = useLocation();

  return (
    <div className="p-4">
      <h1>{title}</h1>
      <p data-testid="route-location">{location.pathname}</p>
    </div>
  );
};

export const renderProjectsPage = (initialEntries: string[] = ['/projects']) => {
  return renderWithProviders(
    <MemoryRouter initialEntries={initialEntries}>
      <Routes>
        <Route path="/projects" element={<ProjectsPage />} />
        <Route path="/projects/:projectId" element={<RouteProbe title="Страница проекта" />} />
      </Routes>
    </MemoryRouter>,
  );
};
