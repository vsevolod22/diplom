import { createRoot } from 'react-dom/client';
import { createBrowserRouter, RouterProvider } from 'react-router-dom';
import { AppProviders } from '@/app/providers/AppProviders';
import { ScanRoutes } from '@/app/routes/ScanRoutes';
import '@/app/styles/index.css';

const root = document.getElementById('root');

if (!root) {
  throw new Error('Root element is missing');
}

const router = createBrowserRouter([
  {
    path: '*',
    element: (
      <AppProviders>
        <ScanRoutes />
      </AppProviders>
    ),
  },
]);

createRoot(root).render(<RouterProvider router={router} />);
