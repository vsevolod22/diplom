import { MemoryRouter, Route, Routes } from 'react-router-dom';

import { HelpCenterPageFeature } from '../../../../src/features/help-center';
import { renderWithProviders } from '../../test-env/render-with-providers';

/**
 * Рендерит минимальный роутер для интеграционных сценариев help-center.
 */
export const renderHelpCenterPage = (initialEntries: string[] = ['/help-center']) => {
  return renderWithProviders(
    <MemoryRouter initialEntries={initialEntries}>
      <Routes>
        <Route path="/" element={<div>Главная страница</div>} />
        <Route path="/previous" element={<div>Предыдущая страница</div>} />
        <Route path="/help-center" element={<HelpCenterPageFeature />} />
      </Routes>
    </MemoryRouter>,
  );
};
